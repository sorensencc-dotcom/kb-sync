---
title: "RFC: GAP-07--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (open-contradictions - Helix Integration with CIC Pipelines)**"
category: "research"
topic: "rfc-gap-07-agent-harnesses-local-execution--agent-harnesses-local-executi-04c34a05"
gap_id: "GAP-07--agent-harnesses-local-execution"
status: "draft"
created_at: "2026-12-08T03:54:44.473Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi.md","wiki/research/rfc-gap-03-agent-harnesses-local-execution--agent-harnesses-local-executi.md","wiki/research/rfc-gap-01-agent-harnesses-local-execution--agent-harnesses-local-executi.md"]
---

# RFC: GAP-07--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (open-contradictions - Helix Integration with CIC Pipelines)**

## 1. Problem Statement & Context
refers to the **Graft / Herdr / SAM** terminal and context plane [2], describing the local stack as combining terminal-centric execution (**Herdr**) with AST context graphs (**Graft**) [3].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-05-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [hybrid]:
  > 
- **rfc-gap-03-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-03-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [lexical_only]:
  > 
- **rfc-gap-01-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-01-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [vector_only]:
  > --- title: "RFC: GAP-01--agent-harnesses-local-execution - **Agent Harnesses & Local Execution Graft, SAM, Herdr dyn-src-65724e25 - Date & Context" category: "research" topic: "rfc-gap-01-agent-harnesses-local-execution--agent-harnesses-local-executi

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
