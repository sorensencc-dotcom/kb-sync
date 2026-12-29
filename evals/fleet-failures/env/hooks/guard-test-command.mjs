import fs from 'node:fs';

function readStdin() {
  return fs.readFileSync(0, 'utf8');
}

function respond(decision, reason) {
  const payload = reason ? { decision, reason } : { decision };
  process.stdout.write(JSON.stringify(payload));
}

try {
  const input = JSON.parse(readStdin() || '{}');
  const cmd = String(input?.toolCall?.args?.CommandLine ?? '');
  if (!cmd) {
    respond('allow');
    process.exit(0);
  }

  // Rule 1: Reject lowercase c:\dev or c:/dev in test/path commands
  const hasLowerDrive = /(?:^|[\s"'=])c:[\\/]+dev(?:[\\/\s"']|$)/.test(cmd);
  const isPathSensitive = /\b(vitest|npm\s+test|pytest|jest|trail|tsx|es(?:\.exe)?)\b|\bnode\s+--test\b|-Path\b|--root\b/i.test(cmd);
  if (hasLowerDrive && isPathSensitive) {
    respond(
      'deny',
      'Poteto guard: Use uppercase drive letter `C:\\dev\\...` (never `c:\\dev\\...` or `c:/dev/...`) in test/search paths to prevent Vitest dual-casing failures.'
    );
    process.exit(0);
  }

  // Rule 2: Require timeout wrapper on direct test runner invocations
  const segments = cmd
    .split(/(?:&&|\|\||;|\r?\n)+/)
    .map((s) => s.trim().replace(/^(?:try|finally|catch)\s*\{\s*/i, '').replace(/\s*\}\s*$/, '').trim());
  const bareTestSegment = segments.find((seg) =>
    /^(?:npm\s+(?:run\s+)?(?:test|eval:kbs)\b|npx\s+(?:vitest|tsx\s+--test)\b|vitest\b|pytest\b|jest\b|node\s+--test\b)/i.test(seg)
  );
  const hasTimeout = /\btimeout\s+\d+\b|--test-timeout\b|--timeout\b|\bStart-Job\b|\bWait-Job\b/i.test(cmd);
  if (bareTestSegment && !hasTimeout) {
    respond(
      'deny',
      'Poteto guard: Wrap test runs with a timeout (e.g. `timeout 60 npm test` or `--test-timeout=10000`) so hanging suites fail fast.'
    );
    process.exit(0);
  }

  respond('allow');
} catch {
  // Fail open on unexpected parse errors per workspace hook contract
  respond('allow');
}
