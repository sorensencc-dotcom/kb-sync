#!/usr/bin/env node
// ==============================================================================
// Post-upload grounding gate (RFC-NLM-05 Phase 2).
//
// Asserts, via the CLI's structured citations[] payload (never substring-
// matching free-text prose, which breaks on model phrasing variations), that
// the active notebook is actually grounded against the pack that was just
// uploaded. Runs as Stage 1.5 in scripts/notebooklm/kb-sync-nightly.sh,
// after Stage 1 (ingest-notebooklm.sh) succeeds and before Stage 2 (report
// generation).
//
// Exit 0: grounding verified.
// Exit 2: grounding check failed (empty or misattributed citations).
// Exit 1: usage/environment error (missing NOTEBOOK_ID, CLI bridge failure).
// ==============================================================================
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBashExecutable } from '../../modules/notebooklm/lib/bash-resolver.mjs';
import { resolveCitations, hasPackGrounding } from '../../modules/notebooklm/lib/grounding-citations.mjs';
import { synthesizeDynamicQuestions, loadClusterRegistry, selectChatTargets } from './chat-injection-runner.mjs';
import {
  DEFAULT_MINING_QUESTION_MANIFEST_PATH,
  filterUnminedQuestions,
  recordMinedQuestion,
} from '../mining/mining-question-manifest.mjs';
import { KB_TESTING_SANDBOX_UUID, KB_TESTING_FIXTURE_SOURCE_ID } from './sandbox-contract.mjs';
import { sleepSync } from '../../core/sleep.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const BRIDGE_SCRIPT = path.resolve(__dirname, 'run-nlm-chat.sh');
const timestamp = new Date().toISOString();
export const GROUNDING_PROMPT = `[${timestamp}] [KB-Sync Grounding Verification] What is the repo_root configuration in configs/notebooklm.yaml?`;

export function resolveGroundingQuestion(targetNotebookId, timestampStr = timestamp, options = {}) {
  const manifestPath = options.manifestPath || DEFAULT_MINING_QUESTION_MANIFEST_PATH;
  const excludeIds = options.excludeIds instanceof Set ? options.excludeIds : new Set();

  if (targetNotebookId === KB_TESTING_SANDBOX_UUID) {
    const sandboxQuestions = synthesizeDynamicQuestions({ uuid: targetNotebookId });
    const q = sandboxQuestions[0];
    return {
      prompt: q?.text || GROUNDING_PROMPT,
      question: q || null,
    };
  }

  try {
    const registry = loadClusterRegistry();
    const targets = selectChatTargets(registry, targetNotebookId);
    if (targets.length > 0) {
      const target = targets[0];
      const dateStr = String(timestampStr).slice(0, 10) || new Date().toISOString().slice(0, 10);
      const candidates = synthesizeDynamicQuestions(target).filter((q) => q?.text && !excludeIds.has(q.id));
      const fresh = filterUnminedQuestions(targetNotebookId, candidates, manifestPath);
      if (fresh.length > 0) {
        return {
          prompt: `[${timestampStr}] [KB-Sync Grounding Verification] ${fresh[0].text}`,
          question: fresh[0],
        };
      }

      const domainSuffix = target.domain ? ` (${target.domain})` : '';
      const deltaCandidate = {
        id: `grounding-delta-${dateStr}`,
        text: `As of ${dateStr}, what in ${target.title}${domainSuffix} is new, changed, or newly contradicted since the previous review? Cite the sources.`,
      };
      if (!excludeIds.has(deltaCandidate.id)) {
        const freshDelta = filterUnminedQuestions(targetNotebookId, [deltaCandidate], manifestPath);
        if (freshDelta.length > 0) {
          return {
            prompt: `[${timestampStr}] [KB-Sync Grounding Verification] ${freshDelta[0].text}`,
            question: freshDelta[0],
          };
        }
      }

      const uniqueCandidate = {
        id: `grounding-verify-${timestampStr}`,
        text: `As of ${timestampStr}, verify which sources in ${target.title}${domainSuffix} corroborate the latest repository changes and pack contents. Cite each.`,
      };
      return {
        prompt: `[${timestampStr}] [KB-Sync Grounding Verification] ${uniqueCandidate.text}`,
        question: uniqueCandidate,
      };
    }
  } catch {}

  return {
    prompt: `[${timestampStr}] [KB-Sync Grounding Verification] What is the repo_root configuration in configs/notebooklm.yaml?`,
    question: null,
  };
}

// run-nlm-chat.sh makes two NLM calls in a row (query, then source list), and
// each one gets its own TIMEOUT_MS. The outer limit has to cover both plus
// startup, or a slow query followed by a slow source list is killed mid-run.
export const BRIDGE_NLM_CALLS = 2;
export const BRIDGE_STARTUP_HEADROOM_MS = 30000;

export function resolveBridgeTimeoutMs(env = process.env) {
  const parsedInner = Number(env?.TIMEOUT_MS);
  const innerTimeoutMs = Number.isFinite(parsedInner) && parsedInner > 0 ? parsedInner : 90000;
  const floorMs = innerTimeoutMs * BRIDGE_NLM_CALLS + BRIDGE_STARTUP_HEADROOM_MS;
  const parsedOuter = Number(env?.GROUNDING_BRIDGE_TIMEOUT_MS);
  if (Number.isFinite(parsedOuter) && parsedOuter > 0) {
    return Math.max(parsedOuter, floorMs);
  }
  return floorMs;
}

export function resolveGroundingPrompt(targetNotebookId, timestampStr = timestamp, options = {}) {
  return resolveGroundingQuestion(targetNotebookId, timestampStr, options).prompt;
}

// Read pack_filename the same way ingest-notebooklm.sh does (configs/
// notebooklm.yaml, default "repo_knowledge_pack"). A hardcoded prefix here
// would reject every citation to a custom pack name -- the ingest pipeline
// already accounts for custom pack_filename, so the gate that checks its
// output has to match the same naming.
function readPackFilename() {
  const configPath = path.join(REPO_ROOT, 'configs', 'notebooklm.yaml');
  try {
    const content = fs.readFileSync(configPath, 'utf8');
    const match = content.match(/^\s*pack_filename\s*:\s*["']?([^"'#\r\n]+?)["']?\s*(#.*)?$/m);
    if (match) return match[1].trim();
  } catch {
    // Config missing/unreadable -- fall through to the default below.
  }
  return 'repo_knowledge_pack';
}

const PACK_FILENAME = readPackFilename();
// Chunked uploads are always named repo_knowledge_pack_part_* regardless of
// pack_filename -- core/chunk.sh hardcodes that prefix as shared infra used
// by every sync target (see the same reasoning in ingest-notebooklm.sh's
// poll_new_sources_active pattern).
const VALID_ATTRIBUTION_PREFIXES = [...new Set([PACK_FILENAME, 'repo_knowledge_pack_part_'])];

function fail(message, code = 2) {
  console.error(`[GROUNDING-GATE] FAILED: ${message}`);
  process.exit(code);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const notebookId = process.argv[2] || process.env.NOTEBOOK_ID;
  if (!notebookId) {
    fail('No NOTEBOOK_ID provided (pass as argv[1] or set NOTEBOOK_ID env var).', 1);
  }

  const isSandbox = notebookId === KB_TESTING_SANDBOX_UUID;
  const manifestPath = process.env.MINING_QUESTION_MANIFEST_PATH || DEFAULT_MINING_QUESTION_MANIFEST_PATH;
  const attemptedIds = new Set();

  const bashExe = resolveBashExecutable();
  const maxAttempts = Number(process.env.GROUNDING_MAX_ATTEMPTS) || 3;
  const retryDelayMs = Number(process.env.GROUNDING_RETRY_DELAY_MS) || 3000;

  let lastFailMessage = 'Zero structured citations returned.';
  let lastFailCode = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const attemptTs = attempt === 1 ? timestamp : new Date().toISOString();
    const resolved = resolveGroundingQuestion(notebookId, attemptTs, {
      manifestPath,
      excludeIds: attemptedIds,
    });
    if (resolved.question?.id) {
      attemptedIds.add(resolved.question.id);
    }
    const attemptPrompt = resolved.prompt;

    const result = spawnSync(bashExe, [BRIDGE_SCRIPT, notebookId, attemptPrompt], {
      encoding: 'utf8',
      timeout: resolveBridgeTimeoutMs(),
      windowsHide: true,
    });

    if (result.error) {
      fail(`Could not invoke CLI bridge (${BRIDGE_SCRIPT}): ${result.error.message}`, 1);
    }
    if (result.status !== 0) {
      fail(`CLI bridge exited ${result.status}. stderr: ${(result.stderr || '').trim()}`, 1);
    }

    let data;
    try {
      data = JSON.parse(result.stdout);
    } catch (err) {
      fail(`CLI response was not valid JSON: ${err.message}`, 1);
    }

    if (data.query?.status === 'error') {
      lastFailMessage = `NotebookLM query error: ${data.query.error || 'unknown error'}`;
      lastFailCode = 1;
    } else {
      // Once NotebookLM has accepted and answered the query, record it in the
      // manifest even if attribution fails so retries and subsequent runs do not
      // re-inject the identical prompt into the notebook's chat history.
      if (!isSandbox && resolved.question) {
        recordMinedQuestion(notebookId, resolved.question, manifestPath);
      }
      const citations = resolveCitations(data.query, data.sources);
      if (citations.length === 0) {
        lastFailMessage = 'Zero structured citations returned.';
        lastFailCode = 2;
      } else {
        const hasValidAttribution = isSandbox
          ? citations.length > 0 && citations.every(c => c.source_id === KB_TESTING_FIXTURE_SOURCE_ID && c.source_name)
          : hasPackGrounding(data.query, data.sources, VALID_ATTRIBUTION_PREFIXES);

        if (hasValidAttribution) {
          console.log(`[GROUNDING-GATE] PASSED: Grounding validated against ${isSandbox ? 'pinned sandbox fixture' : 'active pack'} (attempt ${attempt}/${maxAttempts}).`);
          process.exit(0);
        }

        lastFailMessage = 'Citations do not reference active pack sources.';
        lastFailCode = 2;
      }
    }

    if (attempt < maxAttempts) {
      console.warn(`[GROUNDING-GATE] Attempt ${attempt}/${maxAttempts} failed (${lastFailMessage}); retrying in ${retryDelayMs}ms...`);
      sleepSync(retryDelayMs);
    }
  }

  fail(lastFailMessage, lastFailCode);
}
