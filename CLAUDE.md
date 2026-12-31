# kb-sync

Node.js / TypeScript (`tsx`), Bash, and PowerShell repository.
Run `npm test`, `npm run lint:invariants`, and `npm run test:formal` to verify changes.

| Rule | Enforced by (`npm run lint:invariants`) |
|---|---|
| No `shell: true` in child_process calls | `LINT_NO_SHELL_TRUE` |
| State files change only through `updateJsonLocked` / `core/pid-lock.mjs` | `LINT_NO_UNLOCKED_STATE_RMW` |
| Code that reads a file and writes it back holds the file's lock: `updateJsonLocked` for JSON, `acquireLock` + `writeFileAtomic` for text | `LINT_NO_UNLOCKED_READ_MODIFY_WRITE` |
| Atomic file writes go through `writeFileAtomic` in `core/atomic-write.mjs` | `LINT_NO_INLINE_ATOMIC_WRITE` |
| Retired-notebook checks go through `isRetiredNotebook` / `retiredNotebookIds` in `core/notebook-manifest.mjs` | `LINT_NO_INLINE_RETIRED_CHECK` |
| Synchronous sleeps use `sleepSync` from `core/sleep.mjs`, never `Atomics.wait` or a `Date.now()` busy loop | `LINT_NO_INLINE_SYNC_SLEEP` |
| Pid liveness checks use `isPidAlive` from `core/pid-lock.mjs`, never an inline `process.kill(pid, 0)` | `LINT_NO_INLINE_PID_PROBE` |
| Windows CLI spawns go through `spawnResolvedCli` in `core/spawn-cli.mjs` (bash via `resolveBashExecutable`), never an inline `ComSpec` wrapper or bare `'bash'` | `LINT_NO_INLINE_WIN_SPAWN` |
| Wiki category and status lists come from `modules/wiki/frontmatter.mjs`, in code and in prompts | `LINT_NO_INLINE_WIKI_VOCABULARY` |
| Child-process calls that capture output pass `maxBuffer: CLI_MAX_BUFFER` or use `spawnResolvedCli`, both from `core/spawn-cli.mjs` | `LINT_NO_DEFAULT_MAX_BUFFER` |
| Production child-process calls pass `windowsHide: true` or use `spawnResolvedCli` from `core/spawn-cli.mjs` | `LINT_NO_MISSING_WINDOWS_HIDE` |
| Every test file runs in CI. `scripts/run-tests.mjs` finds new ones; an exception needs a reason in `tests/quarantine.json` | `LINT_NO_UNREACHED_TEST` |
| The full eval harness (`eval:kbs`) runs in both `test:all` and `.github/workflows/test-suite.yml` without `--case` | `LINT_NO_UNREACHED_EVAL` |
| Files in `_kb-sync-staging/` are append-only: add a new one, never edit or delete a committed one | `LINT_IMMUTABLE_STAGING` |
| Runtime state stays out of git: write it to `.kb_cache/` or gitignore it | `LINT_NO_STAGED_RUNTIME_STATE` |
| Generated offline wiki stubs stay out of git; the pipeline rebuilds them | `LINT_NO_TRACKED_GENERATED_WIKI_STUB` |
| Each notebook UUID belongs to one category and one knowledge-plane entry | `LINT_DUPLICATE_NOTEBOOK_TARGET` |
| Every export of the pack consolidator is used by another file; wire it in or delete it | `LINT_NO_UNREFERENCED_PACK_EXPORT` |
| Every imported third-party package is declared in `package.json` | `LINT_NO_UNDECLARED_IMPORT` |
| Production code uses public TypeScript APIs instead of private `parseDiagnostics` | `LINT_NO_PRIVATE_TS_API` |
| Counts in `scripts/lint-baseline.json` match the code: lower a count when you fix a case | `LINT_STALE_BASELINE` |
| No rule's total in `scripts/lint-baseline.json` is higher than on the base branch | `LINT_BASELINE_GREW` |
| `no-unreached-tests` in `scripts/lint-baseline.json` may only shrink relative to the base branch: wire new tests into a `package.json` script that both `test:all` and CI run | `LINT_UNREACHED_TEST_BASELINE_GREW` |
| Every lint code has a row in this table, and every row has a rule | `LINT_RULE_TABLE_MISMATCH` |

Rules in `scripts/lint-ratchet.mjs` allow the old cases counted in `scripts/lint-baseline.json`. Fix the new case; never raise a count. When you fix an old one, lower its count.

## Operational & Testing Notes
- **Wiki hot cache:** Before searching the wiki or reading full files, read `wiki/hot.md` first for current state, open gaps, and recent synthesis logs (`npm run wiki:hot` regenerates it).
- **Test runner split:** `tests/*.test.mjs` run with `node --test`; `tests/modules/wiki/contract-schema.test.mjs`, `tests/schema-validation.test.ts`, and `tests/pre-sync-ci-gate.test.mjs` require `vitest run`; `tests/core-scripts-verification.ts` and `tests/synthesize-worker-verification.ts` require `npx tsx`. See `.agents/rules/kb-sync-testing.md` for full fixture invariants.
- **Locking & state helpers:** `updateJsonLocked` and `acquireLock` live in `modules/trm/storage/transaction-manager.mjs`.
- **Windows AppContainer sandbox:** `fs.linkSync` fails with `EPERM` and Git Bash (`tests/notebooklm-multipart.test.mjs`) fails with `0xC0000142` inside the AppContainer sandbox; `npm run build`, `npm run lint:invariants`, and `npm run eval:kbs` are sandbox-safe.
- **Evals:** `npm run eval:kbs` runs deterministic code-invariant evals (CI-gated). `npm run eval:fleet` runs the editable fleet-failure eval suite in `evals/fleet-failures/`.
