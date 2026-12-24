---
title: "RFC: GAP-06--ironledger-architecture - **IronLedger Architecture (dynamic-gap-058eb8ce - Balanced Double-Entry Journaling"
category: "research"
topic: "rfc-gap-06-ironledger-architecture--ironledger-architecture-dynam-2567db75"
gap_id: "GAP-06--ironledger-architecture"
status: "draft"
created_at: "2026-11-28T11:23:53.648Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-08-video-time-range-keyword-filter-design.md","product:trm/superpowers/specs/2026-08-08-video-time-range-keyword-filter-design.md"]
---

# RFC: GAP-06--ironledger-architecture - **IronLedger Architecture (dynamic-gap-058eb8ce - Balanced Double-Entry Journaling

## 1. Problem Statement & Context
)**: Agents supply debits and credits, which Vult records into a **balanced, immutable journal** that owners inspect and verify via a local browser interface [2].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-08-video-time-range-keyword-filter-design** (`product:trm/2026-08-08-video-time-range-keyword-filter-design.md`) [matched: architecture, double, entry]:
  > ...`manifestStore.readExtract()`, collecting the union of every `Fact.categories` entry across all of them — **not** `extract.json`, which is a regenerated cache that can be stale relative to the live per-source extract payloads. `Fact.categories` is already a flat `string[]` (n...
- **2026-08-08-video-time-range-keyword-filter-design** (`product:trm/superpowers/specs/2026-08-08-video-time-range-keyword-filter-design.md`) [matched: architecture, double, entry]:
  > ...`manifestStore.readExtract()`, collecting the union of every `Fact.categories` entry across all of them — **not** `extract.json`, which is a regenerated cache that can be stale relative to the live per-source extract payloads. `Fact.categories` is already a flat `string[]` (n...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 2 canonical knowledge base document(s): `product:trm/2026-08-08-video-time-range-keyword-filter-design.md`, `product:trm/superpowers/specs/2026-08-08-video-time-range-keyword-filter-design.md`.
- Primary evidence (2026-08-08-video-time-range-keyword-filter-design): ...`manifestStore.readExtract()`, collecting the union of every `Fact.categories` entry across all of them — **not** `extract.json`, which is a regenerated cache that can be stale relative to the live per-source extract payloads. `Fact.categories` is already a flat `string[]` (n...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
