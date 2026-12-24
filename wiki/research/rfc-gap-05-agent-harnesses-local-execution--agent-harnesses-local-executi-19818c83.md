---
title: "RFC: GAP-05--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (under-sourced - SAM)**"
category: "research"
topic: "rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi-19818c83"
gap_id: "GAP-05--agent-harnesses-local-execution"
status: "draft"
created_at: "2026-12-08T03:54:43.997Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi.md","wiki/research/rfc-gap-03-agent-harnesses-local-execution--agent-harnesses-local-executi.md","wiki/research/rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi.md"]
---

# RFC: GAP-05--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (under-sourced - SAM)**

## 1. Problem Statement & Context
is mentioned **only once** across all selected sources—in *Helix Integration with CIC Pipelines* as part of the phrase *"Graft / Herdr / SAM terminal and context plane"*—with no corroborating description of its architecture, mesh topology, or status [2].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [hybrid]:
  > 
- **rfc-gap-03-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-03-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [lexical_only]:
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
