---
title: "RFC: GAP-01--ironledger-architecture - **IronLedger Architecture (dyn-src-e34379a1 - Architecture & Deployment"
category: "research"
topic: "rfc-gap-01-ironledger-architecture--ironledger-architecture-dyn-s-fea254fa"
gap_id: "GAP-01--ironledger-architecture"
status: "draft"
created_at: "2026-11-28T11:23:53.352Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-08-video-time-range-keyword-filter-design.md","product:trm/Architecture-&-Data-Model.md","product:trm/Deployment-&-Automation.md"]
---

# RFC: GAP-01--ironledger-architecture - **IronLedger Architecture (dyn-src-e34379a1 - Architecture & Deployment

## 1. Problem Statement & Context
)**: A double-entry ledger for software agents running locally on macOS or Ubuntu, packaging PostgreSQL over a protected local socket without containerization or Docker dependencies [2, 5].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-08-video-time-range-keyword-filter-design** (`product:trm/2026-08-08-video-time-range-keyword-filter-design.md`) [matched: architecture, double, entry]:
  > ...`manifestStore.readExtract()`, collecting the union of every `Fact.categories` entry across all of them — **not** `extract.json`, which is a regenerated cache that can be stale relative to the live per-source extract payloads. `Fact.categories` is already a flat `string[]` (n...
- **architecture---data-model** (`product:trm/Architecture-&-Data-Model.md`) [matched: architecture, entry, ledger]:
  > <!-- title: "Architecture & Data Model" status: active owner: chris last-reviewed: 2026-09-26 brand: cic --> # Architecture & Data Model The **Topic Research Module (TRM)** manages a tree of research topics structured as hierarchical directories on the local filesystem. Thi...
- **deployment---automation** (`product:trm/Deployment-&-Automation.md`) [matched: architecture, deployment, entry]:
  > <!-- title: "Deployment & Automation" status: active owner: chris last-reviewed: 2026-09-26 brand: cic --> # Deployment & Automation **Type:** Workflow & Operations Guide **Domain:** trm | deployment | automation **Status:** Active **Last Updated:** 2026-08-23 via Log...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-08-video-time-range-keyword-filter-design.md`, `product:trm/Architecture-&-Data-Model.md`, `product:trm/Deployment-&-Automation.md`.
- Primary evidence (2026-08-08-video-time-range-keyword-filter-design): ...`manifestStore.readExtract()`, collecting the union of every `Fact.categories` entry across all of them — **not** `extract.json`, which is a regenerated cache that can be stale relative to the live per-source extract payloads. `Fact.categories` is already a flat `string[]` (n...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
