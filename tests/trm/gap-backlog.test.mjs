import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getDatabase } from '../../modules/cache/db-schema.mjs';
import { executeGapTriage, parseGapItems, rfcSlugForGap } from '../../modules/trm/gap-triage-engine.mjs';
import { demoteGaps, promoteGaps } from '../../scripts/trm-gap-backlog.mjs';

const body = (n) => `[GAP-0${n}] **Notebook (topic ${n})**: Claim ${n}.`;
const LINK = 'wiki/research/rfc-gap-01-shared.md';
const open = (n) => `- [/] ${body(n)} (Drafted: [RFC](${LINK}))`;
const closed = (n) => `- [x] ${body(n)} (Resolved: [RFC](${LINK}))`;
const backlog = (n) => `- [~] ${body(n)} (Drafted: [RFC](${LINK}))`;
const slugOf = (line) => rfcSlugForGap(parseGapItems(line)[0]);

function withRepo(lines, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-backlog-'));
  fs.mkdirSync(path.join(dir, 'wiki', 'research'), { recursive: true });
  const gapsPath = path.join(dir, 'gaps.md');
  fs.writeFileSync(gapsPath, ['# Gaps', '', '## Active Research Gaps', '', ...lines, ''].join('\n'));
  const rows = () => fs.readFileSync(gapsPath, 'utf8').split('\n').filter((l) => l.startsWith('- ['));
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  return Promise.resolve(fn({ dir, gapsPath, rows })).finally(cleanup);
}

test('a backlog gap is parsed as its own status and keeps later fallback ids stable', () => {
  const [first, second] = parseGapItems(`${backlog(1)}\n- [ ] No id here`);
  assert.equal(first.status, 'backlog');
  assert.equal(second.id.startsWith('GAP-02'), true);
});

test('triage leaves backlog gaps alone, even with force', () => withRepo([backlog(1)], async ({ dir, gapsPath, rows }) => {
  const dbPath = path.join(dir, 'cache.db');
  getDatabase(dbPath).close();
  const result = await executeGapTriage({
    gapsFilePath: gapsPath, outputDir: path.join(dir, 'wiki', 'research'), dbPath, noExpand: true, provider: 'offline', webFallback: false, force: true
  });
  assert.equal(result.processed, 0);
  assert.deepEqual(rows(), [backlog(1)]);
}));

test('demote moves only the listed resolved gaps and writes a backup', () => withRepo([open(1), closed(2), closed(3)], ({ dir, gapsPath, rows }) => {
  const before = fs.readFileSync(gapsPath, 'utf8');
  const list = [body(1), body(2), body(9)];
  const dry = demoteGaps(gapsPath, list, { repoRoot: dir });
  assert.deepEqual([dry.demoted, dry.notFound], [1, [body(1), body(9)]]);
  assert.equal(fs.readFileSync(gapsPath, 'utf8'), before, 'a dry run must not write');

  const { backupPath } = demoteGaps(gapsPath, list, { repoRoot: dir, apply: true });
  assert.deepEqual(rows(), [open(1), backlog(2), closed(3)]);
  assert.equal(fs.readFileSync(backupPath, 'utf8'), before);
}));

test('demote changes as many copies of a repeated gap as the list names', () => withRepo([closed(1), closed(1)], ({ dir, gapsPath, rows }) => {
  demoteGaps(gapsPath, [body(1)], { repoRoot: dir, apply: true });
  assert.deepEqual(rows(), [backlog(1), closed(1)]);
}));

test('demote clears a resolved status that has no findings, and refuses a gap that has them', () => withRepo([closed(1), closed(2)], ({ dir, gapsPath, rows }) => {
  const file = (n) => path.join(dir, 'wiki', 'research', `${slugOf(closed(n))}.md`);
  const rfc = '---\nstatus: "resolved"\nresolved_at: "2026-12-04"\n---\ntext\n';
  fs.writeFileSync(file(1), rfc);
  fs.writeFileSync(file(2), `${rfc}\n## Automated Resolution (2026-12-20)\nReal finding\n`);
  const { hasFindings } = demoteGaps(gapsPath, [body(1), body(2)], { repoRoot: dir, apply: true });
  assert.equal(fs.readFileSync(file(1), 'utf8'), '---\nstatus: "draft"\n---\ntext\n');
  assert.deepEqual(hasFindings, [body(2)]);
  assert.deepEqual(rows(), [backlog(1), closed(2)]);
  assert.match(fs.readFileSync(file(2), 'utf8'), /status: "resolved"/);
}));

test('promote puts the oldest backlog gaps first in the queue as pending, without the old link', () => withRepo(
  [open(1), backlog(2), closed(3), backlog(4), backlog(5)],
  ({ gapsPath, rows }) => {
    const before = fs.readFileSync(gapsPath, 'utf8');
    assert.deepEqual(promoteGaps(gapsPath, 2), { promoted: 2, remaining: 1 });
    assert.equal(fs.readFileSync(gapsPath, 'utf8'), before, 'a dry run must not write');
    promoteGaps(gapsPath, 2, { apply: true });
    assert.deepEqual(rows(), [`- [ ] ${body(2)}`, `- [ ] ${body(4)}`, open(1), closed(3), backlog(5)]);
  }
));

test('promote does not queue the same gap twice', () => withRepo([open(1), backlog(1), backlog(2), backlog(2)], ({ gapsPath, rows }) => {
  promoteGaps(gapsPath, 5, { apply: true });
  assert.deepEqual(rows(), [`- [ ] ${body(2)}`, open(1), backlog(1), backlog(2)]);
}));

test('promote pauses at maxActive and auto-resumes when queue drains below it', () => withRepo(
  [open(1), open(2), backlog(3), backlog(4)],
  ({ gapsPath }) => {
    const paused = promoteGaps(gapsPath, 2, { apply: true, maxActive: 2 });
    assert.equal(paused.promoted, 0);
    assert.equal(paused.pausedByMaxActive, 2);
    const resumed = promoteGaps(gapsPath, 2, { apply: true, maxActive: 3 });
    assert.equal(resumed.promoted, 1);
  }
));

test('promote skips [FACT], [ARCHIVE], and [REPAIR] tagged backlog lines', () => withRepo(
  [
    `- [~] ${body(1)} [FACT] (Drafted: [RFC](${LINK}))`,
    `- [~] ${body(2)} [ARCHIVE] (Drafted: [RFC](${LINK}))`,
    `- [~] ${body(3)} [REPAIR] (Drafted: [RFC](${LINK}))`,
    backlog(4),
  ],
  ({ gapsPath, rows }) => {
    const result = promoteGaps(gapsPath, 3, { apply: true });
    assert.equal(result.promoted, 1);
    assert.equal(rows()[0], `- [ ] ${body(4)}`);
  }
));
