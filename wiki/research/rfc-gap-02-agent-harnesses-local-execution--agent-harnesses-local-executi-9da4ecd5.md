---
title: "RFC: GAP-02--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (follow-up - Open Dev Issues (`cb0498ce-1ea5-4668-9f65-ac368753404e`))**"
category: "research"
topic: "rfc-gap-02-agent-harnesses-local-execution--agent-harnesses-local-executi-9da4ecd5"
gap_id: "GAP-02--agent-harnesses-local-execution"
status: "draft"
created_at: "2026-12-08T03:54:43.451Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi.md","trm-research-gaps.md","wiki/research/rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi.md"]
---

# RFC: GAP-02--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (follow-up - Open Dev Issues (`cb0498ce-1ea5-4668-9f65-ac368753404e`))**

## 1. Problem Statement & Context
Cited as the tracking space for harness evaluation tickets and design issues [1, 3, 4]. Reviewing open and closed issues here would clarify which capabilities are implemented versus speculative or blocked.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [lexical_only]:
  > 
- **1b4861a3-931f-4632-8fc1-343a8dd37df8** (`trm-research-gaps.md`) [vector_only]:
  > --- source_title: "Mined Research Gaps and Topics Registry" repository: "CIC Research Protocols - Accession 101, Box 4" document_date: "2026-09-19" verification_status: "verified" category: wiki notebook_id: 1b4861a3-931f-4632-8fc1-343a8dd37df8 statu
- **rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
