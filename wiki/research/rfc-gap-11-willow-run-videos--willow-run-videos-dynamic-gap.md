---
title: "RFC: GAP-11--willow-run-videos - **Willow Run Videos (dynamic-gap-fa34d565 - Origin of the Outlier Transcript's Error)**"
category: "research"
topic: "rfc-gap-11-willow-run-videos--willow-run-videos-dynamic-gap"
gap_id: "GAP-11--willow-run-videos"
status: "draft"
created_at: "2026-12-23T11:37:36.417Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-06-willow-run-videos--willow-run-videos-dyn-src-39f.md","wiki/research/rfc-gap-04-willow-run-videos--willow-run-videos-open-contra.md","wiki/research/rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-39f.md"]
---

# RFC: GAP-11--willow-run-videos - **Willow Run Videos (dynamic-gap-fa34d565 - Origin of the Outlier Transcript's Error)**

## 1. Problem Statement & Context
The outlier script's figures (**6,791 B-17s + 1,894 B-24s = 8,685**) appear to be a distorted split of Willow Run's actual B-24 breakdown (**6,792 complete B-24s + 1,893 B-24 knock-down kits = 8,685**), mislabeling the complete-aircraft tally as B-17s and shifting one unit between the two numbers.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **GAP-06** (`wiki/research/rfc-gap-06-willow-run-videos--willow-run-videos-dyn-src-39f.md`) [hybrid]:
  > 
- **GAP-04** (`wiki/research/rfc-gap-04-willow-run-videos--willow-run-videos-open-contra.md`) [hybrid]:
  > 
- **rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-39f** (`wiki/research/rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-39f.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
