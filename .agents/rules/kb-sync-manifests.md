# kb-sync Manifest & Audit Invariants

- **Three-way notebook manifest sync**: When adding, removing, or reconciling NotebookLM targets in `kb-sync`, inspect and update all three registries together:
  1. `core/categories.json` (routing, partition, `exclude_from_master_kb`)
  2. `state/knowledge-plane-notebooks.json` (clusters, `total_registered`, `total_active_swept`, `excluded_not_swept`)
  3. `configs/notebooklm.yaml` (loaded by `chat-injection-runner.mjs` for sweep stamping)
  Also re-run `tests/nlm-pack-count-check.test.mjs` and `tests/trm-act-kbsync-20261206-nlm-toolforge-omission-stale-registry.test.mjs`; keep sandbox notebooks (e.g. `kb-testing` / `d721ed70-5b37-497f-a279-10ba362c744e`) out of `total_active_swept` and production sweep-stamp assertions.
- **Check `git log` and task wrappers before acting on external analyses**: When reviewing notebook exports, RFCs, or stale audit summaries, check `git log --grep=... -n 20` and scheduled task wrappers (`scripts/schedule-task-wrapper-*.ps1`) in addition to grepping target source files so already-shipped wiring (e.g. `--decision-gate`, `gemini-decision-2`, `autoheal-engine.mjs` wikilink repair) is reused rather than duplicated or re-proposed.
- **Check existing pack/report reuse**: Before adding new chunking or wikilink helpers, reuse `core/nlm-chunker.mjs` (`MAX_PACK_BYTES`, `MAX_PACK_WORDS`, `segmentOversizedItem`, `countWords`) and `modules/wiki/autoheal-engine.mjs` (`resolveWikiTarget`).
