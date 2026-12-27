# kb-sync Deterministic Eval Harness

Standalone, offline, zero-dependency eval runner for 8 high-risk `kb-sync` invariants (`KBS-E01`–`KBS-E08`). Each case runs real production exports inside isolated `os.tmpdir()` fixtures cleaned up in `finally`.

## Usage

```bash
npm run eval:kbs
node evals/run-evals.mjs --case KBS-E03
node evals/run-evals.mjs --json
```

Exits `0` when all selected evals pass, `1` if any fail. The full eval suite runs automatically in CI and `npm run test:all` (via `postlint:invariants`).

## Cases

`KBS-E01` cross-domain pack pollution · `KBS-E02` fail-loud `nlm` runner · `KBS-E03` query entropy & turn rotation · `KBS-E04` unlocked RMW guard · `KBS-E05` 1 MiB `maxBuffer` truncation · `KBS-E06` raw card / markdown schema drift · `KBS-E07` RFC filename collision · `KBS-E08` orphan test guard.

## Adding an Eval

Append `{ id: 'KBS-E09', name, target, async run() { ... } }` to `EVAL_CASES` in `evals/cases.mjs` calling the real production module directly, then run `npm run eval:kbs`.
