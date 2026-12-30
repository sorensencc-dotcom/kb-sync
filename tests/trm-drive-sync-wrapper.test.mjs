import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const wrapper = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'schedule-task-wrapper-TRM-Drive-Sync.ps1');

test('TRM Drive Sync runs the toolforge ingress watcher, not the workspace scripts copy', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'trm-drive-sync-'));
  const write = (relative, content) => {
    const file = path.join(workspace, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content, 'utf8');
  };
  const marker = name => `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(path.join(workspace, name))}, process.argv.slice(2).join(' '));\n`;

  try {
    fs.mkdirSync(path.join(workspace, 'kb-sync', 'scripts'), { recursive: true });
    fs.copyFileSync(wrapper, path.join(workspace, 'kb-sync', 'scripts', path.basename(wrapper)));
    write('kb-sync/scripts/trm-ingest-drive.mjs', '');
    write('toolforge/scripts/trm-ingress-watcher.mjs', marker('toolforge-ran'));
    write('scripts/trm-ingress-watcher.mjs', marker('stale-ran'));

    const result = spawnSync('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(workspace, 'kb-sync', 'scripts', path.basename(wrapper))], {
      encoding: 'utf8',
      env: { ...process.env, USERPROFILE: workspace }
    });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(fs.readFileSync(path.join(workspace, 'toolforge-ran'), 'utf8'), '--once --decision-gate');
    assert.equal(fs.existsSync(path.join(workspace, 'stale-ran')), false);
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});
