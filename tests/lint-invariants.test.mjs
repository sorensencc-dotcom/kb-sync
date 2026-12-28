import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lintSourceFile,
  lintFiles,
  collectDefaultFiles,
  checkImmutableStagingChanges,
  checkDuplicateNotebookTargets,
  checkTrackedGeneratedWikiStubs,
  checkRepoTrackedGeneratedWikiStubs,
  checkUnreferencedPackExports,
  checkRepoUnreferencedPackExports,
  checkUndeclaredImports,
} from '../scripts/lint-invariants.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('lintSourceFile: catches shell: true in execFile and spawn calls', () => {
  const badSource = `
    import { execFile, spawn } from 'node:child_process';
    execFile('cmd.exe', ['/c'], { shell: true, timeout: 5000 });
    spawn('node', ['index.js'], { shell: true });
  `;
  const violations = lintSourceFile('bad-process.js', badSource);
  assert.equal(violations.length, 2);
  assert.equal(violations[0].rule, 'no-shell-true');
  assert.match(violations[0].message, /Avoid 'shell: true'/);
  assert.match(violations[0].message, /DEP0190/);
  assert.equal(violations[1].rule, 'no-shell-true');
});

test('lintSourceFile: permits shell: false or omitted shell', () => {
  const goodSource = `
    import { spawnSync, execFileSync } from 'node:child_process';
    spawnSync('cmd.exe', ['/c', 'dir'], { shell: false, windowsHide: true });
    execFileSync('git', ['status'], { windowsHide: true });
  `;
  const violations = lintSourceFile('good-process.js', goodSource);
  assert.equal(violations.length, 0);
});

test('lintSourceFile: catches raw writes to protected state files', () => {
  const badStateSource = `
    import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
    fs.writeFileSync('.sync-status.json', JSON.stringify({ status: 'ok' }));
    fs.promises.writeFile('.nlm-quarantine.json', data);
  `;
  const violations = lintSourceFile('modules/bad-state.js', badStateSource);
  assert.equal(violations.length, 2);
  assert.equal(violations[0].rule, 'no-unlocked-state-rmw');
  assert.match(violations[0].message, /Raw write to state file '\.sync-status\.json'/);
  assert.match(violations[0].message, /updateJsonLocked/);
  assert.equal(violations[1].rule, 'no-unlocked-state-rmw');
  assert.match(violations[1].message, /Raw write to state file '\.nlm-quarantine\.json'/);
});

test('lintSourceFile: exempts test files from raw state write rule', () => {
  const testStateSource = `
    import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
    fs.writeFileSync('.sync-status.json', JSON.stringify({ mock: true }));
  `;
  const violations = lintSourceFile('tests/sync-status.test.mjs', testStateSource);
  assert.equal(violations.length, 0);
});

test('lintSourceFile: exempts dedicated lock managers from raw state write rule', () => {
  const lockManagerSource = `
    import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
    fs.writeFileSync('.nlm-sync.lock', String(process.pid));
  `;
  const violations = lintSourceFile('core/pid-lock.mjs', lockManagerSource);
  assert.equal(violations.length, 0);
});

test('checkImmutableStagingChanges: blocks M/D on _kb-sync-staging/ and allows A', () => {
  const diff = [
    'A\t_kb-sync-staging/trm/2026-12-04/note.md',
    'M\t_kb-sync-staging/trm/old/note.md',
    'D\t_kb-sync-staging/trm/old/other.md',
    'M\tscripts/lint-invariants.mjs',
  ].join('\n');
  const violations = checkImmutableStagingChanges(diff);
  assert.equal(violations.length, 2);
  assert.equal(violations[0].rule, 'immutable-staging');
  assert.match(violations[0].message, /Staging is immutable/);
  assert.equal(violations[1].file, '_kb-sync-staging/trm/old/other.md');
});

test('lintSourceFile: catches the fixed-name inline atomic write in core/config.mjs that 66f96a8c worked around instead of fixing', () => {
  const configBefore = `
    export function saveCategoriesData(data) {
      const tmpPath = \`\${CATEGORIES_PATH}.tmp\`;
      try {
        fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tmpPath, CATEGORIES_PATH);
      } catch (err) {
        throw err;
      }
    }
  `;
  const violations = lintSourceFile('core/config.mjs', configBefore);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'no-inline-atomic-write');
  assert.match(violations[0].message, /writeFileAtomic from core\/atomic-write\.mjs/);
});

test('lintSourceFile: allows the atomic-write module, plain moves, and writes split across functions', () => {
  const helper = `export function writeFileAtomic(f, c) { fs.writeFileSync(tmp, c); fs.renameSync(tmp, f); }`;
  assert.deepEqual(lintSourceFile('core/atomic-write.mjs', helper), []);
  const move = `function archive(src, dest) { fs.renameSync(src, dest); }`;
  assert.deepEqual(lintSourceFile('scripts/archive.mjs', move), []);
  const split = `function a(tmp) { fs.writeFileSync(tmp, 'x'); } function b(tmp, d) { fs.renameSync(tmp, d); }`;
  assert.deepEqual(lintSourceFile('scripts/split.mjs', split), []);
});

test('lintSourceFile: no inline-atomic-write exemptions remain; the old replaceJsonFile copy is now flagged', () => {
  const lintSource = fs.readFileSync(new URL('../scripts/lint-invariants.mjs', import.meta.url), 'utf8');
  assert.equal(lintSource.includes('INLINE_ATOMIC_WRITE_EXCEPTIONS'), false);

  const oldReplaceJsonFile = `
    function replaceJsonFile(filePath, data) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const tmpPath = \`\${filePath}.tmp.\${process.pid}.\${Date.now()}\`;
      fs.writeFileSync(tmpPath, \`\${JSON.stringify(data, null, 2)}\\n\`, 'utf8');
      fs.renameSync(tmpPath, filePath);
    }
  `;
  const past = lintSourceFile('modules/trm/storage/transaction-manager.mjs', oldReplaceJsonFile)
    .filter((v) => v.rule === 'no-inline-atomic-write');
  assert.equal(past.length, 1);
  assert.match(past[0].message, /writeFileAtomic from core\/atomic-write\.mjs/);

  const current = lintSourceFile(
    'modules/trm/storage/transaction-manager.mjs',
    fs.readFileSync(new URL('../modules/trm/storage/transaction-manager.mjs', import.meta.url), 'utf8'),
  ).filter((v) => v.rule === 'no-inline-atomic-write');
  assert.equal(current.length, 0);
});

test('lintSourceFile: flags the pre-fix inline sleepSync helper from PR #192', () => {
  const snippet = 'function sleepSync(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }';
  const violations = lintSourceFile('scripts/notebooklm/chat-injection-runner.mjs', snippet);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'no-inline-sync-sleep');
});

test('lintSourceFile: flags a Date.now busy-wait loop', () => {
  const snippet = 'function sleepSpin(ms) { const start = Date.now(); while (Date.now() - start < ms); }';
  const violations = lintSourceFile('modules/trm/storage/transaction-manager.mjs', snippet);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'no-inline-sync-sleep');
});

test('lintSourceFile: allows a Date.now poll loop with a non-empty body', () => {
  const snippet = 'async function pollFamilyUntilActive() { while (Date.now() - start < timeoutMs) { await poll(); } }';
  const violations = lintSourceFile('scripts/nlm-pack-replace-gate.mjs', snippet);
  assert.equal(violations.length, 0);
});

test('lintSourceFile: allows Atomics.wait inside core/sleep.mjs', () => {
  const content = fs.readFileSync(new URL('../core/sleep.mjs', import.meta.url), 'utf8');
  const violations = lintSourceFile('core/sleep.mjs', content);
  assert.equal(violations.length, 0);
});

test('lintSourceFile: does not flag synchronous sleep in test files', () => {
  const snippet = 'function sleepSync(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }';
  const violations = lintSourceFile('tests/copied-sleep.test.mjs', snippet);
  assert.equal(violations.length, 0);
});

test('lintSourceFile: flags an aliased Atomics.wait call', () => {
  const snippet = 'const a = Atomics; a.wait(buf, 0, 0, 10);';
  const violations = lintSourceFile('scripts/alias-sleep.mjs', snippet)
    .filter((v) => v.rule === 'no-inline-sync-sleep');
  assert.ok(violations.length >= 1);
});

test('lintSourceFile: flags a computed Atomics wait call', () => {
  const snippet = "Atomics['wait'](buf, 0, 0, 10);";
  const violations = lintSourceFile('scripts/computed-sleep.mjs', snippet)
    .filter((v) => v.rule === 'no-inline-sync-sleep');
  assert.ok(violations.length >= 1);
});

test('lintSourceFile: flags an empty for loop conditioned on Date.now', () => {
  const snippet = 'for (const end = Date.now() + 50; Date.now() < end;) {}';
  const violations = lintSourceFile('scripts/for-spin.mjs', snippet)
    .filter((v) => v.rule === 'no-inline-sync-sleep');
  assert.ok(violations.length >= 1);
});

test('lintSourceFile: flags an empty do-while conditioned on Date.now', () => {
  const snippet = 'do {} while (Date.now() < end);';
  const violations = lintSourceFile('scripts/do-spin.mjs', snippet)
    .filter((v) => v.rule === 'no-inline-sync-sleep');
  assert.ok(violations.length >= 1);
});

test('lintSourceFile: allows a non-empty for-of and a non-empty do-while', () => {
  const snippets = [
    'for (const x of items) { use(x); }',
    'do { work(); } while (Date.now() < end);',
  ];
  for (const snippet of snippets) {
    const violations = lintSourceFile('scripts/poll-loop.mjs', snippet)
      .filter((v) => v.rule === 'no-inline-sync-sleep');
    assert.equal(violations.length, 0);
  }
});

test('lintSourceFile: flags an inline EXCLUDED_RETIRED check', () => {
  const snippet = `for (const nb of clusterVal.notebooks) { if (!nb || nb.sweep_status === 'EXCLUDED_RETIRED') continue; }`;
  const violations = lintSourceFile('scripts/nlm-pack-count-check.mjs', snippet);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'no-inline-retired-check');
  assert.match(violations[0].message, /\[LINT_NO_INLINE_RETIRED_CHECK\]/);
  assert.match(violations[0].message, /isRetiredNotebook \/ retiredNotebookIds from core\/notebook-manifest\.mjs/);
});

test('lintSourceFile: allows the retired-status literal in core/notebook-manifest.mjs', () => {
  const source = fs.readFileSync(new URL('../core/notebook-manifest.mjs', import.meta.url), 'utf8');
  assert.equal(source.includes('EXCLUDED_RETIRED'), true);
  assert.deepEqual(lintSourceFile('core/notebook-manifest.mjs', source), []);
});

test('lintSourceFile: does not flag the retired-status literal in a test file', () => {
  const violations = lintSourceFile('tests/x.test.mjs', `const status = 'EXCLUDED_RETIRED';`);
  assert.deepEqual(violations, []);
});

test('lintSourceFile: flags the pre-#167 inline isPidAlive helper from stale-lock-sweeper', () => {
  const snippet = 'export function isPidAlive(pid) {\n  if (!pid) return false;\n  const numPid = Number(pid);\n  try {\n    process.kill(numPid, 0);\n    return true;\n  } catch {\n    return false;\n  }\n}';
  const violations = lintSourceFile('scripts/reconciler/stale-lock-sweeper.mjs', snippet)
    .filter((v) => v.rule === 'no-inline-pid-probe');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].file, 'scripts/reconciler/stale-lock-sweeper.mjs');
  assert.match(violations[0].message, /\[LINT_NO_INLINE_PID_PROBE\]/);
  assert.match(violations[0].message, /Use isPidAlive from core\/pid-lock\.mjs/);
});

test('lintSourceFile: flags the pipeline-runner inline pid probe', () => {
  const snippet = 'try { process.kill(held.pid, 0); alive = true; } catch { alive = false; }';
  const violations = lintSourceFile('modules/wiki/pipeline-runner.ts', snippet)
    .filter((v) => v.rule === 'no-inline-pid-probe');
  assert.equal(violations.length, 1);
});

test('lintSourceFile: flags a computed process kill probe', () => {
  const snippet = "process['kill'](pid, 0);";
  const violations = lintSourceFile('scripts/computed-kill.mjs', snippet)
    .filter((v) => v.rule === 'no-inline-pid-probe');
  assert.equal(violations.length, 1);
});

test('lintSourceFile: allows real signals, child.kill, the pid-lock module, and test files', () => {
  const signals = "process.kill(pid, 'SIGTERM'); child.kill();";
  assert.deepEqual(
    lintSourceFile('scripts/signal.mjs', signals).filter((v) => v.rule === 'no-inline-pid-probe'),
    [],
  );
  const pidLock = fs.readFileSync(new URL('../core/pid-lock.mjs', import.meta.url), 'utf8');
  assert.deepEqual(
    lintSourceFile('core/pid-lock.mjs', pidLock).filter((v) => v.rule === 'no-inline-pid-probe'),
    [],
  );
  const copied = 'try { process.kill(pid, 0); } catch { return false; }';
  assert.deepEqual(
    lintSourceFile('tests/copied-pid.test.mjs', copied).filter((v) => v.rule === 'no-inline-pid-probe'),
    [],
  );
});

test('lintSourceFile: no inline pid probes remain under scripts, modules, and core', () => {
  const files = collectDefaultFiles().filter((file) => {
    return /(?:^|[\\/])(?:scripts|modules|core)[\\/]/.test(file) &&
      /\.(?:mjs|ts|js)$/.test(file) &&
      !/(?:^|[\\/])tests[\\/]/.test(file) &&
      !/\.test\.[a-z]+$/i.test(file);
  });
  const violations = lintFiles(files).filter((v) => v.rule === 'no-inline-pid-probe');
  assert.deepEqual(violations, []);
});

test('lintSourceFile: flags the pre-#214 inline Windows batch wrapper', () => {
  const snippet = "const isWinBatch = process.platform === 'win32' && /\\.(cmd|bat)$/i.test(invocation.cmd);\nconst cmd = isWinBatch ? (process.env.ComSpec || 'cmd.exe') : invocation.cmd;";
  const violations = lintSourceFile('scripts/notebooklm/replace-pack-family-cli.mjs', snippet)
    .filter((v) => v.rule === 'no-inline-win-spawn');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'no-inline-win-spawn');
  assert.equal(typeof violations[0].line, 'number');
  assert.equal(typeof violations[0].col, 'number');
  assert.match(violations[0].message, /\[LINT_NO_INLINE_WIN_SPAWN\] scripts\/notebooklm\/replace-pack-family-cli\.mjs:\d+:\d+: Use spawnResolvedCli from core\/spawn-cli\.mjs \(and resolveBashExecutable for bash\); inline Windows spawn wrappers missed the #214 shebang fix\./);
});

test('lintSourceFile: flags the bare bash spawn from modules/wiki/pipeline-runner.ts', () => {
  const snippet = "const r = spawnSync('bash', ['modules/obsidian/ingest-wiki.sh', '--provider', provider], { cwd: repoRoot });";
  const violations = lintSourceFile('modules/wiki/pipeline-runner.ts', snippet)
    .filter((v) => v.rule === 'no-inline-win-spawn');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].file, 'modules/wiki/pipeline-runner.ts');
  assert.equal(violations[0].rule, 'no-inline-win-spawn');
});

test('lintSourceFile: flags ComSpec element access and execFileAsync bash', () => {
  const element = lintSourceFile('scripts/comspec-element.mjs', "const cmd = process.env['ComSpec'] || 'cmd.exe';")
    .filter((v) => v.rule === 'no-inline-win-spawn');
  assert.equal(element.length, 1);
  const upper = lintSourceFile('scripts/comspec-upper.mjs', "const cmd = process.env['COMSPEC'] || 'cmd.exe';")
    .filter((v) => v.rule === 'no-inline-win-spawn');
  assert.equal(upper.length, 1);
  const bash = lintSourceFile('scripts/exec-bash.mjs', "await execFileAsync('bash', ['script.sh']);")
    .filter((v) => v.rule === 'no-inline-win-spawn');
  assert.equal(bash.length, 1);
  assert.equal(bash[0].rule, 'no-inline-win-spawn');
});

test('lintSourceFile: allows core/spawn-cli.mjs, bash-resolver, and resolveBashExecutable()', () => {
  const spawnCli = fs.readFileSync(new URL('../core/spawn-cli.mjs', import.meta.url), 'utf8');
  assert.equal(lintSourceFile('core/spawn-cli.mjs', spawnCli).filter((v) => v.rule === 'no-inline-win-spawn').length, 0);
  const resolver = fs.readFileSync(new URL('../modules/notebooklm/lib/bash-resolver.mjs', import.meta.url), 'utf8');
  assert.equal(lintSourceFile('modules/notebooklm/lib/bash-resolver.mjs', resolver).filter((v) => v.rule === 'no-inline-win-spawn').length, 0);
  const ok = "const r = spawnSync(resolveBashExecutable(), ['modules/obsidian/ingest-wiki.sh', '--provider', provider], { cwd: repoRoot });";
  const violations = lintSourceFile('modules/wiki/pipeline-runner.ts', ok)
    .filter((v) => v.rule === 'no-inline-win-spawn');
  assert.equal(violations.length, 0);
});

test('lintSourceFile: does not flag inline Windows spawn wrappers in test files', () => {
  const snippet = "const cmd = process.env.ComSpec || 'cmd.exe';\nconst r = spawnSync('bash', ['x.sh']);";
  const violations = lintSourceFile('tests/copied-spawn.test.mjs', snippet)
    .filter((v) => v.rule === 'no-inline-win-spawn');
  assert.equal(violations.length, 0);
});

test('lintFiles: no no-inline-win-spawn violations remain under scripts, modules, and core', () => {
  const files = collectDefaultFiles().filter((file) => {
    const rel = file.replaceAll('\\', '/');
    if (!/\/(?:scripts|modules|core)\//.test(rel)) return false;
    if (!/\.(?:mjs|ts|js)$/.test(rel)) return false;
    if (/(?:^|\/)tests\/|\.test\.[a-z]+$/i.test(rel)) return false;
    return true;
  });
  const violations = lintFiles(files).filter((v) => v.rule === 'no-inline-win-spawn');
  assert.deepEqual(violations, []);
});

test('checkUndeclaredImports: flags undeclared packages and allows builtins, relative imports, and declared packages', () => {
  const declared = new Set(['js-yaml', '@google/genai']);
  const code = `
    import fs from 'node:fs';
    import path from 'path';
    import yaml from 'js-yaml';
    import { GoogleGenAI } from '@google/genai/web';
    import { foo } from './local.mjs';
    import Ajv from 'ajv';
    const sqlite = require('better-sqlite3');
  `;
  const violations = checkUndeclaredImports('scripts/sample.mjs', code, declared);
  assert.equal(violations.length, 2);
  assert.match(violations[0].message, /ajv/);
  assert.match(violations[1].message, /better-sqlite3/);
});

test('checkDuplicateNotebookTargets: flags duplicate target UUIDs in categories and manifest', () => {
  const dupCategories = {
    categories: {
      alpha: { target: '11111111-1111-1111-1111-111111111111' },
      beta: { target: '11111111-1111-1111-1111-111111111111' },
      gamma: { target: '22222222-2222-2222-2222-222222222222' },
    },
  };
  const dupManifest = {
    clusters: {
      c1: { notebooks: [{ key: 'n1', uuid: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' }] },
      c2: { notebooks: [{ key: 'n2', uuid: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' }] },
    },
  };
  const violations = checkDuplicateNotebookTargets(dupCategories, dupManifest);
  assert.equal(violations.length, 2);
  assert.equal(violations[0].rule, 'no-duplicate-notebook-targets');
  assert.match(violations[0].message, /alpha, beta/);
  assert.equal(violations[1].rule, 'no-duplicate-notebook-targets');
  assert.match(violations[1].message, /c1:n1, c2:n2/);
});

test('checkDuplicateNotebookTargets: passes on live core/categories.json and state/knowledge-plane-notebooks.json', () => {
  const categories = JSON.parse(fs.readFileSync(new URL('../core/categories.json', import.meta.url), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(new URL('../state/knowledge-plane-notebooks.json', import.meta.url), 'utf8'));
  assert.deepEqual(checkDuplicateNotebookTargets(categories, manifest), []);
});

test('checkTrackedGeneratedWikiStubs: flags dot-pages under both wiki roots and offline-template stubs under wiki/', () => {
  const stubBody = [
    '---',
    'title: "ArtifactGenerator"',
    'draft: true',
    '---',
    '# ArtifactGenerator',
    'Offline draft template for ArtifactGenerator staged from configs/artifact-generator.yaml.',
    'Draft specification for ArtifactGenerator. Synthesized via OfflineTemplateProvider.',
  ].join('\n');
  const legitDoc = [
    '# ModulesObsidianProvidersOfflineTemplateProvider',
    'Documents how OfflineTemplateProvider synthesizes offline wiki drafts.',
  ].join('\n');

  const trackedPaths = [
    'wiki/kb-sync/wiki/.Catalog.md',
    'obsidian/vault/wiki/kb-sync/wiki/.SyncStatus.md',
    'wiki/kb-sync/wiki/ArtifactGenerator.md',
    'wiki/kb-sync/wiki/ModulesObsidianProvidersOfflineTemplateProvider.md',
    'wiki/entities/kb-sync--modules-obsidian-providers-offlineTemplateProvider.ts--39c465cb.md',
    'wiki/index-research.md',
    'obsidian/vault/wiki/kb-sync/wiki/ArtifactGenerator.md',
  ];
  const contents = new Map([
    ['wiki/kb-sync/wiki/ArtifactGenerator.md', stubBody],
    ['wiki/kb-sync/wiki/ModulesObsidianProvidersOfflineTemplateProvider.md', legitDoc],
    ['wiki/entities/kb-sync--modules-obsidian-providers-offlineTemplateProvider.ts--39c465cb.md', legitDoc],
    ['wiki/index-research.md', legitDoc],
    ['obsidian/vault/wiki/kb-sync/wiki/ArtifactGenerator.md', stubBody],
  ]);

  const violations = checkTrackedGeneratedWikiStubs(trackedPaths, (p) => contents.get(p) ?? '');
  assert.equal(violations.length, 3);
  assert.deepEqual(
    violations.map((v) => v.file),
    [
      'wiki/kb-sync/wiki/.Catalog.md',
      'obsidian/vault/wiki/kb-sync/wiki/.SyncStatus.md',
      'wiki/kb-sync/wiki/ArtifactGenerator.md',
    ],
  );
  assert.ok(violations.every((v) => v.rule === 'no-tracked-generated-wiki-stubs'));
  assert.ok(violations.every((v) => v.message.startsWith('[LINT_NO_TRACKED_GENERATED_WIKI_STUB]')));
  assert.ok(violations.every((v) => v.message.includes('Generated offline-template stubs must not be committed; delete the file and let the pipeline regenerate it locally (gitignored)')));
});

test('checkRepoTrackedGeneratedWikiStubs: passes on live repo with zero violations', () => {
  assert.deepEqual(checkRepoTrackedGeneratedWikiStubs(REPO_ROOT), []);
});

test('checkUnreferencedPackExports: flags dead consolidate-pack exports and names the fix', () => {
  const violations = checkUnreferencedPackExports(
    ['validateResearchFrontmatter', 'HISTORICAL_WORKSTREAM_CATEGORIES', 'consolidatePacks'],
    ['import { consolidatePacks } from "../scripts/consolidate-pack.mjs";']
  );
  assert.equal(violations.length, 2);
  assert.equal(violations[0].rule, 'no-unreferenced-pack-exports');
  assert.match(violations[0].message, /\[LINT_NO_UNREFERENCED_PACK_EXPORT\]/);
  assert.match(violations[0].message, /validateResearchFrontmatter/);
  assert.match(violations[0].message, /Wire it into consolidatePacks or delete it; unwired gates drift \(see dead validateResearchFrontmatter from #235\)/);
  assert.equal(violations[1].rule, 'no-unreferenced-pack-exports');
  assert.match(violations[1].message, /HISTORICAL_WORKSTREAM_CATEGORIES/);
});

test('checkUnreferencedPackExports: passes when all exports are referenced in other files', () => {
  const violations = checkUnreferencedPackExports(
    ['passesMasterKbPromotionGates', 'isSoftwareEntityLeak'],
    new Map([
      ['tests/foo.test.mjs', 'passesMasterKbPromotionGates();'],
      ['scripts/bar.mjs', 'if (isSoftwareEntityLeak(p, c)) return;'],
    ])
  );
  assert.deepEqual(violations, []);
});

test('checkRepoUnreferencedPackExports: passes with zero violations on the live repo', () => {
  assert.deepEqual(checkRepoUnreferencedPackExports(), []);
});

test('checkRepoUnreferencedPackExports: excludes scripts/lint-invariants.mjs and tests/lint-invariants.test.mjs from reference scan', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-lint-pack-exports-'));
  try {
    fs.mkdirSync(path.join(tmpRoot, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'tests'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, 'scripts', 'consolidate-pack.mjs'),
      'export const DEAD_SENTINEL_EXPORT = 42;\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'scripts', 'lint-invariants.mjs'),
      '// mentions DEAD_SENTINEL_EXPORT in rule message\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpRoot, 'tests', 'lint-invariants.test.mjs'),
      '// fixture mentioning DEAD_SENTINEL_EXPORT\n',
      'utf8'
    );
    const violations = checkRepoUnreferencedPackExports(tmpRoot);
    assert.equal(violations.length, 1);
    assert.equal(violations[0].rule, 'no-unreferenced-pack-exports');
    assert.match(violations[0].message, /DEAD_SENTINEL_EXPORT/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('wiki vocabulary: flags copied category and status lists, in code and in prompts', () => {
  const rules = (source, file = 'modules/obsidian/sample.ts') =>
    lintSourceFile(file, source).filter((v) => v.rule === 'no-inline-wiki-vocabulary');
  assert.equal(rules('const VALID = ["active", "beta", "archived"];').length, 1);
  assert.equal(rules('const VALID = new Set(["wiki", "daemons", "adapters"]);').length, 1);
  assert.equal(rules('const prompt = `{ "x": ${y}, "status": "active" | "beta" | "archived" }`;').length, 1);
  assert.match(rules('const VALID = ["active", "beta", "archived"];')[0].message, /modules\/wiki\/frontmatter\.mjs/);

  assert.equal(rules('const VALID = ["active", "beta", "archived"];', 'modules/wiki/frontmatter.mjs').length, 0);
  assert.equal(rules('const other = ["active", "beta", "paused"]; const two = ["draft", "active"];').length, 0);
});

test('lintSourceFile: flags private TypeScript parseDiagnostics property', () => {
  const bad = 'const diags = sourceFile.parseDiagnostics;';
  const violations = lintSourceFile('modules/compactor/skeletonizer.mjs', bad)
    .filter((v) => v.rule === 'no-private-ts-api');
  assert.equal(violations.length, 1);
  assert.match(violations[0].message, /LINT_NO_PRIVATE_TS_API/);
});
