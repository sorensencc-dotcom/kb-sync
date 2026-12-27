import { execFileSync } from 'node:child_process';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';

const PATTERNS = [
  { name: 'connection-string-credential', re: /:\/\/[^\s'"/]+:[^\s'"/@]+@[^\s'"/]+/g },
  { name: 'generic-password-assignment', re: /\b(password|passwd|pwd)\s*[:=]\s*['"][^'"\s]{4,}['"]/gi },
  { name: 'generic-api-key-assignment', re: /\b(api[_-]?key|secret|token)\s*[:=]\s*['"][^'"\s]{8,}['"]/gi },
  { name: 'aws-access-key-id', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'private-key-block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
];

const ALLOWLIST = [
  /* add repo-specific known-safe patterns here, each with a comment explaining why */
];

function stagedFiles() {
  return execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '--ignore-submodules=all', '-z'], { encoding: 'utf8', maxBuffer: CLI_MAX_BUFFER, windowsHide: true })
    .split('\0')
    .filter(Boolean)
    .filter((f) => !/\.(png|jpg|jpeg|gif|ico|lock)$/i.test(f));
}

function stagedContent(file) {
  // A file that cannot be read fails the scan. Skipping it would let its secrets through.
  return execFileSync('git', ['show', `:${file}`], { encoding: 'utf8', maxBuffer: CLI_MAX_BUFFER, windowsHide: true });
}

let hits = [];
for (const file of stagedFiles()) {
  const content = stagedContent(file);
  if (!content) continue;
  for (const { name, re } of PATTERNS) {
    const matches = content.match(re) || [];
    for (const m of matches) {
      if (ALLOWLIST.some((a) => a.test(m))) continue;
      hits.push(`${file}: ${name} -> ${m.slice(0, 60)}`);
    }
  }
}

if (hits.length) {
  console.error('\nsecret-scan: possible credential(s) in staged changes:\n');
  for (const h of hits) console.error('  ' + h);
  console.error('\nIf this is a false positive (fixture data, disposable local/CI-only credential),');
  console.error('rename the string so it does not look like a real secret, or add it to ALLOWLIST');
  console.error('in scripts/secret-scan.mjs with a comment explaining why.\n');
  process.exit(1);
}
