---
title: "RFC: GAP-04--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (under-sourced - No milestones, versions, or dates exist in the selected sources)**"
category: "research"
topic: "rfc-gap-04-agent-harnesses-local-execution--agent-harnesses-local-executi-c86717cd"
gap_id: "GAP-04--agent-harnesses-local-execution"
status: "draft"
created_at: "2026-12-08T03:54:43.997Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-03-agent-harnesses-local-execution--agent-harnesses-local-executi.md","wiki/research/rfc-gap-28.md","wiki/research/rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi.md"]
---

# RFC: GAP-04--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (under-sourced - No milestones, versions, or dates exist in the selected sources)**

## 1. Problem Statement & Context
for Graft, SAM, or Herdr; their existence and roles are only briefly referenced in chat transcripts from September 16, 2026 [1, 4] and September 18–19, 2026 [2, 5, 6].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-03-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-03-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [lexical_only]:
  > 
- **rfc-gap-28** (`wiki/research/rfc-gap-28.md`) [vector_only]:
  > # RFC: GAP-28  ## Candidate Evidence: Remote Agent Finding 2026-10-20T02:59:04.116Z <!-- finding_id: 60888967b49a9e979b809b44b02677130222c4f4aebe9cbe39d62351755e6f14 --> - **Agent Origin**: `grok` - **Verdict**: `PARTIAL` - **Verification Status**: `
- **rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi** (`wiki/research/rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
