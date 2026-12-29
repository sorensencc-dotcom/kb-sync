import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRIDGE_NLM_CALLS, resolveBridgeTimeoutMs, resolveGroundingPrompt, resolveGroundingQuestion } from '../scripts/notebooklm/verify-grounding-gate.mjs';
import { filterUnminedQuestions, recordMinedQuestion } from '../scripts/mining/mining-question-manifest.mjs';
import { KB_TESTING_SANDBOX_UUID } from '../scripts/notebooklm/sandbox-contract.mjs';

test('verify-grounding-gate resolves dynamic domain questions for registered cluster notebooks', () => {
  const agentHarnessUuid = '359b346c-6af7-4ba3-baef-b985c9e6e1af';
  const timestamp = '2026-11-04T12:00:00.000Z';
  const prompt = resolveGroundingPrompt(agentHarnessUuid, timestamp);

  assert.ok(prompt.startsWith(`[${timestamp}] [KB-Sync Grounding Verification] `));
  assert.doesNotMatch(
    prompt,
    /What is the repo_root configuration in configs\/notebooklm\.yaml\?/,
    'Registered notebook must not fall back to static repo_root configuration query'
  );
  assert.match(
    prompt,
    /(Graft|SAM|Herdr|harness|subagent|terminal)/i,
    'Agent Harness notebook must receive domain-anchored harness inquiry'
  );
});

test('verify-grounding-gate preserves sandbox contract for KB_TESTING_SANDBOX_UUID', () => {
  const prompt = resolveGroundingPrompt(KB_TESTING_SANDBOX_UUID);
  assert.match(
    prompt,
    /For Entity ALPHA-101/i,
    'Sandbox notebook must preserve pinned fixture inquiry'
  );
});

test('verify-grounding-gate falls back to timestamped grounding prompt for unknown notebooks', () => {
  const unknownUuid = '00000000-0000-0000-0000-000000000000';
  const timestamp = '2026-11-04T12:00:00.000Z';
  const prompt = resolveGroundingPrompt(unknownUuid, timestamp);

  assert.equal(
    prompt,
    `[${timestamp}] [KB-Sync Grounding Verification] What is the repo_root configuration in configs/notebooklm.yaml?`
  );
});

test('verify-grounding-gate deduplicates repeated prompts via mining-question-manifest', () => {
  const agentHarnessUuid = '359b346c-6af7-4ba3-baef-b985c9e6e1af';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grounding-gate-dedup-'));
  const manifestPath = path.join(tmpDir, 'manifest.json');

  try {
    const seenTexts = new Set();

    // Call 1: first domain question
    const r1 = resolveGroundingQuestion(agentHarnessUuid, '2026-12-12T01:09:24.525Z', { manifestPath });
    assert.ok(r1.question?.text);
    assert.ok(!seenTexts.has(r1.question.text));
    seenTexts.add(r1.question.text);
    recordMinedQuestion(agentHarnessUuid, r1.question, manifestPath);

    // Call 2: second domain question (different from Call 1)
    const r2 = resolveGroundingQuestion(agentHarnessUuid, '2026-12-12T03:49:16.090Z', { manifestPath });
    assert.ok(r2.question?.text);
    assert.ok(!seenTexts.has(r2.question.text), 'Second run must not repeat first question');
    seenTexts.add(r2.question.text);
    recordMinedQuestion(agentHarnessUuid, r2.question, manifestPath);

    // Call 3: daily delta question (different from Call 1 & 2, still domain-anchored)
    const r3 = resolveGroundingQuestion(agentHarnessUuid, '2026-12-12T16:21:00.458Z', { manifestPath });
    assert.ok(r3.question?.text);
    assert.ok(!seenTexts.has(r3.question.text), 'Third run must not repeat earlier questions');
    assert.match(r3.prompt, /(Agent Harnesses|Local Execution|harness|subagent|terminal)/i);
    seenTexts.add(r3.question.text);
    recordMinedQuestion(agentHarnessUuid, r3.question, manifestPath);

    // Call 4 (same day): unique timestamped verification question
    const r4 = resolveGroundingQuestion(agentHarnessUuid, '2026-12-12T20:00:00.000Z', { manifestPath });
    assert.ok(r4.question?.text);
    assert.ok(!seenTexts.has(r4.question.text), 'Fourth run on same day must remain unique');
    assert.match(r4.prompt, /(Agent Harnesses|Local Execution|harness|subagent|terminal)/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('filterUnminedQuestions deduplicates kb-sync entity prompts within 24h even when snippet line counts change', () => {
  const notebookId = '76e1932c-054a-4520-9e83-5e882dffc938';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'entity-dedup-'));
  const manifestPath = path.join(tmpDir, 'manifest.json');
  const t0 = Date.parse('2026-12-12T06:00:00.000Z');
  const t12h = Date.parse('2026-12-12T18:00:00.000Z');
  const t25h = Date.parse('2026-12-13T07:00:00.000Z');

  try {
    const q1 = {
      id: 'ast-entity-1-abc123',
      entityId: 'wiki/entities/kb-sync--scripts-pipeline-sync-rolling-ledgers.mjs--883dc84c.md',
      text: 'Investigate recently modified entity "kb-sync--scripts-pipeline-sync-rolling-ledgers.mjs--883dc84c" in IronLedger Architecture: Metadata inventory (675 lines).',
    };
    const q2SameEntityUpdatedLines = {
      id: 'ast-entity-1-abc123',
      entityId: 'wiki/entities/kb-sync--scripts-pipeline-sync-rolling-ledgers.mjs--883dc84c.md',
      text: 'Investigate recently modified entity "kb-sync--scripts-pipeline-sync-rolling-ledgers.mjs--883dc84c" in IronLedger Architecture: Metadata inventory (679 lines).',
    };

    recordMinedQuestion(notebookId, q1, manifestPath, { nowIso: new Date(t0).toISOString() });

    const within24h = filterUnminedQuestions(notebookId, [q2SameEntityUpdatedLines], manifestPath, { nowMs: t12h });
    assert.equal(within24h.length, 0, 'Same entityId with updated line count must be deduplicated within 24h');

    const after24h = filterUnminedQuestions(notebookId, [q2SameEntityUpdatedLines], manifestPath, { nowMs: t25h });
    assert.equal(after24h.length, 1, 'Same entityId with updated snippet may be re-evaluated after 24h cooldown');

    const exactRepeatAfter24h = filterUnminedQuestions(notebookId, [q1], manifestPath, { nowMs: t25h });
    assert.equal(exactRepeatAfter24h.length, 0, 'Exact same question text must remain deduplicated even after 24h');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveBridgeTimeoutMs covers both run-nlm-chat.sh NLM calls (query + source list) plus headroom', () => {
  assert.equal(resolveBridgeTimeoutMs({}), 210000);
  assert.equal(resolveBridgeTimeoutMs({ TIMEOUT_MS: '90000' }), 210000);
  assert.equal(resolveBridgeTimeoutMs({ TIMEOUT_MS: '120000' }), 270000);
  assert.equal(resolveBridgeTimeoutMs({ TIMEOUT_MS: '90000', GROUNDING_BRIDGE_TIMEOUT_MS: '300000' }), 300000);
  assert.equal(resolveBridgeTimeoutMs({ TIMEOUT_MS: '90000', GROUNDING_BRIDGE_TIMEOUT_MS: '120000' }), 210000);
});

test('run-nlm-chat.sh still makes exactly the two NLM calls resolveBridgeTimeoutMs budgets for', () => {
  const bridge = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/notebooklm/run-nlm-chat.sh'), 'utf8');
  const calls = bridge.split('\n').filter((l) => !l.trim().startsWith('#') && /\bnlm_(chat|source_list)_json\s+"/.test(l));
  assert.equal(calls.length, BRIDGE_NLM_CALLS);
});
