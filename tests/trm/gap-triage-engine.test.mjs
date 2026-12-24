import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { evaluateClaim, parseNumericRange, reconcileResolvedGaps, slugifyTopicKey } from '../../modules/trm/gap-triage-engine.mjs';

test('parseNumericRange handles single values, ranges, and approximations', () => {
  assert.deepEqual(parseNumericRange('6,792 aircraft'), { min: 6792, max: 6792, unit: 'aircraft' });
  assert.deepEqual(parseNumericRange('6400-6500 units'), { min: 6400, max: 6500, unit: 'units' });
  assert.deepEqual(parseNumericRange('~12.5 tons'), { min: 12.5, max: 12.5, unit: 'tons' });
});

test('evaluateClaim flags contradiction when claim falls outside settled tolerance', () => {
  const settled = {
    'FACT-01': {
      fact_id: 'FACT-01',
      entity: 'Willow Run',
      attribute: 'production',
      canonical_value: 8685,
      tolerance_pct: 0,
    },
  };
  const claim = { entity: 'Willow Run', attribute: 'production', raw_value: '6500 aircraft' };

  const res = evaluateClaim(claim, settled);

  assert.equal(res.action, 'CONTRADICTION_DETECTED');
  assert.ok(res.conflictDraftFilename.length <= 64);
});

// Runs reconcileResolvedGaps on a real registry and vault in a temp folder.
async function reconcile(t, registry, factText, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reconcile-gaps-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const gapsPath = path.join(dir, 'gaps.md');
  const topic = path.join(dir, 'topics', 'topic1');
  fs.mkdirSync(topic, { recursive: true });
  fs.writeFileSync(gapsPath, registry);
  fs.writeFileSync(path.join(topic, 'extracted-facts.json'), JSON.stringify([{ text: factText }]));
  const result = await reconcileResolvedGaps(gapsPath, { vaultRoot: dir, ...options });
  return { result, saved: fs.readFileSync(gapsPath, 'utf8') };
}

const DRAFTED = '- [/] [GAP-01] Elephant Giraffe Zebra\n';
const MATCHING_FACT = 'An elephant and a giraffe and a zebra walked into a bar.';

test('reconcileResolvedGaps returns empty if gaps file is missing', async () => {
  const result = await reconcileResolvedGaps(path.join(os.tmpdir(), 'reconcile-gaps-missing', 'gaps.md'));
  assert.deepEqual(result, { resolvedCount: 0, resolvedGaps: [] });
});

test('reconcileResolvedGaps leaves open and resolved gaps alone', async (t) => {
  const registry = '- [ ] [GAP-01] Elephant Giraffe Zebra\n- [x] [GAP-02] Resolved gap\n';
  const { result, saved } = await reconcile(t, registry, MATCHING_FACT);
  assert.deepEqual(result, { resolvedCount: 0, resolvedGaps: [] });
  assert.equal(saved, registry);
});

test('reconcileResolvedGaps leaves the file alone if facts do not match keywords', async (t) => {
  const { result, saved } = await reconcile(t, DRAFTED, 'Delta Epsilon');
  assert.deepEqual(result, { resolvedCount: 0, resolvedGaps: [] });
  assert.equal(saved, DRAFTED);
});

test('reconcileResolvedGaps updates file if facts match keywords', async (t) => {
  const { result, saved } = await reconcile(t, DRAFTED, MATCHING_FACT);
  assert.deepEqual(result, { resolvedCount: 1, resolvedGaps: ['GAP-01--elephant-giraffe-zebra'] });
  assert.equal(saved, '- [x] [GAP-01] Elephant Giraffe Zebra\n');
});

test('reconcileResolvedGaps matches but skips writing if dryRun is true', async (t) => {
  const { result, saved } = await reconcile(t, DRAFTED, MATCHING_FACT, { dryRun: true });
  assert.deepEqual(result, { resolvedCount: 1, resolvedGaps: ['GAP-01--elephant-giraffe-zebra'] });
  assert.equal(saved, DRAFTED);
});

test('slugifyTopicKey creates stable slug fragments from titles', () => {
  // Basic cases
  assert.equal(slugifyTopicKey('Hello World'), 'hello-world');
  assert.equal(slugifyTopicKey('SIMPLE'), 'simple');

  // Strip ** markers
  assert.equal(slugifyTopicKey('**Bold Title**'), 'bold-title');
  assert.equal(slugifyTopicKey('** Leading and Trailing **'), 'leading-and-trailing');
  assert.equal(slugifyTopicKey('**Partial** Bold'), 'partial-bold');

  // Stop at ` (`
  assert.equal(slugifyTopicKey('Main Topic (Extra context)'), 'main-topic');
  assert.equal(slugifyTopicKey('**Main Topic** (Extra context)'), 'main-topic');

  // Hyphen trimming and non-alphanumeric replacement
  assert.equal(slugifyTopicKey('---Hello---World---'), 'hello-world');
  assert.equal(slugifyTopicKey('Hello!@#$%^World'), 'hello-world');

  // Truncation at 48 chars
  const longTitle = 'a'.repeat(60);
  assert.equal(slugifyTopicKey(longTitle), 'a'.repeat(48));

  // Truncation respects hyphen trimming at the end
  const titleWithHyphenAtCut = 'a'.repeat(47) + '-b';
  assert.equal(slugifyTopicKey(titleWithHyphenAtCut), 'a'.repeat(47));

  // Falsy/empty
  assert.equal(slugifyTopicKey(''), '');
  assert.equal(slugifyTopicKey(null), '');
  assert.equal(slugifyTopicKey(undefined), '');
});
