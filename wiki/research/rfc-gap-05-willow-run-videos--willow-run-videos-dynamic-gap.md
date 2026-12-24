---
title: "RFC: GAP-05--willow-run-videos - **Willow Run Videos (dynamic-gap-dd2af0c0 - Origin of the script error"
category: "research"
topic: "rfc-gap-05-willow-run-videos--willow-run-videos-dynamic-gap"
gap_id: "GAP-05--willow-run-videos"
status: "draft"
created_at: "2026-12-23T11:37:35.761Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-06-willow-run-videos--willow-run-videos-dyn-src-39f.md","wiki/research/rfc-gap-04-willow-run-videos--willow-run-videos-open-contra.md","wiki/research/rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-39f.md"]
---

# RFC: GAP-05--willow-run-videos - **Willow Run Videos (dynamic-gap-dd2af0c0 - Origin of the script error

## 1. Problem Statement & Context
)**: The single transcript's erroneous split (6,791 B-17s + 1,894 B-24s = 8,685) [1] closely mirrors—and garbles—Willow Run's actual B-24 breakdown (**6,792** complete planes + **1,893** knock-down kits = **8,685**).

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **GAP-06** (`wiki/research/rfc-gap-06-willow-run-videos--willow-run-videos-dyn-src-39f.md`) [hybrid]:
  > 
- **GAP-04** (`wiki/research/rfc-gap-04-willow-run-videos--willow-run-videos-open-contra.md`) [hybrid]:
  > 
- **rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-39f** (`wiki/research/rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-39f.md`) [hybrid]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
