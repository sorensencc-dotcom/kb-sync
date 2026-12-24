---
title: "RFC: GAP-06--personal-os - **Personal OS (Household, Utilities, Florida Logistics) (dynamic-gap-a5597b8b - Core Function)**"
category: "research"
topic: "rfc-gap-06-personal-os--personal-os-household-utiliti-176e21bb"
gap_id: "GAP-06--personal-os"
status: "draft"
created_at: "2026-11-30T11:06:51.088Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-02-intake-triage-manifest-design.md","product:trm/2026-08-05-route-intake-topic-classification-design.md","product:trm/2026-08-05-route-intake-topic-classification.md"]
---

# RFC: GAP-06--personal-os - **Personal OS (Household, Utilities, Florida Logistics) (dynamic-gap-a5597b8b - Core Function)**

## 1. Problem Statement & Context
The **Open Data Platform (ODP)** is an open-source toolset built to consolidate and integrate public, licensed, and proprietary financial datasets into downstream applications such as research dashboards and AI copilots [1].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-02-intake-triage-manifest-design** (`product:trm/2026-08-02-intake-triage-manifest-design.md`) [matched: personal, core, function]:
  > ...brary photos/doc-photos, MFM leftovers, thousands of older items, eventual full personal-archive dump — sitting in scattered, semi-organized locations (local disk, cloud-synced folders, email attachments, old claude.ai chat exports). No automated raw-intake step exists today: eve...
- **2026-08-05-route-intake-topic-classification-design** (`product:trm/2026-08-05-route-intake-topic-classification-design.md`) [matched: core, function, open]:
  > ...additional source path that hashed to the same canonical entry — `write()` in `openIntakeManifest` appends to it rather than creating a second record (`src/core/intakeManifest.ts:73-83`). If routing only iterated `entries[hash].sourcePath`, every duplicate path would silently va...
- **2026-08-05-route-intake-topic-classification** (`product:trm/2026-08-05-route-intake-topic-classification.md`) [matched: core, function, open]:
  > ...the fully-reviewed spec. **Architecture:** A pure classification module (`src/core/topicRouting.ts`: config load/validate, normalization, matching, precedence) consumed by an orchestration command (`src/cli/commands/routeIntake.ts`: manifest reading, dupPath expansion, path-saf...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-02-intake-triage-manifest-design.md`, `product:trm/2026-08-05-route-intake-topic-classification-design.md`, `product:trm/2026-08-05-route-intake-topic-classification.md`.
- Primary evidence (2026-08-02-intake-triage-manifest-design): ...brary photos/doc-photos, MFM leftovers, thousands of older items, eventual full personal-archive dump — sitting in scattered, semi-organized locations (local disk, cloud-synced folders, email attachments, old claude.ai chat exports). No automated raw-intake step exists today: eve...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
