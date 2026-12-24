---
title: "RFC: GAP-05--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (under-sourced - 1914 and 1917 (WWI Infantry Reorganization))**"
category: "research"
topic: "rfc-gap-05-imperial-war-museum-exhibits--imperial-war-museum-exhibits-bcac1a9c"
gap_id: "GAP-05--imperial-war-museum-exhibits"
status: "draft"
created_at: "2026-12-07T22:30:04.069Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-28.md","wiki/research/rfc-gap-40-cic-post-war-willys-overland--cic-post-war-willys-overland.md","wiki/research/cic-archival-audit-cork-operations-investigation.md"]
---

# RFC: GAP-05--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (under-sourced - 1914 and 1917 (WWI Infantry Reorganization))**

## 1. Problem Statement & Context
A single museum display plaque states that in **1914** a basic infantry unit was a company of about 200 men armed with rifles and bayonets, and that from **1917** each platoon was issued its own Lewis gun [2].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-28** (`wiki/research/rfc-gap-28.md`) [lexical_only]:
  > 
- **rfc-gap-40-cic-post-war-willys-overland--cic-post-war-willys-overland** (`wiki/research/rfc-gap-40-cic-post-war-willys-overland--cic-post-war-willys-overland.md`) [vector_only]:
  > --- title: RFC: GAP-40--cic-post-war-willys-overland - **CIC - Post-War & Willys-Overland open-contradictions - Current Status category: research topic: rfc-gap-40-cic-post-war-willys-overland--cic-post-war-willys-overland gap_id: GAP-40--cic-post-wa
- **cic-archival-audit-cork-operations-investigation** (`wiki/research/cic-archival-audit-cork-operations-investigation.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
