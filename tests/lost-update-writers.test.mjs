import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reconcileResolvedGaps } from '../modules/trm/gap-triage-engine.mjs';
import { acquireLock, createTransaction } from '../modules/trm/storage/transaction-manager.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const moduleUrl = (rel) => JSON.stringify(pathToFileURL(path.join(REPO_ROOT, rel)).href);

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lost-update-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('reconcileResolvedGaps keeps a gap another writer adds while it scans the vault', async (t) => {
  const dir = tempDir(t);
  const gapsPath = path.join(dir, 'gaps.md');
  const factsDir = path.join(dir, 'topics', 'one');
  fs.mkdirSync(factsDir, { recursive: true });
  fs.writeFileSync(path.join(factsDir, 'extracted-facts.json'), JSON.stringify([{ text: 'Bomber production schedule settled' }]));
  fs.writeFileSync(gapsPath, '# Gaps\n\n- [/] [GAP-01] Bomber production schedule\n');

  const result = await reconcileResolvedGaps(gapsPath, {
    // Read once the registry has been scanned for in-progress gaps and before it is written back.
    get vaultRoot() {
      const lock = acquireLock(`${gapsPath}.lock`);
      fs.appendFileSync(gapsPath, '- [ ] [GAP-02] Added by another process\n');
      lock.release();
      return dir;
    },
  });

  const saved = fs.readFileSync(gapsPath, 'utf8');
  assert.equal(result.resolvedCount, 1);
  assert.match(saved, /- \[x\] \[GAP-01\]/);
  assert.match(saved, /GAP-02/);
});

// The holder changes the file while it holds the lock. A writer that ignores the
// lock reads the file before that change and writes it back without it.
function runAgainstLockHolder(dir, target, changeSource, writerSource) {
  const script = path.join(dir, 'race.mjs');
  fs.writeFileSync(script, `
    import fs from 'node:fs';
    import { spawn } from 'node:child_process';
    import { acquireLock } from ${moduleUrl('modules/trm/storage/transaction-manager.mjs')};
    const target = ${JSON.stringify(target)};
    const lock = acquireLock(target + '.lock');
    const child = spawn(process.execPath, ['--input-type=module', '-e', ${JSON.stringify(writerSource)}], { stdio: ['ignore', 'pipe', 'inherit'] });
    const exited = new Promise((resolve) => child.once('exit', resolve));
    await new Promise((resolve) => child.stdout.once('data', resolve));
    await new Promise((resolve) => setTimeout(resolve, 700));
    ${changeSource}
    lock.release();
    process.exit((await exited) ?? 1);
  `);
  const run = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 30000, maxBuffer: 64 * 1024 * 1024 });
  assert.equal(run.status, 0, run.stderr);
}

test('updateRegistryRow waits for the registry lock', (t) => {
  const dir = tempDir(t);
  const target = path.join(dir, 'gaps.md');
  fs.writeFileSync(target, '| GAP-01 | open |\n');
  runAgainstLockHolder(dir, target,
    `fs.writeFileSync(target, '| GAP-01 | open |\\n| GAP-02 | open |\\n');`,
    `import { updateRegistryRow } from ${moduleUrl('scripts/trm-ingest-drive.mjs')};
     process.stdout.write('ready');
     updateRegistryRow(${JSON.stringify(target)}, 'GAP-01');`);
  const saved = fs.readFileSync(target, 'utf8');
  assert.match(saved, /GAP-01 \| open \| <!-- needs_review: true -->/);
  assert.match(saved, /GAP-02 \| open \|/);
});

test('commitTransaction reads the table under the lock it writes with', (t) => {
  const dir = tempDir(t);
  const target = path.join(dir, 'settled_facts.json');
  fs.writeFileSync(target, '{}');
  runAgainstLockHolder(dir, target,
    `fs.writeFileSync(target, JSON.stringify({ other: { id: 'other' } }));`,
    `import { createTransaction } from ${moduleUrl('modules/trm/storage/transaction-manager.mjs')};
     const tx = createTransaction('r1', 'nb', 1, { baseDir: ${JSON.stringify(dir)} });
     tx.stageMutation('settled_facts', { id: 'mine' });
     process.stdout.write('ready');
     if (!tx.commitTransaction(1)) process.exit(1);`);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(target, 'utf8'))).sort(), ['mine', 'other']);
});

test('commitTransaction refuses to replace a table it cannot parse', (t) => {
  const dir = tempDir(t);
  const target = path.join(dir, 'settled_facts.json');
  fs.writeFileSync(target, '{"kept": ');
  const tx = createTransaction('r2', 'nb', 1, { baseDir: dir });
  tx.stageMutation('settled_facts', { id: 'mine' });
  assert.throws(() => tx.commitTransaction(1), SyntaxError);
  assert.equal(fs.readFileSync(target, 'utf8'), '{"kept": ');
});

test('appendDriftTodo waits for the TODOS.md lock', (t) => {
  const dir = tempDir(t);
  const target = path.join(dir, 'TODOS.md');
  fs.writeFileSync(target, '# TODOS\n\n## Open\n\n');
  runAgainstLockHolder(dir, target,
    `fs.writeFileSync(target, '# TODOS\\n\\n## Open\\n\\n- [ ] [P1] Existing task\\n');`,
    `import { appendDriftTodo } from ${moduleUrl('modules/wiki/sibling-checker.mjs')};
     process.stdout.write('ready');
     appendDriftTodo(${JSON.stringify(dir)}, '- [ ] [P2] Drift task', 'Drift task');`);
  const saved = fs.readFileSync(target, 'utf8');
  assert.match(saved, /Existing task/);
  assert.match(saved, /Drift task/);
});

test('promoteCandidateEvidence waits for the RFC lock', (t) => {
  const dir = tempDir(t);
  const target = path.join(dir, 'rfc-gap-01.md');
  fs.writeFileSync(target, [
    '<!-- finding_id: aaa111 -->',
    '**Verification Status**: `inferred`',
    '',
    '<!-- finding_id: bbb222 -->',
    '**Verification Status**: `inferred`',
  ].join('\n'));
  runAgainstLockHolder(dir, target,
    `const cur = fs.readFileSync(target, 'utf8');
     fs.writeFileSync(target, cur.replace('<!-- finding_id: bbb222 -->\\n**Verification Status**: \`inferred\`', '<!-- finding_id: bbb222 -->\\n**Verification Status**: \`verified\`'));`,
    `import { promoteCandidateEvidence } from ${moduleUrl('scripts/trm-review-queue.mjs')};
     process.stdout.write('ready');
     promoteCandidateEvidence({ rfcDir: ${JSON.stringify(dir)}, gapId: 'gap-01', findingId: 'aaa111' });`);
  const saved = fs.readFileSync(target, 'utf8');
  assert.match(saved, /finding_id: aaa111[\s\S]*`verified`/);
  assert.match(saved, /finding_id: bbb222[\s\S]*`verified`/);
});

test('sanitizeFile waits for the file lock before reading and writing', (t) => {
  const dir = tempDir(t);
  const target = path.join(dir, 'note.md');
  fs.writeFileSync(target, 'clean initial text\n');
  runAgainstLockHolder(dir, target,
    `fs.writeFileSync(target, 'token = "' + 'ghp' + '_' + '9'.repeat(36) + '"\\n');`,
    `import { sanitizeFile } from ${moduleUrl('modules/compactor/secret-pii-sanitizer.mjs')};
     process.stdout.write('ready');
     sanitizeFile(${JSON.stringify(target)});`);
  const saved = fs.readFileSync(target, 'utf8');
  assert.match(saved, /\[REDACTED_SECRET:/);
  assert.notEqual(saved, 'clean initial text\n');
});

test('writeJsonAtomic waits for the manifest lock', (t) => {
  const dir = tempDir(t);
  const target = path.join(dir, 'manifest.json');
  fs.writeFileSync(target, '{"version":1,"files":{}}\n');
  runAgainstLockHolder(dir, target,
    `fs.writeFileSync(target, '{"version":1,"files":{"fromHolder":{"sha256":"abc"}}}\\n');`,
    `import { writeJsonAtomic } from ${moduleUrl('modules/wiki/generated-ownership.mjs')};
     process.stdout.write('ready');
     writeJsonAtomic(${JSON.stringify(target)}, { version: 1, files: { fromWriter: { sha256: 'def' } } });`);
  const saved = JSON.parse(fs.readFileSync(target, 'utf8'));
  assert.deepEqual(saved, { version: 1, files: { fromWriter: { sha256: 'def' } } });
});
