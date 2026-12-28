import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { applyBaseline, checkBaselineShrinks, checkEvalHarnessReached, checkMissingMaxBuffer, checkMissingWindowsHide, checkRuleTable, checkUnlockedReadModifyWrite, checkUnreachedTests, checkUnreachedTestBaselineShrinks, loadBaseBaseline } from '../scripts/lint-ratchet.mjs';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';

const lint = (source) => checkUnlockedReadModifyWrite('scripts/sample.mjs', source);

test('read-modify-write: flags a read and write of one path without a lock', () => {
  const [found, ...rest] = lint(`
    function add(row) {
      const lines = fs.readFileSync(file, 'utf8');
      writeFileAtomic(file, lines + row);
    }`);
  assert.equal(rest.length, 0);
  assert.equal(found.line, 4);
  assert.match(found.message, /^\[LINT_NO_UNLOCKED_READ_MODIFY_WRITE\] scripts\/sample\.mjs:4:7: .*updateJsonLocked.*acquireLock/);
});

test('read-modify-write: flags a read and write split across functions (the #205 shape)', () => {
  assert.equal(lint(`
    function load() { return JSON.parse(fs.readFileSync(CATEGORIES_PATH, 'utf8')); }
    function save(data) { writeFileAtomic(CATEGORIES_PATH, JSON.stringify(data)); }`).length, 1);
});

test('read-modify-write: a lock elsewhere in the file does not cover an unlocked function', () => {
  assert.equal(lint(`
    function safe() { const lock = acquireLock(file + '.lock'); lock.release(); }
    async function unsafe() {
      const text = await fs.promises.readFile(file, 'utf8');
      await fs.promises.writeFile(file, text + 'x');
    }`).length, 1);
});

test('read-modify-write: allows locked updates, plain writes, and exclusive creates', () => {
  assert.deepEqual(lint(`
    function locked() {
      const lock = acquireLock(file + '.lock');
      try { fs.writeFileSync(file, fs.readFileSync(file, 'utf8') + 'x'); } finally { lock.release(); }
    }
    function report() { fs.writeFileSync(reportPath, fs.readFileSync(inputPath, 'utf8')); }
    function create() { fs.readFileSync(target); fs.writeFileSync(target, body, { flag: 'wx' }); }`), []);
});

const hits = (count) => Array.from({ length: count }, () => ({ rule: 'r', file: 'a.mjs', message: 'm' }));

test('baseline: allows old cases, fails when a change adds one', () => {
  const baseline = { r: { 'a.mjs': 2 } };
  assert.deepEqual(applyBaseline(hits(2), baseline), []);
  const failures = applyBaseline(hits(3), baseline);
  assert.equal(failures.length, 3);
  assert.match(failures[0].message, /baseline is 2, so the change added 1/);
  assert.equal(applyBaseline(hits(1), {}).length, 1);
});

test('baseline: a full run fails when a count is higher than what is left', () => {
  const baseline = { r: { 'a.mjs': 2 } };
  assert.match(applyBaseline(hits(1), baseline, { requireTight: true })[0].message, /LINT_STALE_BASELINE.*Lower it to 1/);
  assert.match(applyBaseline([], baseline, { requireTight: true })[0].message, /Delete the entry/);
  assert.deepEqual(applyBaseline([], baseline), []);
});

test('unreached tests: follows npm scripts from the workflow and flags what none of them names', () => {
  const workflow = 'run: npm run test:all\n';
  const scripts = {
    'test:all': 'npm run test:core && npm run -s test:more',
    'test:core': 'node --test tests/a.test.mjs',
    'test:more': 'vitest run tests/b.test.ts',
    'test:manual': 'node --test tests/c.test.mjs',
  };
  const found = checkUnreachedTests(['tests/a.test.mjs', 'tests/b.test.ts', 'tests/c.test.mjs', 'tests/helper.mjs'], [workflow], scripts);
  assert.deepEqual(found.map((v) => v.file), ['tests/c.test.mjs']);
  assert.match(found[0].message, /LINT_NO_UNREACHED_TEST.*test:invariants.*test:vitest/);
});

test('max buffer: flags captures that keep the 1 MiB default', () => {
  const lines = (source) => checkMissingMaxBuffer('scripts/sample.mjs', source).map((v) => v.line);
  assert.deepEqual(lines(`spawnSync('nlm', args, { encoding: 'utf8' });
execSync('git ls-files');
execFile('nlm', args, (error, stdout) => {});
cp.execFileSync('git', args, { stdio: ['ignore', 'pipe', 'pipe'] });`), [1, 2, 3, 4]);
  assert.deepEqual(lines(`spawnSync('nlm', args, { maxBuffer: CLI_MAX_BUFFER });
execFileSync('git', args, { stdio: 'inherit' });
execFileSync('git', args, { ...options });
spawnSync('git', args, options);
/x/.exec(text);
pattern.exec(text);`), []);
});

test('rule table: flags an unlisted rule and a listed code nothing reports', () => {
  const messages = checkRuleTable('CLAUDE.md', '| a | `LINT_KEPT` |\n| b | `LINT_GONE` |', ["'[LINT_KEPT] x'", "'[LINT_NEW] x'"])
    .map((violation) => violation.message);
  assert.equal(messages.length, 2);
  assert.match(messages[0], /LINT_NEW is enforced but not listed/);
  assert.match(messages[1], /LINT_GONE is listed but no rule reports it/);
});

test('eval harness: actual repository wires eval:kbs into CI and test:all', () => {
  const workflow = fs.readFileSync(new URL('../.github/workflows/test-suite.yml', import.meta.url), 'utf8');
  const { scripts } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.deepEqual(checkEvalHarnessReached(workflow, scripts), []);
});

test('eval harness: flags disconnected, half-connected, commented, and --case-filtered wirings', () => {
  const unreached = checkEvalHarnessReached(
    'run: npm run lint:invariants\n# npm run eval:kbs\n',
    {
      'lint:invariants': 'node scripts/lint-invariants.mjs',
      'test:all': 'npm run lint:invariants',
      'eval:kbs': 'node evals/run-evals.mjs',
    },
  );
  assert.equal(unreached.length, 2);
  assert.match(unreached[0].message, /LINT_NO_UNREACHED_EVAL.*connect npm run eval:kbs/i);

  const missingCi = checkEvalHarnessReached(
    'run: npm run test:other\n',
    {
      'test:other': 'node --test tests/other.test.mjs',
      'test:all': 'npm run test:other && npm run eval:kbs',
      'eval:kbs': 'node evals/run-evals.mjs',
    },
  );
  assert.deepEqual(missingCi.map((v) => v.file), ['.github/workflows/test-suite.yml']);

  const missingTestAll = checkEvalHarnessReached(
    'run: npm run eval:kbs\n',
    {
      'test:all': 'npm run test:other',
      'test:other': 'node --test tests/other.test.mjs',
      'eval:kbs': 'node evals/run-evals.mjs',
    },
  );
  assert.deepEqual(missingTestAll.map((v) => v.file), ['package.json']);

  const filtered = checkEvalHarnessReached(
    'run: npm run eval:kbs\n',
    {
      'test:all': 'npm run eval:kbs -- --case KBS-E03',
      'eval:kbs': 'node evals/run-evals.mjs --case KBS-E03',
    },
  );
  assert.equal(filtered.length, 3);
  for (const v of filtered) assert.match(v.message, /LINT_NO_UNREACHED_EVAL/);
});

test('unreached-tests baseline ratchet: flags adding a new entry', () => {
  const base = { 'no-unreached-tests': { 'tests/sync-rolling-ledgers.test.mjs': 1 } };
  const current = {
    'no-unreached-tests': {
      'tests/sync-rolling-ledgers.test.mjs': 1,
      'tests/archive-rolling-docs.test.mjs': 1,
    },
  };
  const found = checkUnreachedTestBaselineShrinks(current, base);
  assert.equal(found.length, 1);
  assert.match(found[0].message, /LINT_UNREACHED_TEST_BASELINE_GREW/);
  assert.match(found[0].message, /tests\/archive-rolling-docs\.test\.mjs/);
  assert.match(found[0].message, /package\.json script that both test:all and CI run/);
});

test('unreached-tests baseline ratchet: flags increasing an existing count', () => {
  const base = { 'no-unreached-tests': { 'tests/archive-rolling-docs.test.mjs': 1 } };
  const current = { 'no-unreached-tests': { 'tests/archive-rolling-docs.test.mjs': 2 } };
  const found = checkUnreachedTestBaselineShrinks(current, base);
  assert.equal(found.length, 1);
  assert.match(found[0].message, /LINT_UNREACHED_TEST_BASELINE_GREW/);
  assert.match(found[0].message, /tests\/archive-rolling-docs\.test\.mjs/);
  assert.match(found[0].message, /from 1 to 2/);
  assert.match(found[0].message, /package\.json script that both test:all and CI run/);
});

test('unreached-tests baseline ratchet: allows removing entries', () => {
  const base = {
    'no-unreached-tests': {
      'tests/archive-rolling-docs.test.mjs': 1,
      'tests/trm-drive-ingest.test.mjs': 1,
    },
  };
  const current = { 'no-unreached-tests': { 'tests/archive-rolling-docs.test.mjs': 1 } };
  assert.deepEqual(checkUnreachedTestBaselineShrinks(current, base), []);
});

test('unreached-tests baseline ratchet: allows unchanged entries', () => {
  const base = {
    'no-unreached-tests': {
      'tests/archive-rolling-docs.test.mjs': 1,
      'tests/verify-grounding-gate.test.mjs': 1,
    },
  };
  assert.deepEqual(checkUnreachedTestBaselineShrinks(base, base), []);
});

test('unreached-tests baseline ratchet: leaves other baseline rules unaffected', () => {
  const base = {
    'no-default-max-buffer': { 'scripts/example.mjs': 1 },
    'no-unlocked-read-modify-write': { 'scripts/example.mjs': 1 },
    'no-unreached-tests': { 'tests/archive-rolling-docs.test.mjs': 1 },
  };
  const current = {
    'no-default-max-buffer': { 'scripts/example.mjs': 3, 'scripts/new.mjs': 1 },
    'no-unlocked-read-modify-write': { 'scripts/example.mjs': 2 },
    'no-unreached-tests': { 'tests/archive-rolling-docs.test.mjs': 1 },
  };
  assert.deepEqual(checkUnreachedTestBaselineShrinks(current, base), []);
});

test('unreached tests: once CI runs the discovery runner, only quarantined files are unreached', () => {
  const scripts = { 'test:discovered': 'node scripts/run-tests.mjs' };
  const quarantine = { quarantined: { 'tests/broken.test.mjs': 'why' }, windowsOnly: { 'tests/win.test.mjs': 'why' } };
  const files = ['tests/new.test.mjs', 'tests/broken.test.mjs', 'tests/win.test.mjs'];
  const unreached = (workflow) => checkUnreachedTests(files, [workflow], scripts, quarantine).map((v) => v.file);
  assert.deepEqual(unreached('run: npm run test:discovered'), ['tests/broken.test.mjs', 'tests/win.test.mjs']);
  assert.deepEqual(unreached('run: npm run test:discovered\nrun: node scripts/run-tests.mjs --windows-only'), ['tests/broken.test.mjs']);
  assert.deepEqual(unreached('run: node scripts/run-tests.mjs --windows-only'), ['tests/new.test.mjs', 'tests/broken.test.mjs']);
});

test('checkMissingWindowsHide flags subprocess calls without windowsHide: true', () => {
  const bad = `execFileSync('git', ['status'], { encoding: 'utf8' }); spawn('node', ['a.mjs']);`;
  const good = `execFileSync('git', ['status'], { encoding: 'utf8', windowsHide: true }); spawn('node', ['a.mjs'], { windowsHide: true });`;
  assert.equal(checkMissingWindowsHide('scripts/a.mjs', bad).length, 2);
  assert.equal(checkMissingWindowsHide('scripts/a.mjs', good).length, 0);
});

test('baseline growth: flags a rule whose total rose, allows moves between files and new rules', () => {
  const base = { r: { 'a.mjs': 2, 'b.mjs': 1 } };
  assert.match(checkBaselineShrinks({ r: { 'a.mjs': 2, 'b.mjs': 2 } }, base)[0].message, /LINT_BASELINE_GREW.*'r' from 3 to 4/);
  assert.deepEqual(checkBaselineShrinks({ r: { 'renamed.mjs': 2, 'b.mjs': 1 } }, base), []);
  assert.deepEqual(checkBaselineShrinks({ ...base, added: { 'a.mjs': 9 } }, base), []);
});

function makeBaselineRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-base-'));
  const work = path.join(root, 'work');
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER, stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  fs.mkdirSync(path.join(work, 'scripts'), { recursive: true });
  git(work, 'init', '-q', '-b', 'main');
  const commit = (baseline) => {
    fs.writeFileSync(path.join(work, 'scripts', 'lint-baseline.json'), JSON.stringify(baseline));
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '--no-verify', '-m', 'c');
    return git(work, 'rev-parse', 'HEAD');
  };
  const first = commit({ 'no-unreached-tests': { 'tests/a.test.mjs': 1 } });
  const second = commit({ 'no-unreached-tests': { 'tests/a.test.mjs': 1, 'tests/b.test.mjs': 1 } });
  git(root, 'clone', '-q', '--bare', work, 'origin.git');
  git(work, 'remote', 'add', 'origin', path.join(root, 'origin.git'));
  const env = (event) => {
    const eventPath = path.join(root, 'event.json');
    fs.writeFileSync(eventPath, JSON.stringify(event));
    return { GITHUB_ACTIONS: 'true', GITHUB_EVENT_PATH: eventPath };
  };
  return { root, work, first, second, env, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test('base baseline: a push compares against the before commit', () => {
  const repo = makeBaselineRepo();
  try {
    const result = loadBaseBaseline(repo.work, { env: repo.env({ before: repo.first }) });
    assert.equal(result.ref, repo.first);
    assert.deepEqual(result.baseline, { 'no-unreached-tests': { 'tests/a.test.mjs': 1 } });
  } finally {
    repo.cleanup();
  }
});

test('base baseline: a pull request compares against its base sha', () => {
  const repo = makeBaselineRepo();
  try {
    const result = loadBaseBaseline(repo.work, { env: repo.env({ pull_request: { base: { sha: repo.first } } }) });
    assert.equal(result.ref, repo.first);
  } finally {
    repo.cleanup();
  }
});

test('base baseline: a push whose before commit is gone fails instead of comparing HEAD with itself', () => {
  const repo = makeBaselineRepo();
  try {
    const result = loadBaseBaseline(repo.work, { env: repo.env({ before: 'f'.repeat(40) }) });
    assert.equal(result.baseline, undefined);
    assert.match(result.error, /resolves to the commit under test/);
  } finally {
    repo.cleanup();
  }
});
