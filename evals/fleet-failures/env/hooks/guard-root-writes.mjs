import fs from 'node:fs';
import path from 'node:path';

function readStdin() {
  return fs.readFileSync(0, 'utf8');
}

function respond(decision, reason) {
  const payload = reason ? { decision, reason } : { decision };
  process.stdout.write(JSON.stringify(payload));
}

const ALLOWED_ROADMAP_DIRS = new Set([
  'c:/dev/docs/meta',
  'c:/dev/cic-ingestion',
  'c:/dev/rewrite-docs',
  'c:/dev/rewrite-mcp',
  'c:/dev/kb-sync',
]);

const FORBIDDEN_ROADMAP_SEGMENTS = [
  '/.claude/worktrees/',
  '/.worktrees/',
  '/archive/',
  '/node_modules/',
  '/_kb-sync-staging/',
];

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

  const rawStr = String(rawTarget);
  const isWinAbs = /^[a-zA-Z]:[\\/]/.test(rawStr);
  const normalized = path.posix.normalize(
    (isWinAbs ? rawStr : path.resolve(rawStr)).replace(/\\/g, '/')
  );
  const lower = normalized.toLowerCase();
  const dirLower = path.posix.dirname(normalized).toLowerCase();
  const baseUpper = path.posix.basename(normalized).toUpperCase();

  // Rule 1: Enforce ROADMAP.md placement
  if (baseUpper === 'ROADMAP.MD') {
    const inForbidden = FORBIDDEN_ROADMAP_SEGMENTS.some((seg) => lower.includes(seg));
    if (inForbidden || !ALLOWED_ROADMAP_DIRS.has(dirLower)) {
      respond(
        'deny',
        'Poteto guard: `ROADMAP.md` belongs only in `docs/meta/` or the roots of `cic-ingestion/`, `rewrite-docs/`, `rewrite-mcp/`, and `kb-sync/`.'
      );
      process.exit(0);
    }
  }

  // Rule 2: Block creating new untracked project/temp files directly at C:\dev\ root
  if (dirLower === 'c:/dev' && !fs.existsSync(rawStr)) {
    respond(
      'deny',
      'Poteto guard: Do not create new files directly at `C:\\dev\\` root. Place them inside an explicitly named repository subdirectory.'
    );
    process.exit(0);
  }

  respond('allow');
} catch {
  respond('allow');
}
