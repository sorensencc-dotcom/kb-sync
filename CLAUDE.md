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
| Every test file is named by a `package.json` script that `test:all` runs | `LINT_NO_UNREACHED_TEST` |

Rules in `scripts/lint-ratchet.mjs` allow the old cases counted in `scripts/lint-baseline.json`. Fix the new case; never raise a count. When you fix an old one, lower its count.
