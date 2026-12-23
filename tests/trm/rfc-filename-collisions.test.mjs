import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { getDatabase } from '../../modules/cache/db-schema.mjs';
import { executeGapTriage, parseGapItems, rfcSlugForGap } from '../../modules/trm/gap-triage-engine.mjs';
import { planRfcMigration, applyRfcMigration, auditResolvedGaps, planResolvedRestore, applyResolvedRestore } from '../../scripts/trm-migrate-rfc-filenames.mjs';

const TITLE = 'The Sorensen Photographic Archive: Industrial Giants at Willow Run';
const line = (state, topic, text, link) => `- [${state}] [GAP-06] **${TITLE} (${topic})**: ${text}${link ? ` (Drafted: [RFC](${link}))` : ''}`;
const resolved = (topic, text, link) => `${line('x', topic, text)} (Resolved: [RFC](${link}))`;

async function withRepo(lines, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfc-collide-'));
  try {
    const research = path.join(dir, 'wiki', 'research');
    fs.mkdirSync(research, { recursive: true });
    const gapsPath = path.join(dir, 'gaps.md');
    fs.writeFileSync(gapsPath, `${lines.join('\n')}\n`);
    const dbPath = path.join(dir, 'cache.db');
    getDatabase(dbPath).close();
    const triage = (extra = {}) => executeGapTriage({
      gapsFilePath: gapsPath, outputDir: research, dbPath, noExpand: true, provider: 'offline', webFallback: false, ...extra
    });
    return await fn({ dir, research, gapsPath, triage });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

const links = (gapsPath) => [...fs.readFileSync(gapsPath, 'utf8').matchAll(/^- .*\[RFC\]\(([^)]+)\)/gm)].map((m) => m[1]);

test('pending gaps that reuse a local id each get their own RFC and keep their own registry line', async () => {
  await withRepo([
    line(' ', 'a160ce75 - Wright Field Meeting', 'Wibel met Schnacke.'),
    line(' ', '57534c20 - Intuition', 'Davis derived his profile.')
  ], async ({ dir, gapsPath, triage }) => {
    await triage();
    const registry = fs.readFileSync(gapsPath, 'utf8');
    assert.match(registry, /Wibel met Schnacke\./);
    assert.match(registry, /Davis derived his profile\./);
    const found = links(gapsPath);
    assert.equal(new Set(found).size, 2, registry);
    assert.match(fs.readFileSync(path.join(dir, found[0]), 'utf8'), /Wibel met Schnacke/);
    assert.match(fs.readFileSync(path.join(dir, found[1]), 'utf8'), /Davis derived/);
  });
});

test('the RFC name does not change when a gap goes from pending to drafted or resolved', () => {
  const slug = (l) => rfcSlugForGap(parseGapItems(l)[0]);
  const text = 'Some claim (see box 4).';
  assert.equal(slug(line(' ', 't', text)), slug(line('/', 't', text, 'wiki/research/x.md')));
  assert.equal(slug(line(' ', 't', text)), slug(resolved('t', text, 'wiki/research/x.md')));
});

test('forced triage keeps an RFC that already holds findings', async () => {
  await withRepo([line(' ', 'a', 'Claim A.')], async ({ dir, gapsPath, triage }) => {
    await triage();
    const file = path.join(dir, links(gapsPath)[0]);
    const checked = `---\nresolution_check: "needs_external_source"\n${fs.readFileSync(file, 'utf8').slice(4)}\n## Local Verification Check\nNo match.\n`;
    fs.writeFileSync(file, checked);
    await triage({ force: true });
    assert.equal(fs.readFileSync(file, 'utf8'), checked);
  });
});

test('registry text containing $ patterns survives triage unchanged', async () => {
  const text = "Cost was $& and $' and $$5.";
  await withRepo([line(' ', 'a', text)], async ({ gapsPath, triage }) => {
    await triage();
    assert.ok(fs.readFileSync(gapsPath, 'utf8').includes(text));
  });
});

const SHARED = 'wiki/research/rfc-gap-06-shared.md';
const rfcFor = (gapLine, extra = '') => `---\nstatus: "draft"\n---\n\n## 1. Problem Statement & Context\n${parseGapItems(gapLine)[0].description}\n\n## 2. Evidence\n${extra}`;
const noHistory = () => [];

test('migration moves only the open gaps that do not own the shared file', async () => {
  const owner = line('/', 'a', 'Claim A.', SHARED);
  const other = line('/', 'b', 'Claim B.', SHARED);
  const closed = resolved('c', 'Claim C.', SHARED);
  const alone = line('/', 'd', 'Claim D.', 'wiki/research/alone.md');
  await withRepo([owner, other, closed, alone], async ({ dir, research, gapsPath }) => {
    fs.writeFileSync(path.join(dir, SHARED), rfcFor(owner, 'finding A'));
    fs.writeFileSync(path.join(research, 'alone.md'), rfcFor(alone));
    const before = fs.readFileSync(gapsPath, 'utf8');
    assert.equal(planRfcMigration(before, { repoRoot: dir, history: noHistory }).moves.length, 1);
    assert.equal(fs.readFileSync(gapsPath, 'utf8'), before, 'planning must not write');

    const { backupPath } = applyRfcMigration(gapsPath, { repoRoot: dir, history: noHistory });
    assert.equal(fs.readFileSync(backupPath, 'utf8'), before);
    const after = fs.readFileSync(gapsPath, 'utf8');
    const rows = after.split('\n');
    assert.deepEqual([rows[0], rows[2], rows[3]], [owner, closed, alone]);
    assert.match(rows[1], /Claim B\./);
    const moved = links(gapsPath)[1];
    assert.notEqual(moved, SHARED);
    assert.match(fs.readFileSync(path.join(dir, moved), 'utf8'), /status: "draft"[\s\S]*Claim B\./);
    assert.match(fs.readFileSync(path.join(dir, SHARED), 'utf8'), /finding A/);
    assert.equal(planRfcMigration(after, { repoRoot: dir, history: noHistory }).moves.length, 0);
  });
});

test('migration restores an overwritten RFC from git history when it matches the gap', async () => {
  const owner = line('/', 'a', 'Claim A.', SHARED);
  const other = line('/', 'b', 'Claim B.', SHARED);
  await withRepo([owner, other], async ({ dir, gapsPath }) => {
    fs.writeFileSync(path.join(dir, SHARED), rfcFor(owner));
    const history = () => [rfcFor(line('/', 'z', 'unrelated')), rfcFor(other, 'old finding B')];
    const { moves } = applyRfcMigration(gapsPath, { repoRoot: dir, history });
    assert.equal(moves[0].source, 'history');
    assert.match(fs.readFileSync(path.join(dir, moves[0].to), 'utf8'), /old finding B/);
  });
});

test('migration finds overwritten RFCs that were only committed on another branch', async () => {
  const owner = line('/', 'a', 'Claim A.', SHARED);
  const other = line('/', 'b', 'Claim B.', SHARED);
  await withRepo([owner, other], async ({ dir, gapsPath }) => {
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args], { cwd: dir, stdio: 'pipe' });
    const commit = (text) => {
      fs.writeFileSync(path.join(dir, SHARED), text);
      git('add', SHARED);
      git('commit', '-m', 'rfc');
    };
    git('init', '-b', 'main');
    commit(rfcFor(owner));
    git('checkout', '-b', 'sync');
    commit(rfcFor(other, 'finding B é'));
    git('checkout', 'main');

    const { moves } = planRfcMigration(fs.readFileSync(gapsPath, 'utf8'), { repoRoot: dir });
    assert.equal(moves.length, 1);
    assert.equal(moves[0].source, 'history');
    assert.match(moves[0].rfc, /finding B é/);
  });
});

test('audit flags resolved gaps whose per-gap RFC is about another gap, not shared overviews', async () => {
  const good = resolved('a', 'Claim A.', SHARED);
  const wrong = resolved('b', 'Claim B.', SHARED);
  const overview = resolved('c', 'Claim C.', 'wiki/research/overview.md');
  const missing = resolved('d', 'Claim D.', 'wiki/research/rfc-gap-07-gone.md');
  await withRepo([good, wrong, overview, missing], async ({ dir, research, gapsPath }) => {
    fs.writeFileSync(path.join(dir, SHARED), rfcFor(good).replace('"draft"', '"resolved"'));
    fs.writeFileSync(path.join(research, 'overview.md'), 'Overview');
    const audit = auditResolvedGaps(fs.readFileSync(gapsPath, 'utf8'), { repoRoot: dir, history: noHistory });
    const of = (verdict) => audit.filter((r) => r.verdict === verdict).map((r) => r.description);
    assert.deepEqual(of('ok'), ['Claim A.'].map((d) => parseGapItems(good)[0].description));
    assert.deepEqual(of('other-gap'), [parseGapItems(wrong)[0].description]);
    assert.deepEqual(of('overview'), [parseGapItems(overview)[0].description]);
    assert.deepEqual(of('missing-file'), [parseGapItems(missing)[0].description]);
  });
});

const asResolved = (rfc) => rfc.replace('"draft"', '"resolved"');

test('restore gives a resolved gap its own overwritten RFC back and changes only its links', async () => {
  const owner = line('/', 'a', 'Claim A.', SHARED);
  const lost = `${line('x', 'b', 'Claim B.', SHARED)} (Resolved: [RFC](${SHARED}))`;
  await withRepo([owner, lost], async ({ dir, gapsPath }) => {
    fs.writeFileSync(path.join(dir, SHARED), rfcFor(owner));
    // Newest first: a later draft must not win over the resolved version.
    const history = () => [rfcFor(lost, 'later draft'), asResolved(rfcFor(lost, 'finding B')), asResolved(rfcFor(lost, 'older B'))];
    const before = fs.readFileSync(gapsPath, 'utf8');
    assert.equal(planResolvedRestore(before, { repoRoot: dir, history }).moves.length, 1);
    assert.equal(fs.readFileSync(gapsPath, 'utf8'), before, 'planning must not write');

    const { moves, backupPath } = applyResolvedRestore(gapsPath, { repoRoot: dir, history });
    const { to } = moves[0];
    const after = fs.readFileSync(gapsPath, 'utf8');
    assert.equal(after, before.replace(lost, lost.replaceAll(SHARED, to)));
    assert.equal(fs.readFileSync(backupPath, 'utf8'), before);
    assert.match(fs.readFileSync(path.join(dir, to), 'utf8'), /status: "resolved"[\s\S]*finding B/);
    assert.equal(fs.readFileSync(path.join(dir, SHARED), 'utf8'), rfcFor(owner));
    assert.equal(planResolvedRestore(after, { repoRoot: dir, history }).moves.length, 0);
  });
});

test('restore covers a resolved gap that is the only one left on the shared file', async () => {
  const lost = resolved('b', 'Claim B.', SHARED);
  await withRepo([lost], async ({ dir, gapsPath }) => {
    fs.writeFileSync(path.join(dir, SHARED), rfcFor(line('/', 'a', 'Claim A.')));
    const history = () => [asResolved(rfcFor(lost))];
    assert.equal(planResolvedRestore(fs.readFileSync(gapsPath, 'utf8'), { repoRoot: dir, history }).moves.length, 1);
  });
});

test('restore leaves open gaps, correct RFCs, overviews, missing files and draft-only history alone', async () => {
  const open = line('/', 'a', 'Claim A.', SHARED);
  const good = resolved('b', 'Claim B.', 'wiki/research/rfc-gap-07-good.md');
  const overview = resolved('c', 'Claim C.', 'wiki/research/overview.md');
  const missing = resolved('d', 'Claim D.', 'wiki/research/rfc-gap-07-gone.md');
  const draftOnly = resolved('e', 'Claim E.', SHARED);
  await withRepo([open, good, overview, missing, draftOnly], async ({ dir, research, gapsPath }) => {
    fs.writeFileSync(path.join(dir, SHARED), rfcFor(line('/', 'z', 'unrelated')));
    fs.writeFileSync(path.join(research, 'rfc-gap-07-good.md'), rfcFor(good));
    fs.writeFileSync(path.join(research, 'overview.md'), 'Overview');
    const history = () => [...[open, good, overview, missing].map((l) => asResolved(rfcFor(l))), rfcFor(draftOnly)];
    const plan = planResolvedRestore(fs.readFileSync(gapsPath, 'utf8'), { repoRoot: dir, history });
    assert.deepEqual(plan, { moves: [], skipped: [] });
  });
});

test('restore never overwrites a file at the new name: links a resolved one, skips a draft', async () => {
  const lost = resolved('b', 'Claim B.', SHARED);
  await withRepo([lost], async ({ dir, gapsPath }) => {
    fs.writeFileSync(path.join(dir, SHARED), rfcFor(line('/', 'a', 'Claim A.')));
    const history = () => [asResolved(rfcFor(lost, 'from history'))];
    const before = fs.readFileSync(gapsPath, 'utf8');
    const target = path.join(dir, planResolvedRestore(before, { repoRoot: dir, history }).moves[0].to);

    fs.writeFileSync(target, rfcFor(lost, 'open draft'));
    const { moves, skipped } = applyResolvedRestore(gapsPath, { repoRoot: dir, history });
    assert.deepEqual([moves.length, skipped.length], [0, 1]);
    assert.equal(fs.readFileSync(gapsPath, 'utf8'), before);
    assert.match(fs.readFileSync(target, 'utf8'), /open draft/);

    fs.writeFileSync(target, asResolved(rfcFor(lost, 'already there')));
    assert.equal(applyResolvedRestore(gapsPath, { repoRoot: dir, history }).moves[0].source, 'existing');
    assert.match(fs.readFileSync(target, 'utf8'), /already there/);
    assert.notEqual(links(gapsPath)[0], SHARED);
  });
});

test('restore does not put a resolved RFC at a name an open gap with the same text would use', async () => {
  const lost = resolved('b', 'Claim B.', SHARED);
  const twin = line('/', 'b', 'Claim B.', SHARED);
  await withRepo([lost, twin], async ({ dir, gapsPath }) => {
    fs.writeFileSync(path.join(dir, SHARED), rfcFor(line('/', 'a', 'Claim A.')));
    const history = () => [asResolved(rfcFor(lost))];
    const plan = planResolvedRestore(fs.readFileSync(gapsPath, 'utf8'), { repoRoot: dir, history });
    assert.deepEqual([plan.moves.length, plan.skipped.length], [0, 1]);
  });
});
