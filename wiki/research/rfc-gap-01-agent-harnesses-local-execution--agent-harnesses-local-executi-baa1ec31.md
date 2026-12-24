---
title: "RFC: GAP-01--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (follow-up - Agent Harness Registry (`359b346c-6af7-4ba3-baef-b985c9e6e1af`))**"
category: "research"
topic: "rfc-gap-01-agent-harnesses-local-execution--agent-harnesses-local-executi-baa1ec31"
gap_id: "GAP-01--agent-harnesses-local-execution"
status: "draft"
created_at: "2026-12-08T03:54:43.516Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi.md","wiki/research/rfc-gap-04-agent-harnesses-local-execution--agent-harnesses-local-executi.md","wiki/research/rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi.md"]
---

# RFC: GAP-01--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (follow-up - Agent Harness Registry (`359b346c-6af7-4ba3-baef-b985c9e6e1af`))**

## 1. Problem Statement & Context
Cited as the canonical registry for local harness evaluations [1, 3, 4]. Auditing its entries for Graft, SAM, and Herdr would verify their registered definitions, ownership, and integration status.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [hybrid]:
  > 
- **rfc-gap-04-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-04-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [lexical_only]:
  > 
- **rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [vector_only]:
  > --- title: "RFC: GAP-05--agent-harnesses-local-execution - **Agent Harnesses & Local Execution Graft, SAM, Herdr dynamic-gap-01459386 - Content Pollution**" category: "research" topic: "rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-loca

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
