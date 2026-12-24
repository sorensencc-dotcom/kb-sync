---
title: "RFC: GAP-03--sigil-protocol-federation - **Sigil Protocol & Federation (dynamic-gap-7c89fdd1 - Infinite Acknowledgment Loops"
category: "research"
topic: "rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-dyn-4cca046c"
gap_id: "GAP-03--sigil-protocol-federation"
status: "draft"
created_at: "2026-11-30T11:31:27.751Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/entities/sigilRelayClient.test.ts.md","product:trm/entities/sigilRelayClient.ts.md","product:trm/RESEARCH_WORKER_DEPLOYMENT.md"]
---

# RFC: GAP-03--sigil-protocol-federation - **Sigil Protocol & Federation (dynamic-gap-7c89fdd1 - Infinite Acknowledgment Loops

## 1. Problem Statement & Context
)**: In open Discord channels running Hermes-based bots, un-gated autonomous agents entered recursive loops where each agent continuously acknowledged the other's prior output ("looped on acks") [1].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **sigilrelayclient-test-ts** (`product:trm/entities/sigilRelayClient.test.ts.md`) [matched: sigil, protocol, client]:
  > # sigilRelayClient.test.ts ## Overview Synthesized entity documentation for `tests/protocol/sigilRelayClient.test.ts` in **trm**. - **File Path:** `tests/protocol/sigilRelayClient.test.ts` - **Lines of Code:** 90 - **Last Modified:** `2026-08-22T10:41:31-04:00` - **SHA-256:** `...
- **sigilrelayclient-ts** (`product:trm/entities/sigilRelayClient.ts.md`) [matched: sigil, protocol, client]:
  > # sigilRelayClient.ts ## Overview Synthesized entity documentation for `src/protocol/sigilRelayClient.ts` in **trm**. - **File Path:** `src/protocol/sigilRelayClient.ts` - **Lines of Code:** 50 - **Last Modified:** `2026-08-22T10:41:31-04:00` - **SHA-256:** `2ead3c2b00d23ca1451...
- **research_worker_deployment** (`product:trm/RESEARCH_WORKER_DEPLOYMENT.md`) [matched: sigil, protocol, server]:
  > ...search worker with TorqueQuery v2, TRM, and kb-sync. --- ## 1. Architecture & Protocol Boundary TorqueQuery v2 acts as a typed gateway between task dispatchers (Sigil / TRM) and external research execution backends (LLM clusters / dedicated multi-agent research workers). Work...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/entities/sigilRelayClient.test.ts.md`, `product:trm/entities/sigilRelayClient.ts.md`, `product:trm/RESEARCH_WORKER_DEPLOYMENT.md`.
- Primary evidence (sigilrelayclient-test-ts): # sigilRelayClient.test.ts ## Overview Synthesized entity documentation for `tests/protocol/sigilRelayClient.test.ts` in **trm**. - **File Path:** `tests/protocol/sigilRelayClient.test.ts` - **Lines of Code:** 90 - **Last Modified:** `2026-08-22T10:41:31-04:00` - **SHA-256:** `...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
