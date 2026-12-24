---
resolution_check: "needs_external_source"
checked_at: "2026-12-22T21:33:22.502Z"
title: "RFC: GAP-02--the-sorensen-photographic-archive - **The Sorensen Photographic Archive"
category: "research"
topic: "rfc-gap-02-the-sorensen-photographic-archive--the-sorensen-photographic-arc-53b0c79c"
gap_id: "GAP-02--the-sorensen-photographic-archive"
status: "draft"
created_at: "2026-12-22T11:59:02.693Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/b24-ditching-naca-survival-rates.md","wiki/research/rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-1fa.md","trm-research-gaps.md"]
---

# RFC: GAP-02--the-sorensen-photographic-archive - **The Sorensen Photographic Archive

## 1. Problem Statement & Context
Industrial Giants at Willow Run (dynamic-gap-4d6c4f29 - Empirical design ahead of theory:)**: According to **War on the Rocks**, Davis modeled his "fluid foil" on the teardrop shape of falling water droplets, and Caltech wind-tunnel tests showed a 20% performance gain over conventional airfoils because the shape maintained laminar flow to 20–30% of the chord.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **b24-ditching-naca-survival-rates** (`wiki/research/b24-ditching-naca-survival-rates.md`) [lexical_only]:
  > 
- **rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-1fa** (`wiki/research/rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-1fa.md`) [vector_only]:
  > --- title: "RFC: GAP-01--willow-run-videos - **Willow Run Videos dyn-src-1fa3530d - Origin of the Name**" category: "research" topic: "rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-1fa" gap_id: "GAP-01--willow-run-videos" status: "draft" cr
- **1b4861a3-931f-4632-8fc1-343a8dd37df8** (`trm-research-gaps.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?

## Local Verification Check (2026-12-22)

VERDICT: NEEDS_EXTERNAL_SOURCE

- **Claim is uncorroborated locally.** `trm-research-gaps.md:27` holds the excerpt and names War on the Rocks, but my searches found no copy of that article or other support for the teardrop model, Caltech 20% gain or 20–30% chord laminar flow. Searches skipped gitignored files.
- **The RFC draft adds no evidence.** `wiki/research/rfc-gap-02-the-sorensen-photographic-archive--the-sorensen-photographic-arc.md:17` repeats the claim. Its listed citations are `b24-ditching-naca-survival-rates.md`, another RFC and the gaps file, with empty retrieval snippets.
- **Davis wing mentions don't test it.** `wiki/research/b24-ditching-naca-survival-rates.md:65` covers ditching structure, and `modules/wiki/daily_status.json` (lines 1054, 2203, 2365) has excerpts on high lift, missing lofting coordinates and production tooling.
- **External leads (from background knowledge, not checked):** the War on the Rocks article itself; Walter G. Vincenti, *What Engineers Know and How They Know It* (1990), Davis wing chapter; David R. Davis's airfoil patent; Caltech GALCIT wind-tunnel reports from the late 1930s. Check the 20% figure's metric (drag, lift/drag or other) and whether laminar flow was measured in those tests or inferred later.
