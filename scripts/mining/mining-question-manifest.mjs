import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { updateJsonLocked } from '../../modules/trm/storage/transaction-manager.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_MINING_QUESTION_MANIFEST_PATH = path.join(REPO_ROOT, '.kb_cache', 'mining-question-manifest.json');

export const DEFAULT_ENTITY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function miningQuestionKey(notebookId, question) {
  const text = typeof question === 'string' ? question : question?.text;
  if (!text) return null;
  const entityId = typeof question === 'string' ? '' : (question.entityId || question.id || '');
  const questionHash = crypto.createHash('sha256').update(text.trim().replace(/\s+/g, ' ').toLowerCase()).digest('hex');
  return JSON.stringify([notebookId, String(entityId), questionHash]);
}

function miningEntityKey(notebookId, question) {
  if (!question || typeof question === 'string' || !question.entityId) return null;
  return JSON.stringify([notebookId, String(question.entityId)]);
}

function isEntityInCooldown(entityTimestamps, entityKey, nowMs, cooldownMs) {
  if (!entityKey || cooldownMs <= 0) return false;
  const recorded = entityTimestamps?.[entityKey];
  if (!recorded) return false;
  const recordedMs = Date.parse(recorded);
  return Number.isFinite(recordedMs) && (nowMs - recordedMs) < cooldownMs;
}

export function filterUnminedQuestions(notebookId, questions, manifestPath = DEFAULT_MINING_QUESTION_MANIFEST_PATH, options = {}) {
  let answeredKeys = [];
  let entityTimestamps = {};
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    answeredKeys = manifest.last_mined_answer_keys;
    if (!Array.isArray(answeredKeys)) throw new Error(`Invalid last_mined_answer_keys in ${manifestPath}`);
    if (manifest.last_mined_entity_timestamps && typeof manifest.last_mined_entity_timestamps === 'object') {
      entityTimestamps = manifest.last_mined_entity_timestamps;
    }
  }

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const cooldownMs = options.entityCooldownMs ?? DEFAULT_ENTITY_COOLDOWN_MS;
  const seen = new Set(answeredKeys);
  const seenEntities = new Set();

  return questions.filter((question) => {
    const key = miningQuestionKey(notebookId, question);
    if (!key || seen.has(key)) return false;
    const entityKey = miningEntityKey(notebookId, question);
    if (entityKey && (seenEntities.has(entityKey) || isEntityInCooldown(entityTimestamps, entityKey, nowMs, cooldownMs))) {
      return false;
    }
    seen.add(key);
    if (entityKey) seenEntities.add(entityKey);
    return true;
  });
}

export function recordMinedQuestion(notebookId, question, manifestPath = DEFAULT_MINING_QUESTION_MANIFEST_PATH, options = {}) {
  const key = miningQuestionKey(notebookId, question);
  if (!key) return;
  const entityKey = miningEntityKey(notebookId, question);
  const nowIso = options.nowIso || new Date().toISOString();
  if (fs.existsSync(manifestPath)) {
    const current = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!Array.isArray(current.last_mined_answer_keys)) {
      throw new Error(`Invalid last_mined_answer_keys in ${manifestPath}`);
    }
  }
  updateJsonLocked(manifestPath, (manifest) => {
    if (!Array.isArray(manifest.last_mined_answer_keys)) {
      if (Object.keys(manifest).length > 0) throw new Error(`Invalid last_mined_answer_keys in ${manifestPath}`);
      manifest.last_mined_answer_keys = [];
    }
    if (!manifest.last_mined_answer_keys.includes(key)) manifest.last_mined_answer_keys.push(key);
    if (entityKey) {
      if (!manifest.last_mined_entity_timestamps || typeof manifest.last_mined_entity_timestamps !== 'object') {
        manifest.last_mined_entity_timestamps = {};
      }
      manifest.last_mined_entity_timestamps[entityKey] = nowIso;
    }
    return manifest;
  });
}
