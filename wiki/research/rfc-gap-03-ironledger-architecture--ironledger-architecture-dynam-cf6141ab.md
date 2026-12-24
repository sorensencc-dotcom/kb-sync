---
title: "RFC: GAP-03--ironledger-architecture - **IronLedger Architecture (dynamic-gap-25778661 - Dual Dates & Audit Timestamps"
category: "research"
topic: "rfc-gap-03-ironledger-architecture--ironledger-architecture-dynam-cf6141ab"
gap_id: "GAP-03--ironledger-architecture"
status: "draft"
created_at: "2026-11-18T11:47:45.283Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/CLI-Reference-&-Commands.md","wiki/concepts/karpathy-llm-wiki-pattern.md","wiki/concepts/pack-based-knowledge-management.md"]
---

# RFC: GAP-03--ironledger-architecture - **IronLedger Architecture (dynamic-gap-25778661 - Dual Dates & Audit Timestamps

## 1. Problem Statement & Context
)**: Every posting requires an **economic date**, an **accounting date**, and an automatic service-recorded timestamp [3]. When performing reversals, the reversal entry mirrors every line of the original posting and must use an open accounting date [3].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **cli-reference---commands** (`product:trm/CLI-Reference-&-Commands.md`) [matched: dual, dates, audit, every]:
  > ...` | Provisions a standardized topic.pack.v1 harness, SHA-256 corpus, specs, and audit rules. | | `create` | `trm create <path> [options]` | Creates a topic node and all missing parent containers. | | `ingest` | `trm ingest <path> <url/file> [options]` | Ingests a single document...
- **karpathy-llm-wiki-pattern** (`wiki/concepts/karpathy-llm-wiki-pattern.md`) [matched: architecture, audit, every]:
  > ...res, exports, metrics)"]:::wikiStyle CONCEPTS["Concepts<br/>(High-level architecture, trade-offs)"]:::wikiStyle INDEX["Navigation & Graph<br/>(Home.md, _Sidebar.md, [[Wikilinks]])"]:::wikiStyle end RAW --> COMPILER COMPILER --> Target ``` --- ## 🔑...
- **pack-based-knowledge-management** (`wiki/concepts/pack-based-knowledge-management.md`) [matched: architecture, audit, every]:
  > # Pack-Based Knowledge Management **Type:** Core Architecture Specification **Domain:** kb-sync | storage | packing | distribution **Status:** Active **Last Updated:** 2026-08-30 --- ## Overview & Definition **Pack-Based Knowledge Management** is the hermetic distribution and...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/CLI-Reference-&-Commands.md`, `wiki/concepts/karpathy-llm-wiki-pattern.md`, `wiki/concepts/pack-based-knowledge-management.md`.
- Primary evidence (cli-reference---commands): ...` | Provisions a standardized topic.pack.v1 harness, SHA-256 corpus, specs, and audit rules. | | `create` | `trm create <path> [options]` | Creates a topic node and all missing parent containers. | | `ingest` | `trm ingest <path> <url/file> [options]` | Ingests a single document...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
