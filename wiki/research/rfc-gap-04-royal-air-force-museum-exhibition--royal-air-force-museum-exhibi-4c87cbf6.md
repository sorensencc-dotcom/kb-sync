---
title: "RFC: GAP-04--royal-air-force-museum-exhibition - **Royal Air Force Museum Exhibition (dynamic-gap-5cdf2b86 - Australian aircrew in RAF & RAAF Cocos operations)**"
category: "research"
topic: "rfc-gap-04-royal-air-force-museum-exhibition--royal-air-force-museum-exhibi-4c87cbf6"
gap_id: "GAP-04--royal-air-force-museum-exhibition"
status: "draft"
created_at: "2026-12-22T11:07:39.549Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/raf-museum-gap-02-06-primary-archive-records.md","wiki/research/ford-werke-research-findings-full-log.md","wiki/research/rfc-gap-06.md"]
---

# RFC: GAP-04--royal-air-force-museum-exhibition - **Royal Air Force Museum Exhibition (dynamic-gap-5cdf2b86 - Australian aircrew in RAF & RAAF Cocos operations)**

## 1. Problem Statement & Context
AWM's National Collection also preserves film (`F02132`) of No. 356 Squadron RAF (which included many Australian aircrew and moved to Cocos Island in July 1945), private records (`PR86/075`) on RAF Liberator `KL491` operating out of Cocos, and unit records (`U59424`) for No. 87 Squadron RAAF.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **raf-museum-gap-02-06-primary-archive-records** (`wiki/research/raf-museum-gap-02-06-primary-archive-records.md`) [hybrid]:
  > 
- **ford-werke-research-findings-full-log** (`wiki/research/ford-werke-research-findings-full-log.md`) [lexical_only]:
  > 
- **rfc-gap-06** (`wiki/research/rfc-gap-06.md`) [vector_only]:
  > --- title: rfc-gap-06 category: research status: draft sourceRepository: kb-sync --- # RFC: GAP-06  ## Candidate Evidence: Remote Agent Finding 2026-09-23T07:08:44.590Z <!-- finding_id: ce9ef3095363541af637a8a4efdabd1958bc49d48e15b43ba63e4eb900dc3cfd

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
