---
title: "RFC: GAP-06--willow-run-videos - **Willow Run Videos (dynamic-gap-e849f16b - Exact Alloy & Temper Mechanics (`24S-O` vs. `24S-T`))**"
category: "research"
topic: "rfc-gap-06-willow-run-videos--willow-run-videos-dynamic-gap-a9e29b68"
gap_id: "GAP-06--willow-run-videos"
status: "draft"
created_at: "2026-12-22T11:32:03.559Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/b24-ditching-naca-survival-rates.md","wiki/research/.catalog.json","wiki/research/rfc-gap-02-willow-run-videos--willow-run-videos-under-sourc.md"]
---

# RFC: GAP-06--willow-run-videos - **Willow Run Videos (dynamic-gap-e849f16b - Exact Alloy & Temper Mechanics (`24S-O` vs. `24S-T`))**

## 1. Problem Statement & Context
According to **Aircraft Spruce** and **Richard Davis Photography** (documenting original B-24 *Lady Be Good* panels stamped `ALCLAD 24S-T`), `24S` cannot be heavily formed once hardened to `-T`; an **8th Air Force Historical Society** account even notes Willow Run's earliest B-24 had to be scrapped because it contained too much soft `"SO"` (`24S-O`) material rather than heat-treated `"ST"` (`24S-T`).

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **b24-ditching-naca-survival-rates** (`wiki/research/b24-ditching-naca-survival-rates.md`) [lexical_only]:
  > 
- **-catalog** (`wiki/research/.catalog.json`) [vector_only]:
  > {   "generated": "2026-08-22T01:52:02.931Z",   "files":      {       "file": "C:\\dev\\kb-sync\\wiki\\research\\rfc-gap-01--willow-run-videos-under-sourc.md",       "title": "RFC: GAP-01 - **Willow Run Videos under-sourced**",       "description": nu
- **GAP-02** (`wiki/research/rfc-gap-02-willow-run-videos--willow-run-videos-under-sourc.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
