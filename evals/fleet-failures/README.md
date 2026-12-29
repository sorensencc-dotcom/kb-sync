# Fleet-Failure Agent Tooling Eval (`eval:fleet`)

Editable, reproducible evaluation harness mined from recurring agent failures across the `C:\dev` fleet and `kb-sync` (`claude-mem` history, PreToolUse hook logs, `efficient-ci-fix.md`, and `kb-sync` CI/Windows incidents).

## Structure

- `env/` — Editable sandbox of the full agent surface:
  - `env/system-prompt.md` — Fleet system prompt / working hygiene rules
  - `env/CLAUDE.md` — Repo `CLAUDE.md`
  - `env/AGENTS.md` — Fleet `AGENTS.md`
  - `env/rules/kb-sync-testing.md` — Scoped testing rules
  - `env/skills/html-visual-verify/` — Skill prompt (`SKILL.md`) & `render-quality.ts`
  - `env/hooks/` — PreToolUse & SessionStart hooks (`guard-test-command.mjs`, `guard-root-writes.mjs`, `guard-secrets.mjs`, `intercept-grep.js`, `skill-location-gate.js`, `session-length-lib.js`, `session-start-settings.json`)
- `cases.mjs` — 13 deterministic failure-reproduction cases (`FF-01`..`FF-13`)
- `run.mjs` — Eval runner with score summary and `--json` / `--case` / `--target` flags
- `export-prompts.mjs` — Exports paired `baseline` vs `hardened` LLM prompt jobs to `receipts/llm-jobs.jsonl` (gitignored)
- `score-prompts.mjs` — Scores `receipts/llm-results.jsonl` against `mustInclude` / `mustAvoid` criteria

## Usage

```bash
# Run against the live repo + fleet files (default)
npm run eval:fleet

# Run against the isolated editable env/ sandbox (also runs in postlint:invariants)
npm run eval:fleet:env

# Filter to one case or emit JSON
node evals/fleet-failures/run.mjs --case FF-11
node evals/fleet-failures/run.mjs --json

# Export & validate paired LLM prompt jobs
node evals/fleet-failures/export-prompts.mjs
node evals/fleet-failures/score-prompts.mjs --check-jobs
```
