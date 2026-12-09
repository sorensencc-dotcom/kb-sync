---
title: Never retire the Toolforge Ecosystem notebook
author: Chris
date: 2026-12-09
branch: fix/issue-194-nlm-daily-logs-injection-gap
id: l-dfae0c85
scope: repo
status: active
src: agent
touches:
  - state/knowledge-plane-notebooks.json
  - core/notebook-manifest.mjs
---

Toolforge is the skills library. The notebook 39a71593-eb5b-4605-a4a4-f212ae010da2 stays in daily NotebookLM synthesis (Chris, 2026-12-08). It is not pack swept because it sits in excluded_not_swept in state/knowledge-plane-notebooks.json. Do not add sweep_status EXCLUDED_RETIRED to it: core/notebook-manifest.mjs retiredNotebookIds treats that flag as retired everywhere, which dropped it from synthesis because the old entry was named AI-Ideas.
