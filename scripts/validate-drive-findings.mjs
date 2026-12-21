import crypto from 'node:crypto';
import yaml from 'js-yaml';

export const GAP_ID_REGEX = /^GAP-[0-9]{2,3}(-[A-Z0-9]+)?$/;
export const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
export const LINK_SCRUBBER_REGEX = /(?:\[|%5B|&#91;|&lbrack;)\s*suspicious(?:\s+|%20|\+)+link(?:\s+|%20|\+)+removed\s*(?:\]|%5D|&#93;|&rbrack;)/i;

export function computeFindingId(gapId, canonicalPayloadSha256) {
  return crypto.createHash('sha256')
    .update(gapId)
    .update(Buffer.from([0x1f]))
    .update(canonicalPayloadSha256)
    .digest('hex');
}

export function normalizePayloadBody(body) {
  return body.replace(/\r\n/g, '\n').trim();
}

export function unwrapCodeFences(raw) {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:markdown|yaml)?\r?\n([\s\S]*)\r?\n```$/);
  if (match) return match[1].trim();
  
  const preambleMatch = trimmed.match(/^[^\n]*\r?\n```(?:markdown|yaml)?\r?\n([\s\S]*)\r?\n```$/);
  if (preambleMatch) return preambleMatch[1].trim();

  return trimmed;
}

export function validateFinding(rawContent) {
  const contentStr = typeof rawContent === 'string'
    ? rawContent
    : (Buffer.isBuffer(rawContent) ? rawContent.toString('utf8') : '');

  const errors = [];
  const unwrapped = unwrapCodeFences(contentStr);

  const fmMatch = unwrapped.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!fmMatch) {
    return { valid: false, errors: ['Missing or malformed YAML frontmatter'], quarantine_reason: 'malformed_frontmatter' };
  }

  let fm = {};
  try {
    fm = yaml.load(fmMatch[1]) || {};
  } catch (err) {
    return { valid: false, errors: [`YAML parse error: ${err.message}`], quarantine_reason: 'yaml_syntax_error' };
  }

  fm.action_type = inferActionType(fm);

  if (LINK_SCRUBBER_REGEX.test(contentStr)) {
    return {
      valid: false,
      errors: ['Link scrubber corruption detected in finding payload'],
      quarantine_reason: 'link_scrubber_corruption',
      frontmatter: fm
    };
  }

  const body = normalizePayloadBody(fmMatch[2]);

  if (!fm.gap_id || !GAP_ID_REGEX.test(fm.gap_id)) {
    errors.push(`Invalid gap_id: '${fm.gap_id}'. Must match ${GAP_ID_REGEX}`);
  }

  if (fm.body_sha256 === EMPTY_SHA256 || fm.payload_sha256 === EMPTY_SHA256) {
    errors.push('Empty-string SHA-256 rejected');
  }

  if (fm.verification_status && fm.verification_status !== 'inferred') {
    errors.push(`Arrival verification_status must be 'inferred', got '${fm.verification_status}'`);
  }

  if (fm.provenance_type && fm.provenance_type !== 'remote_agent_finding') {
    errors.push(`provenance_type must be 'remote_agent_finding', got '${fm.provenance_type}'`);
  }

  const canonical_payload_sha256 = crypto.createHash('sha256').update(body, 'utf8').digest('hex');
  const finding_id = fm.gap_id ? computeFindingId(fm.gap_id, canonical_payload_sha256) : null;

  return {
    valid: errors.length === 0,
    errors,
    finding_id,
    canonical_payload_sha256,
    frontmatter: fm,
    body,
    unwrapped
  };
}

const WINDOWS_RESERVED_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

export function inferActionType(item = {}) {
  if (item && item.action_type && ['deterministic_fix', 'antigravity_triage'].includes(item.action_type)) {
    return item.action_type;
  }
  const direction = String(item?.direction || '').toUpperCase();
  if (direction.includes('REFACTOR') || direction.includes('FEATURE') || direction.includes('SPIKE') || direction.includes('NEW_IMPLEMENTATION')) {
    return 'antigravity_triage';
  }
  const tokens = [
    item?.intent,
    item?.title,
    item?.summary,
    item?.category,
    item?.topic,
    item?.action_type
  ].filter(Boolean).map(s => String(s).toLowerCase()).join(' ');

  if (!tokens) return 'antigravity_triage';

  const words = tokens.split(/[^a-z0-9_]+/);
  const fixPrefixes = ['fix', 'remediate', 'prune', 'quarantine', 'clean'];
  const hasFixPrefix = words.some(w => fixPrefixes.some(p => w === p || w.startsWith(`${p}_`)));

  if (hasFixPrefix) {
    return 'deterministic_fix';
  }
  return 'antigravity_triage';
}

export function validatePayload(item) {
  if (!item || typeof item !== 'object') {
    throw new Error('Payload must be an object');
  }
  if (item.type === 'pending-gap') {
    return true;
  }

  if (!item.intent) {
    if (item.title) {
      item.intent = item.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    } else if (item.topic) {
      item.intent = item.topic.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    } else if (item.summary) {
      item.intent = item.summary.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    } else if (item.id || item.action_id) {
      item.intent = String(item.id || item.action_id).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    }
  }

  if (!item.source) throw new Error('Missing source');
  if (!item.action_type || !['deterministic_fix', 'antigravity_triage'].includes(item.action_type)) {
    item.action_type = inferActionType(item);
  }
  if (!item.intent) throw new Error('Missing intent');
  return true;
}

export function sanitizeSlug(input) {
  if (!input || typeof input !== 'string') return 'untitled-drop';
  let slug = input.toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  if (!slug || WINDOWS_RESERVED_NAMES.test(slug)) {
    slug = `${slug || 'drop'}-item`;
  }
  return slug;
}

export const VALID_ACTION_TYPES = new Set(['deterministic_fix', 'antigravity_triage']);

const GENERIC_CRITERIA = new Set([
  'technical directives implemented according to specifications',
  'implements requirements according to specifications',
  'verification test suite authored and passing',
  'tests pass with zero regressions',
  'pr opened referencing this issue number'
]);

function isRawJsonDrop(contentStr, filename = '') {
  if (/\.json$/i.test(filename)) return true;
  const trimmed = String(contentStr || '').trim();
  return trimmed.startsWith('{') && trimmed.endsWith('}');
}

function deriveDropDate(fm, filename = '') {
  if (fm?.created) {
    const parsedDate = new Date(fm.created);
    if (!isNaN(parsedDate.getTime())) {
      return parsedDate.toISOString().slice(0, 10);
    }
  }
  if (filename) {
    const fnDateMatch = filename.match(/^(\d{4}-\d{2}-\d{2})/);
    if (fnDateMatch) {
      return fnDateMatch[1];
    }
  }
  return null;
}

function deriveDropSlug(fm, filename = '', fallback = 'mobile-research-drop') {
  if (filename) {
    const fnSlugMatch = filename.match(/^\d{4}-\d{2}-\d{2}T[0-9A-Z_-]+?__[a-zA-Z0-9_-]+?__(.+?)(?:\.(?:md|json|txt)(?:\.gdoc)?|\.gdoc)?$/i);
    if (fnSlugMatch) {
      return sanitizeSlug(fnSlugMatch[1]);
    }
  }
  if (fm?.title) return sanitizeSlug(fm.title);
  if (fm?.intent) return sanitizeSlug(fm.intent);
  if (fm?.id || fm?.action_id) return sanitizeSlug(String(fm.id || fm.action_id));
  return fallback;
}

export function validateRawActionCard(rawContent, filename = '') {
  const contentStr = typeof rawContent === 'string'
    ? rawContent
    : (Buffer.isBuffer(rawContent) ? rawContent.toString('utf8') : '');

  if (LINK_SCRUBBER_REGEX.test(contentStr)) {
    return {
      valid: false,
      errors: ['Link scrubber corruption detected in raw action card'],
      quarantine_reason: 'link_scrubber_corruption',
      frontmatter: {}
    };
  }

  let card;
  try {
    card = JSON.parse(contentStr);
  } catch (err) {
    return {
      valid: false,
      errors: [`JSON parse error: ${err.message}`],
      quarantine_reason: 'invalid_json'
    };
  }

  if (!card || typeof card !== 'object' || Array.isArray(card)) {
    return {
      valid: false,
      errors: ['Raw action card JSON must be an object'],
      quarantine_reason: 'INVALID_SCHEMA'
    };
  }

  const errors = [];
  if (!card.source || typeof card.source !== 'string' || !card.source.trim()) {
    errors.push("Missing or invalid 'source' field");
  }
  if (!card.action_type || !VALID_ACTION_TYPES.has(card.action_type)) {
    errors.push("Invalid or missing 'action_type'; must be 'antigravity_triage' or 'deterministic_fix'");
  }
  if (!card.intent || typeof card.intent !== 'string' || !card.intent.trim()) {
    errors.push("Missing or invalid 'intent' field");
  }

  const rawCriteria = Array.isArray(card.acceptance_criteria) ? card.acceptance_criteria : [];
  if (!Array.isArray(card.acceptance_criteria)) {
    errors.push("Invalid 'acceptance_criteria'; must be an array of non-empty strings");
  }
  const acceptanceCriteria = rawCriteria
    .map((item) => String(item ?? '').trim())
    .filter((item) => item && !GENERIC_CRITERIA.has(item.toLowerCase()));
  if (acceptanceCriteria.length === 0) {
    errors.push("Missing or empty 'acceptance_criteria'; at least one non-empty item is required");
  }

  let date = deriveDropDate(card, filename);
  if (!date) {
    if (card.created) {
      errors.push("Unable to determine valid UTC date from 'created' or filename");
    } else {
      date = new Date().toISOString().slice(0, 10);
    }
  }

  const slug = deriveDropSlug(card, filename, 'action-card-drop');
  const title = card.title || card.intent || slug;
  const bodyLines = [];
  if (typeof card.body === 'string' && card.body.trim()) {
    bodyLines.push(normalizePayloadBody(card.body));
  } else {
    bodyLines.push(`# ${title}`);
    if (card.summary && typeof card.summary === 'string' && card.summary.trim()) {
      bodyLines.push('', card.summary.trim());
    } else if (card.intent && typeof card.intent === 'string' && card.intent.trim()) {
      bodyLines.push('', card.intent.trim());
    }
    if (acceptanceCriteria.length > 0) {
      bodyLines.push('', '## Acceptance Criteria', ...acceptanceCriteria.map((c) => `- [ ] ${c}`));
    }
  }
  const body = normalizePayloadBody(bodyLines.join('\n'));
  const frontmatter = {
    ...card,
    topic: (typeof card.topic === 'string' && card.topic.trim()) ? card.topic.trim() : 'default',
    skill: (typeof card.skill === 'string' && card.skill.trim()) ? card.skill.trim() : 'raw-json-card',
    status: card.status || 'drop',
    title,
    acceptance_criteria: acceptanceCriteria,
  };

  const content_sha256 = crypto.createHash('sha256').update(contentStr, 'utf8').digest('hex');
  const body_sha256 = crypto.createHash('sha256').update(body, 'utf8').digest('hex');

  return {
    valid: errors.length === 0,
    errors,
    quarantine_reason: errors.length > 0 ? (errors.some((e) => e.includes('acceptance_criteria')) ? 'NO_ACCEPTANCE_CRITERIA' : 'INVALID_SCHEMA') : null,
    frontmatter,
    body,
    date,
    slug,
    content_sha256,
    body_sha256,
    unwrapped: contentStr,
    format: 'raw_json'
  };
}

export function validateMobileInboxDrop(rawContent, filename = '') {
  const contentStr = typeof rawContent === 'string'
    ? rawContent
    : (Buffer.isBuffer(rawContent) ? rawContent.toString('utf8') : '');

  if (isRawJsonDrop(contentStr, filename)) {
    return validateRawActionCard(contentStr, filename);
  }

  const errors = [];
  const unwrapped = unwrapCodeFences(contentStr);

  const fmMatch = unwrapped.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!fmMatch) {
    return { valid: false, errors: ['Missing or malformed YAML frontmatter'], quarantine_reason: 'malformed_frontmatter' };
  }

  let fm = {};
  try {
    fm = yaml.load(fmMatch[1]) || {};
  } catch (err) {
    return { valid: false, errors: [`YAML parse error: ${err.message}`], quarantine_reason: 'yaml_syntax_error' };
  }

  fm.action_type = inferActionType(fm);

  if (LINK_SCRUBBER_REGEX.test(contentStr)) {
    return {
      valid: false,
      errors: ['Link scrubber corruption detected in mobile inbox drop'],
      quarantine_reason: 'link_scrubber_corruption',
      frontmatter: fm
    };
  }

  const body = normalizePayloadBody(fmMatch[2]);

  if (!fm.source || typeof fm.source !== 'string') {
    errors.push("Missing or invalid 'source' in frontmatter");
  }
  if (!fm.skill || typeof fm.skill !== 'string') {
    errors.push("Missing or invalid 'skill' in frontmatter");
  }
  if (fm.status !== 'drop') {
    errors.push(`Expected status 'drop', got '${fm.status}'`);
  }
  if (!fm.topic || typeof fm.topic !== 'string') {
    errors.push("Missing or invalid 'topic' in frontmatter");
  }

  // Parse ISO date
  const date = deriveDropDate(fm, filename);

  if (!date) {
    errors.push("Unable to determine valid UTC date from 'created' or filename");
  }

  // Determine slug
  const slug = deriveDropSlug(fm, filename, 'mobile-research-drop');

  const content_sha256 = crypto.createHash('sha256').update(rawContent, 'utf8').digest('hex');
  const body_sha256 = crypto.createHash('sha256').update(body, 'utf8').digest('hex');

  return {
    valid: errors.length === 0,
    errors,
    quarantine_reason: errors.length > 0 ? 'invalid_schema' : null,
    frontmatter: fm,
    body,
    date,
    slug,
    content_sha256,
    body_sha256,
    unwrapped
  };
}

