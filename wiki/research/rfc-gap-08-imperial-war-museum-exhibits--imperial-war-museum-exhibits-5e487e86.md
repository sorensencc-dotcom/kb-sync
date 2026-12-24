---
title: "RFC: GAP-08--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (open-contradictions - Museum placards and captions"
category: "research"
topic: "rfc-gap-08-imperial-war-museum-exhibits--imperial-war-museum-exhibits-5e487e86"
gap_id: "GAP-08--imperial-war-museum-exhibits"
status: "draft"
created_at: "2026-12-07T22:30:05.029Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/helene-reno-crew-email-2026-10-27.md","wiki/research/ford-werke-research-findings-full-log.md","wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md"]
---

# RFC: GAP-08--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (open-contradictions - Museum placards and captions

## 1. Problem Statement & Context
)**: Readable exhibit text appears on placards for First World War infantry weapons (rifle grenades, the Lewis gun, and the Lee-Enfield rifle) [3] and Second World War bomber ground crews at Mildenhall, Suffolk [4]. These describe separate eras and subjects without conflicting claims.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **helene-reno-crew-email-2026-10-27** (`wiki/research/helene-reno-crew-email-2026-10-27.md`) [lexical_only]:
  > 
- **ford-werke-research-findings-full-log** (`wiki/research/ford-werke-research-findings-full-log.md`) [vector_only]:
  > --- title: "Ford-Werke Research Findings — Cumulative Log Sections 1–13, Appendices A–I, Independent Assessment" category: research topic: "ford-werke-research-findings-full-log" status: active source_action_id: "act-1793084173511" created: "2026-10-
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
