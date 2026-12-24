---
title: "RFC: act-toolforge-turn-level-routing-eval-and-pr430-governance - repo: toolforge"
category: "research"
topic: "rfc-act-toolforge-turn-level-routing-eval-and-pr430-governance-repo-toolforge"
gap_id: "act-toolforge-turn-level-routing-eval-and-pr430-governance"
status: "draft"
created_at: "2026-12-22T13:05:01.991Z"
expansion_method: "raw"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/whichllm-model-selection-evaluator.md","wiki/research/rfc-gap-17-moving-assembly-line-attribution.md","wiki/research/rfc-gap-19-henry-ford-character-dichotomy.md","wiki/research/rfc-gap-14-ford-model-15p-flying-wing.md","wiki/research/rfc-gap-07-the-danish-pipeline-transatlantic-telemetry.md"]
---

# RFC: act-toolforge-turn-level-routing-eval-and-pr430-governance - repo: toolforge

## 1. Problem Statement & Context
repo: toolforge
category: EVALUATE
direction: FEASIBILITY_SPIKE
priority: HIGH
triage_score: 8.5
impact: 4
effort: 2
confidence: 5
created_at: 2026-12-09T23:36:28-05:00
source_notebook: Agent Harnesses (359b346c-6af7-4ba3-baef-b985c9e6e1af) & AI News and Tools (bec5a197-8256-4eba-af78-c4881cc28fdd)
status: pending
Evaluate Turn-Level Model/Reasoning Routing in toolforge and Clear PR #430 Governance CI
Context & Bottleneck
* Governance CI & Fallback Fix: PR #428 (9369df0) and PR #429 (fc3cf06, 8218853) failed Governance CI; PR #430 addresses PR #429's skill-doc check and qwen2.5:7b fallback, while C:\dev\STATUS.md flags unknown SigilStack_* stops accompanied by Postgres timeouts.
* Cost & Latency Optimization Signal: Per 2026-12-09 AI Strategic Text Ledger, Copilot Fusion Max and Astra Next reduce coding-agent inference cost by ~67% via per-turn model and reasoning-effort routing rather than static session-level model selection.
Proposed Action
1. Verify PR #430 passes Governance CI and confirm whether SigilStack_* Postgres timeout stops are caused by missing connection pool bounds or unindexed query paths.
2. Benchmark a lightweight per-turn complexity classifier in toolforge that routes low-complexity tool/verification turns to smaller/lower-effort models (e.g., qwen2.5:7b or low reasoning effort) while reserving frontier models for planning and multi-file edits.
Acceptance Criteria
* PR #430 passes Governance CI and skill-doc validation checks with 0 errors.
* Root cause of SigilStack_* Postgres timeout stops is identified and documented with a concrete reproduction or pool/timeout fix.
* A benchmark or routing prototype in toolforge demonstrates per-turn model/reasoning-effort selection on >= 10 representative turns and reports measured token cost savings (target >= 30% reduction without regression on verification accuracy).

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **whichllm-model-selection-evaluator** (`wiki/research/whichllm-model-selection-evaluator.md`) [vector_only]:
  > --- title: "WhichLLM v2.4.0 Model Selection Evaluator Specification" source_title: "WhichLLM v2.4.0 Model Selection Evaluator Specification" repository: "Toolforge & CIC Evaluator Suite" document_date: "2026-08-24" verification_status: "verified" cat
- **moving-assembly-line-origins** (`wiki/research/rfc-gap-17-moving-assembly-line-attribution.md`) [vector_only]:
  > --- source_title: "RFC GAP-17: Moving Assembly Line Multi-Vocal Attribution Klann vs. Avery vs. Martin vs. Sorensen" repository: "CIC Research Vault — Archival Resolutions" document_date: "2026-09-03" verification_status: "verified" category: "biogra
- **henry-ford-character-dichotomy** (`wiki/research/rfc-gap-19-henry-ford-character-dichotomy.md`) [vector_only]:
  > --- source_title: "RFC GAP-19: Henry Ford Character Dichotomy Cruel Tyrant vs. Kindly Humanitarian" repository: "CIC Research Vault — Archival Resolutions" document_date: "2026-09-03" verification_status: "verified" category: "biography" topic: henry
- **gap-14-ford-model-15p-wing** (`wiki/research/rfc-gap-14-ford-model-15p-flying-wing.md`) [vector_only]:
  > --- title: "Documenting the Aerodynamics & Fate of the Ford Model 15-P Flying Wing GAP-14" source_title: "Pre-War Tailless Aircraft Aerodynamics, Stall Dynamics, and Flight Testing 1935–1936" repository: "Civil Aeronautics Authority CAA Historical Re
- **danish-pipeline-sydhavnen-willow-run** (`wiki/research/rfc-gap-07-the-danish-pipeline-transatlantic-telemetry.md`) [vector_only]:
  > --- source_title: "The Danish Pipeline: Transatlantic Foundry Telemetry & Systemic Flow GAP-07" repository: "Rigsarkivet Copenhagen Series IV, BFRC Accession 38 Boxes 3, 5, 20, 21, 25, USPTO Tooling Portfolios" document_date: "2026-09-03" verificatio

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
