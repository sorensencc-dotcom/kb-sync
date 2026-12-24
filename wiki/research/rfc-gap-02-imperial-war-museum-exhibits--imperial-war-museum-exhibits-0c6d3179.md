---
title: "RFC: GAP-02--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (follow-up - Tactical & Equipment Statistics"
category: "research"
topic: "rfc-gap-02-imperial-war-museum-exhibits--imperial-war-museum-exhibits-0c6d3179"
gap_id: "GAP-02--imperial-war-museum-exhibits"
status: "draft"
created_at: "2026-12-07T22:29:58.899Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-28.md","wiki/research/rfc-gap-83-cic-post-war-willys-overland--cic-post-war-willys-overland.md","wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md"]
---

# RFC: GAP-02--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (follow-up - Tactical & Equipment Statistics

## 1. Problem Statement & Context
)**: Museum plaques in the First World War showcase state that a 1914 infantry company had **about 250 men**, that by late 1917 each platoon had **two Lewis guns**, and that the Lewis gun could fire **over 500 rounds a minute** using **47-round** drum magazines [2].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-28** (`wiki/research/rfc-gap-28.md`) [lexical_only]:
  > 
- **rfc-gap-83-cic-post-war-willys-overland--cic-post-war-willys-overland** (`wiki/research/rfc-gap-83-cic-post-war-willys-overland--cic-post-war-willys-overland.md`) [vector_only]:
  > --- title: RFC: GAP-83--cic-post-war-willys-overland - **CIC - Post-War & Willys-Overland open-contradictions - The Contradiction category: research topic: rfc-gap-83-cic-post-war-willys-overland--cic-post-war-willys-overland gap_id: GAP-83--cic-post
- **cast-iron-charlie-weekly-scan-2026-11-09** (`wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
