#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const retroDir = path.join(root, '.context', 'retros');
const logDir = path.join(root, 'logs');
const now = new Date();
const stamp = now.toISOString().slice(0, 10).replaceAll('-', '');
const logPath = path.join(logDir, `retro-audit-${stamp}.log`);

fs.mkdirSync(logDir, { recursive: true });
const files = fs.existsSync(retroDir)
  ? fs.readdirSync(retroDir).filter((name) => /^\d{4}-\d{2}-\d{2}-\d+\.json$/.test(name)).sort()
  : [];
const newest = files.at(-1) ?? null;
const newestDate = newest ? new Date(newest.slice(0, 10)) : null;
const ageHours = newestDate ? (now - newestDate) / 3600000 : null;
const lines = [
  `retro_audit_at=${now.toISOString()}`,
  `retro_directory=${path.relative(root, retroDir).replaceAll('\\\\', '/')}`,
  `retro_count=${files.length}`,
  `newest_retro=${newest ?? 'none'}`,
  `newest_age_hours=${ageHours === null ? 'unknown' : ageHours.toFixed(2)}`,
  `status=${newest ? (ageHours <= 168 ? 'PASS' : 'STALE') : 'MISSING'}`,
];
fs.writeFileSync(logPath, lines.join('\n') + '\n', 'utf8');
process.stdout.write(lines.join('\n') + `\nlog=${path.relative(root, logPath).replaceAll('\\\\', '/')}\n`);
if (!newest || ageHours > 168) process.exitCode = 1;
