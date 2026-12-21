import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'social-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Cast Iron Charlie'),
    base = path.join(root, '_integration', 'audio-briefings');
  const queue = path.join(root, 'topic-queue.json');
  const script = 'scripts/notebooklm/publish-immersive-briefing.mjs';
  for (const f of [
    script,
    'scripts/notebooklm/social-creation.mjs',
    'core/sleep.mjs',
  ]) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.copyFileSync(
      fileURLToPath(new URL('../' + f, import.meta.url)),
      path.join(root, f),
    );
  }
  fs.mkdirSync(dir);
  fs.writeFileSync(
    path.join(root, 'core/spawn-cli.mjs'),
    `
import fs from 'node:fs';
export function spawnResolvedCli(_, {args:a}){
fs.appendFileSync('calls',JSON.stringify(a)+'\\n');
if(process.env.FAIL===a[0])return {status:1,stderr:'RESOURCE_EXHAUSTED secret-string'};
if(a[0]==='download')fs.writeFileSync(a[a.indexOf('--output')+1],'bytes');
return {status:0,stdout:JSON.stringify({artifact_id:'test-id',status:'completed',windows:[{percent_remaining:Number(process.env.LEFT||0)}]})}
}`,
  );
  const entry = {
    id: 'old',
    brand: 'cast-iron-charlie',
    asset_type: 'video',
    style: 'explainer, heritage',
    focus_prompt: 'Test',
    notebook_title: 'test',
    notebook_id: 'book',
    status: 'pending',
  };
  const data = JSON.stringify({ entries: [entry, { ...entry, id: 'new' }] });
  fs.writeFileSync(queue, data);
  function run(args = [], env = {}, code = 0) {
    const r = spawnSync(
      process.execPath,
      [script, '--social-brand', entry.brand, '--type', 'video', ...args],
      {
        cwd: root,
        encoding: 'utf8',
        timeout: 10000,
        windowsHide: true,
        env: { ...process.env, NOTEBOOK_SOCIAL_DRIVE_DIR: root, ...env },
      },
    );
    assert.equal(r.status, code, r.stderr);
    return r.stdout + r.stderr;
  }
  return { root, dir, base, queue, data, run };
}
test('dry-run, FIFO, read-only queue, approval hold and empty slot', (t) => {
  const { root, base, dir, run, queue, data } = fixture(t);
  assert.match(
    run(['--dry-run']),
    /nlm video create book --format explainer --style heritage/,
  );
  assert.ok(!fs.existsSync(base) && !fs.existsSync(path.join(root, 'calls')));
  assert.match(run(['--alternate']), /ready/);
  const done = JSON.parse(fs.readFileSync(path.join(dir, 'old.done.json')));
  assert.equal(done.artifact_id, 'test-id');
  assert.equal(
    fs.readFileSync(path.join(dir, done.asset_file), 'utf8'),
    'bytes',
  );
  assert.match(run(['--alternate']), /awaiting-approval/);
  assert.match(run(['--type', 'infographic']), /empty/);
  assert.match(
    fs.readFileSync(path.join(base, 'social-creation.log'), 'utf8'),
    /"outcome":"empty"/,
  );
  assert.equal(fs.readFileSync(queue, 'utf8'), data);
  assert.equal(
    fs.readFileSync(path.join(root, 'calls'), 'utf8').trim().split('\n').length,
    3,
  );
});
test('quota classification, no secrets, pending artifact survives polling failure', (t) => {
  const { root, dir, run } = fixture(t);
  assert.match(run([], { FAIL: 'video' }, 1), /plan-limit/);
  assert.match(
    run([], { FAIL: 'studio', LEFT: '15' }, 1),
    /probable-backend-rate-limit/,
  );
  assert.doesNotMatch(
    fs.readFileSync(path.join(dir, 'old.failed.json'), 'utf8'),
    /secret-string/,
  );
  assert.match(run(), /Resuming prior job test-id/);
  assert.equal(
    fs.readFileSync(path.join(root, 'calls'), 'utf8').match(/"create"/g).length,
    2,
  );
});
test('cross-slot lock prevents creation', (t) => {
  const { root, base, run } = fixture(t);
  fs.mkdirSync(base, { recursive: true });
  const lock = new DatabaseSync(path.join(base, 'creation.lock'));
  try {
    lock.exec('BEGIN IMMEDIATE');
    assert.match(run(), /busy/);
    assert.ok(!fs.existsSync(path.join(root, 'calls')));
  } finally {
    lock.close();
  }
});
test('conflicting file never overwritten or marked ready', (t) => {
  const { dir, run } = fixture(t);
  const file = path.join(
    dir,
    new Date().toISOString().slice(0, 10) + '_video_book_test-id.mp4',
  );
  fs.writeFileSync(file, 'other');
  assert.match(run([], {}, 1), /copy-mismatch/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'other');
  assert.ok(!fs.readdirSync(dir).some((n) => /manifest|done/.test(n)));
});
test('CIC advances only after success, and uses queue orientation after processing', (t) => {
  const { run, dir, queue, data } = fixture(t);
  const entries = JSON.parse(data).entries;
  entries[1].asset_type = 'infographic';
  entries[1].style = 'square, detailed, editorial';
  fs.writeFileSync(queue, JSON.stringify({ entries }));
  assert.match(run(['--alternate'], { FAIL: 'video' }, 1), /plan-limit/);
  assert.match(run(['--alternate', '--dry-run']), /nlm video create/);
  run(['--alternate']);
  const manifest = fs
    .readdirSync(dir)
    .find((n) => n.endsWith('.manifest.json'));
  const body = JSON.parse(fs.readFileSync(path.join(dir, manifest)));
  assert.equal(body.status, 'ready');
  assert.match(body.focus_prompt, /never archival/);
  fs.renameSync(path.join(dir, manifest), path.join(dir, 'archived'));
  assert.match(
    run(['--alternate', '--dry-run']),
    /nlm infographic create book --orientation square --detail detailed --style editorial/,
  );
});
test('done survives reconciliation lag and social mode forbids public links', (t) => {
  const { run, root, dir } = fixture(t);
  assert.match(run(['--share-public'], {}, 1), /queue-failed/);
  assert.ok(!fs.existsSync(path.join(root, 'calls')));
  run();
  fs.renameSync(path.join(dir, 'old.done.json'), path.join(dir, 'moved'));
  assert.match(run(['--dry-run']), /"id":"new"/);
});
test('resumes delivery after failed copy without duplicate creation or download', (t) => {
  const { dir, run, root } = fixture(t);
  const file = path.join(
    dir,
    new Date().toISOString().slice(0, 10) + '_video_book_test-id.mp4',
  );
  fs.writeFileSync(file, 'other');
  run([], {}, 1);
  fs.renameSync(file, file + '.saved');
  assert.match(run(), /ready/);
  const calls = fs.readFileSync(path.join(root, 'calls'), 'utf8');
  assert.equal(calls.match(/"create"/g).length, 1);
  assert.equal(calls.match(/"download"/g).length, 1);
});
