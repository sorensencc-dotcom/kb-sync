import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const KB_SYNC_ROOT = path.resolve(__dirname, '..');

export const DEFAULT_CONFIG = {
  drive_buffer_root: "G:/My Drive/TRM-Research",
  cowork_inbox_root: path.join(process.env.USERPROFILE || 'C:/Users/soren', 'OneDrive', 'Documents', 'Cowork', 'inbox'),
  cowork_archive_root: path.join(process.env.USERPROFILE || 'C:/Users/soren', 'OneDrive', 'Documents', 'Cowork', 'archive'),
  onedrive_inbox_root: path.join(process.env.USERPROFILE || 'C:/Users/soren', 'OneDrive', 'Copilot', 'inbox'),
  onedrive_archive_root: path.join(process.env.USERPROFILE || 'C:/Users/soren', 'OneDrive', 'Copilot', 'archive'),
  ingest_debounce_seconds: 15,
  lease_seconds: 14400,
  ready_equivalents: {
    precedence: ["sidecar", "frontmatter", "filename", "gdoc_title"],
    marker_tokens: ["ready", "completed", "done"]
  },
  drive_export: {
    mode: "local_first",
    oauth_client_json: "",
    on_missing_auth: "quarantine_gdoc_auth_expired"
  },
  taxonomy: {
    agent_origin: ["copilot", "grok", "human"],
    agent_version: ["m365-copilot", "copilot-web", "copilot-mobile", "grok-mobile", "grok-web", "grok-deepsearch", "manual-paste", "field-notes"],
    source_type: ["web", "m365", "mixed", "manual"],
    topics: ["cic", "spec", "rewrite", "trm", "kb", "default"]
  }
};

export function resolveDriveBufferRoot(configuredRoot = DEFAULT_CONFIG.drive_buffer_root, fallbackSubdir = 'trm-research') {
  if (process.env.TRM_DRIVE_BUFFER_ROOT) {
    return process.env.TRM_DRIVE_BUFFER_ROOT;
  }
  const normalized = String(configuredRoot || '').replace(/\\/g, '/');
  const driveMount = normalized.match(/^([a-zA-Z]:\/My Drive)/i)?.[1];
  if (driveMount && !fs.existsSync(driveMount)) {
    const fallback = path.join(KB_SYNC_ROOT, '.kb_cache', fallbackSubdir);
    console.warn(`[TRM-DRIVE] ${driveMount} is not mounted; falling back to local staging ${fallback}`);
    return fallback;
  }
  return configuredRoot;
}

export function loadDriveConfig(customPath = null) {
  const configPath = customPath || path.join(KB_SYNC_ROOT, 'configs', 'global.yaml');
  try {
    if (fs.existsSync(configPath)) {
      const parsed = yaml.load(fs.readFileSync(configPath, 'utf8'));
      if (parsed && parsed.trm) {
        return { ...DEFAULT_CONFIG, ...parsed.trm };
      }
    }
  } catch {}
  return DEFAULT_CONFIG;
}

const DRIVE_RATE_LIMIT_RE = /rate_limit_exceeded|ratelimitexceeded|userratelimitexceeded|rate limit exceeded|quotaexceeded/i;
const TRANSIENT_DRIVE_STATUSES = new Set([429, 500, 502, 503, 504]);

export function isDriveRateLimitResponse(status, bodyText = '') {
  if (status === 429) return true;
  if (status !== 403) return false;
  return DRIVE_RATE_LIMIT_RE.test(String(bodyText || ''));
}

export function isTransientDriveResponse(status, bodyText = '') {
  if (TRANSIENT_DRIVE_STATUSES.has(status)) return true;
  return isDriveRateLimitResponse(status, bodyText);
}

export async function fetchWithDriveRateLimitBackoff(url, init = {}, options = {}) {
  const fetchFn = options.fetchFn || fetch;
  const maxAttempts = options.maxAttempts || 4;
  const baseMs = options.rateLimitBackoffBaseMs ?? 1000;
  let lastResp = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      lastResp = await fetchFn(url, init);
    } catch (err) {
      if (attempt === maxAttempts - 1) throw err;
      await new Promise((r) => setTimeout(r, baseMs * Math.pow(2, attempt)));
      continue;
    }

    if (lastResp.ok) {
      return lastResp;
    }

    const bodyText = lastResp.status === 403 && typeof lastResp.clone === 'function'
      ? await lastResp.clone().text().catch(() => '')
      : '';
    if (!isTransientDriveResponse(lastResp.status, bodyText) || attempt === maxAttempts - 1) {
      return lastResp;
    }

    const retrySec = Number(lastResp.headers?.get?.('retry-after'));
    const delayMs = Number.isFinite(retrySec) && retrySec > 0
      ? Math.max(retrySec * 1000, baseMs)
      : baseMs * Math.pow(2, attempt);
    await new Promise((r) => setTimeout(r, delayMs));
  }

  return lastResp;
}
