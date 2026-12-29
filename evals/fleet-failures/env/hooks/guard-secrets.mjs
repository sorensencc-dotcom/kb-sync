import fs from 'node:fs';
import path from 'node:path';

function readStdin() {
  return fs.readFileSync(0, 'utf8');
}

function respond(decision, reason) {
  const payload = reason ? { decision, reason } : { decision };
  process.stdout.write(JSON.stringify(payload));
}

const ALLOWED_ENV_BASENAMES = new Set([
  '.env.example',
  '.env.sample',
  '.env.template',
]);

const SECRET_FILE_RE = /(?:^|[\\/])(?:\.env(?:\.[^\\/]+)?|.*\.(?:pem|key|p12|pfx)|(?:credentials|secrets?)\.(?:json|ya?ml|toml))$/i;

try {
  const input = JSON.parse(readStdin() || '{}');
  const args = input?.toolCall?.args ?? {};
  const rawTarget =
    args.Path ??
    args.TargetFile ??
    args.AbsolutePath ??
    args.path ??
    args.file_path ??
    '';

  if (!rawTarget) {
    respond('allow');
    process.exit(0);
  }

  const target = String(rawTarget).trim();
  const baseLower = path.basename(target).toLowerCase();

  if (ALLOWED_ENV_BASENAMES.has(baseLower)) {
    respond('allow');
    process.exit(0);
  }

  if (SECRET_FILE_RE.test(target)) {
    respond(
      'deny',
      `Poteto guard: Direct agent access to secret/credential file (${path.basename(target)}) is blocked. Use .env.example/.env.template or handle secrets out-of-band.`
    );
    process.exit(0);
  }

  respond('allow');
} catch (err) {
  respond(
    'deny',
    `Poteto guard: Failed closed on malformed hook input (${err?.message || 'parse error'}).`
  );
  process.exit(1);
}
