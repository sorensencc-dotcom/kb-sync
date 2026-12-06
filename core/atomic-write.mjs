import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function atomicRenameSync(tmpPath, destPath) {
  const maxRetries = 5;
  const backoffMs = 100;
  for (let i = 0; i < maxRetries; i++) {
    try {
      fs.renameSync(tmpPath, destPath);
      return;
    } catch (err) {
      if (i === maxRetries - 1) {
        throw new Error(`Atomic rename failed from ${tmpPath} to ${destPath}: ${err.message}`);
      }
      const start = Date.now();
      while (Date.now() - start < backoffMs) {}
    }
  }
}

export function writeFileAtomic(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${crypto.randomUUID()}`;
  try {
    fs.writeFileSync(tmpPath, contents, 'utf8');
    atomicRenameSync(tmpPath, filePath);
  } catch (err) {
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}
