---
title: "RFC: GAP-05--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (dynamic-gap-9bd58625 - Patent registries)**"
category: "research"
topic: "rfc-gap-05-imperial-war-museum-exhibits--imperial-war-museum-exhibits-9a0d3f8e"
gap_id: "GAP-05--imperial-war-museum-exhibits"
status: "draft"
created_at: "2026-12-22T11:03:53.363Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-09-cic-kb--cic-kb-adjacent-topics-patent.md","wiki/research/rfc-gap-07-ironledger-architecture--ironledger-architecture-dynam.md","wiki/research/rfc-gap-08-cic-kb--cic-kb-adjacent-topics-patent.md"]
---

# RFC: GAP-05--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (dynamic-gap-9bd58625 - Patent registries)**

## 1. Problem Statement & Context
**Google Patents / USPTO** records preserve original filings by **William Mills** (`US1223600A`, `US1178092A`) for the Mills hand grenade, **Isaac Newton Lewis** (`US1430661A`) for gas-operated automatic firearms, and modern thrust-vectoring patents (`US6318668B1`) relevant to Harrier-class V/STOL propulsion.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-09-cic-kb--cic-kb-adjacent-topics-patent** (`wiki/research/rfc-gap-09-cic-kb--cic-kb-adjacent-topics-patent.md`) [lexical_only]:
  > 
- **rfc-gap-07-ironledger-architecture--ironledger-architecture-dynam** (`wiki/research/rfc-gap-07-ironledger-architecture--ironledger-architecture-dynam.md`) [vector_only]:
  > --- title: "RFC: GAP-07--ironledger-architecture - **IronLedger Architecture dynamic-gap-97be5062 - Human oversight & security**" category: "research" topic: "rfc-gap-07-ironledger-architecture--ironledger-architecture-dynam" gap_id: "GAP-07--ironled
- **rfc-gap-08-cic-kb--cic-kb-adjacent-topics-patent** (`wiki/research/rfc-gap-08-cic-kb--cic-kb-adjacent-topics-patent.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
