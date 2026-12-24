---
title: "RFC: GAP-02--ironledger-architecture - **IronLedger Architecture (dyn-src-e34379a1 - Agent Interaction & MCP"
category: "research"
topic: "rfc-gap-02-ironledger-architecture--ironledger-architecture-dyn-s-13567ff6"
gap_id: "GAP-02--ironledger-architecture"
status: "draft"
created_at: "2026-11-28T11:23:53.306Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["docs/kb/notebooklm-sync/architecture.md","wiki/research/2026-09-25/closed-loop-pipeline-adversarial.md","product:trm/2026-07-25-raw-source-json-envelope.md"]
---

# RFC: GAP-02--ironledger-architecture - **IronLedger Architecture (dyn-src-e34379a1 - Agent Interaction & MCP

## 1. Problem Statement & Context
)**: An MCP bridge command (`vult mcp`) allowing agents to propose journal entries, read balances, and inspect records subject to native operating-system owner authorization lasting up to eight hours [6, 7].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **architecture** (`docs/kb/notebooklm-sync/architecture.md`) [matched: architecture, agent, bridge]:
  > # NotebookLM Sync Pipeline: Architecture This document describes the architectural layout and component flow for the deterministic synchronization loop between the Rewrite Labs / CIC monorepo and Google NotebookLM. ## Component Topology The Ingestion loop connects our filesyst...
- **trm** (`wiki/research/2026-09-25/closed-loop-pipeline-adversarial.md`) [matched: architecture, agent, bridge]:
  > # Closed-loop TRM pipeline — adversarial review ## Context Proposed architecture: remote agents drop via `drive-it <slug>` into Google Drive `mobile-inbox`; Desktop `trm-ingest-drive.mjs` dispatches by frontmatter `topic` into vault paths; `kb-sync` compiles per-slug `.nlm_pack...
- **2026-07-25-raw-source-json-envelope** (`product:trm/2026-07-25-raw-source-json-envelope.md`) [matched: architecture, agent, command]:
  > # TRM Raw-Source JSON Envelope Implementation Plan > **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking....

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `docs/kb/notebooklm-sync/architecture.md`, `wiki/research/2026-09-25/closed-loop-pipeline-adversarial.md`, `product:trm/2026-07-25-raw-source-json-envelope.md`.
- Primary evidence (architecture): # NotebookLM Sync Pipeline: Architecture This document describes the architectural layout and component flow for the deterministic synchronization loop between the Rewrite Labs / CIC monorepo and Google NotebookLM. ## Component Topology The Ingestion loop connects our filesyst...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
