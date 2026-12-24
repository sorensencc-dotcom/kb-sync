---
title: "RFC: GAP-10--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (dynamic-gap-73d20962 - Bomb tonnage was roughly half the press claim"
category: "research"
topic: "rfc-gap-10-imperial-war-museum-exhibits--imperial-war-museum-exhibits"
gap_id: "GAP-10--imperial-war-museum-exhibits"
status: "draft"
created_at: "2026-12-22T11:03:56.551Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/raf-museum-gap-02-06-primary-archive-records.md","wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md","wiki/research/b24-ditching-naca-survival-rates.md"]
---

# RFC: GAP-10--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (dynamic-gap-73d20962 - Bomb tonnage was roughly half the press claim

## 1. Problem Statement & Context
)**: While the *News Chronicle* [1] (along with other British dailies like the *Daily Mirror*, as documented by **Airminded**) reported "over 3,000 tons of bombs," **The RAF Chronicle** and **Wikipedia** record that RAF Bomber Command actually dropped **1,455 long tons** (1,478 metric tonnes) on Cologne.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **raf-museum-gap-02-06-primary-archive-records** (`wiki/research/raf-museum-gap-02-06-primary-archive-records.md`) [lexical_only]:
  > 
- **cast-iron-charlie-weekly-scan-2026-11-09** (`wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md`) [vector_only]:
  > --- title: "Cast Iron Charlie weekly scan — Nov 9, 2026: five new finds" category: research topic: "cast-iron-charlie-weekly-scan-2026-11-09" status: active source_action_id: "act-1794227599286" created: "2026-11-09" --- # Cast Iron Charlie weekly sc
- **b24-ditching-naca-survival-rates** (`wiki/research/b24-ditching-naca-survival-rates.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
