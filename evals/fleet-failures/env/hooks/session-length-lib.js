// Shared timing helpers for session-length-check.js (PreToolUse gate) and
// session-length-unlock.js (UserPromptSubmit "continue" unlock).
//
// "Active" time = sum of gaps between consecutive transcript messages, with
// each gap capped at IDLE_CAP_MS. An overnight idle gap therefore counts as
// IDLE_CAP_MS, not the full wall-clock span. Falls back to raw wall-clock
// (now - first-seen) when the transcript is unreadable or too short.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const IDLE_CAP_MS = 15 * 60 * 1000;
const TIMER_DIR = path.join(os.homedir(), '.claude', 'session-timers');

function readStdinJson(callback) {
  let input = '';
  process.stdin.on('data', (chunk) => { input += chunk; });
  process.stdin.on('end', () => {
    let parsed = {};
    try { parsed = JSON.parse(input) || {}; } catch { /* malformed stdin: use defaults */ }
    callback(parsed);
  });
}

function timerFile(sessionId, suffix) {
  fs.mkdirSync(TIMER_DIR, { recursive: true });
  return path.join(TIMER_DIR, `${sessionId}${suffix}`);
}

function readNumber(file) {
  if (!fs.existsSync(file)) return null;
  const raw = parseInt(fs.readFileSync(file, 'utf8'), 10);
  return Number.isFinite(raw) ? raw : null;
}

function extractTimestamp(line) {
  const m = /"timestamp"\s*:\s*"([^"]+)"/.exec(line);
  if (m) {
    const t = Date.parse(m[1]);
    if (Number.isFinite(t)) return t;
  }
  try {
    const obj = JSON.parse(line);
    if (obj && obj.timestamp) {
      const t = Date.parse(obj.timestamp);
      if (Number.isFinite(t)) return t;
    }
  } catch { /* ignore malformed line */ }
  return null;
}

function readCache(cacheFile) {
  try {
    if (!fs.existsSync(cacheFile)) return null;
    return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  } catch {
    return null;
  }
}

function writeCache(cacheFile, data) {
  try { fs.writeFileSync(cacheFile, JSON.stringify(data), 'utf8'); } catch { /* best-effort */ }
}

function activeFromTranscript(transcriptPath, sessionId) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return null;
  let stat;
  try { stat = fs.statSync(transcriptPath); } catch { return null; }

  const cacheFile = timerFile(sessionId, '.cache.json');
  const cache = readCache(cacheFile);
  if (cache && cache.transcriptPath === transcriptPath && cache.size === stat.size && cache.mtimeMs === stat.mtimeMs) {
    return cache.count >= 2 ? { activeMs: cache.activeMs, spanMs: cache.spanMs } : null;
  }

  let raw = '';
  let prevLast = null;
  let first = null;
  let active = 0;
  let count = 0;

  if (cache && cache.transcriptPath === transcriptPath && stat.size > cache.size && cache.size > 0) {
    const delta = stat.size - cache.size;
    const buf = Buffer.allocUnsafe(delta);
    const fd = fs.openSync(transcriptPath, 'r');
    try { fs.readSync(fd, buf, 0, delta, cache.size); } finally { fs.closeSync(fd); }
    raw = buf.toString('utf8');
    prevLast = cache.last;
    first = cache.first;
    active = cache.activeMs || 0;
    count = cache.count || 0;
  } else {
    try { raw = fs.readFileSync(transcriptPath, 'utf8'); } catch { return null; }
  }

  const stamps = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    const t = extractTimestamp(line);
    if (t !== null) stamps.push(t);
  }
  stamps.sort((a, b) => a - b);

  for (const t of stamps) {
    if (first === null || t < first) first = t;
    if (prevLast !== null && t >= prevLast) {
      active += Math.min(t - prevLast, IDLE_CAP_MS);
    }
    if (prevLast === null || t > prevLast) prevLast = t;
    count += 1;
  }

  const spanMs = first !== null && prevLast !== null ? Math.max(0, prevLast - first) : 0;
  writeCache(cacheFile, {
    transcriptPath,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    first,
    last: prevLast,
    activeMs: active,
    spanMs,
    count,
  });

  if (count < 2) return null;
  return { activeMs: active, spanMs };
}

// Returns { sessionId, activeMs, spanMs, fromTranscript } for the hook input.
function sessionTiming(hookInput, now = Date.now()) {
  const sessionId = hookInput.session_id ? String(hookInput.session_id) : 'unknown';
  const startFile = timerFile(sessionId, '.start');
  let start = readNumber(startFile);
  if (start === null) { start = now; fs.writeFileSync(startFile, String(now)); }
  const transcript = activeFromTranscript(hookInput.transcript_path ? String(hookInput.transcript_path) : null, sessionId);
  return {
    sessionId,
    activeMs: transcript ? transcript.activeMs : now - start,
    spanMs: transcript ? transcript.spanMs : now - start,
    fromTranscript: Boolean(transcript),
  };
}

module.exports = { readStdinJson, timerFile, readNumber, sessionTiming };
