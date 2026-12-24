// Windows CLI spawn: batch files via ComSpec, bash shebangs via resolveBashExecutable.
import fs from 'node:fs';
import { resolveBashExecutable } from '../modules/notebooklm/lib/bash-resolver.mjs';

// Node's default is 1 MiB. Source lists and per-file logs from the CLIs pass that.
export const CLI_MAX_BUFFER = 64 * 1024 * 1024;

export function isWindowsBashScript(cmd) {
  if (process.platform !== 'win32' || !cmd) return false;
  if (/\.(exe|com|cmd|bat)$/i.test(cmd)) return false;
  if (/\.sh$/i.test(cmd)) return true;
  try {
    const stat = fs.statSync(cmd);
    if (!stat.isFile()) return false;
    const fd = fs.openSync(cmd, 'r');
    try {
      const buf = Buffer.alloc(64);
      const bytesRead = fs.readSync(fd, buf, 0, 64, 0);
      const firstLine = buf.toString('utf8', 0, bytesRead).split(/\r?\n/, 1)[0];
      return /^#!.*\b(?:ba)?sh\b/i.test(firstLine);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

export function spawnResolvedCli(spawnFn, invocation, options = {}) {
  const isWinBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(invocation.cmd);
  if (isWinBatch) {
    return spawnFn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', invocation.cmd, ...invocation.args], {
      windowsHide: true,
      maxBuffer: CLI_MAX_BUFFER,
      ...options,
    });
  }
  if (isWindowsBashScript(invocation.cmd)) {
    return spawnFn(resolveBashExecutable(), [invocation.cmd, ...invocation.args], {
      windowsHide: true,
      maxBuffer: CLI_MAX_BUFFER,
      ...options,
    });
  }
  return spawnFn(invocation.cmd, invocation.args, { windowsHide: true, maxBuffer: CLI_MAX_BUFFER, ...options });
}
