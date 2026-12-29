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
  'c:\\dev\\docs\\meta',
  'c:\\dev\\cic-ingestion',
  'c:\\dev\\rewrite-docs',
  'c:\\dev\\rewrite-mcp',
  'c:\\dev\\kb-sync',
]);

const FORBIDDEN_ROADMAP_SEGMENTS = [
  '\\.claude\\worktrees\\',
  '\\archive\\',
  '\\node_modules\\',
  '\\_kb-sync-staging\\',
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

  const resolved = path.resolve(String(rawTarget));
  const lower = resolved.toLowerCase();
  const dirLower = path.dirname(resolved).toLowerCase();
  const baseUpper = path.basename(resolved).toUpperCase();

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
  if (dirLower === 'c:\\dev' && !fs.existsSync(resolved)) {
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
