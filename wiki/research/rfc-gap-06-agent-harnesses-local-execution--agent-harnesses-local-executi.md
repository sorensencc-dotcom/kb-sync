---
title: "RFC: GAP-06--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (dynamic-gap-7ee2d179 - Content Types)**"
category: "research"
topic: "rfc-gap-06-agent-harnesses-local-execution--agent-harnesses-local-executi"
gap_id: "GAP-06--agent-harnesses-local-execution"
status: "resolved"
resolved_at: "2026-12-04T14:16:55.574Z"
created_at: "2026-11-16T11:12:47.347Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-07-pdf-ocr-fallback.md","product:trm/superpowers/plans/2026-08-07-pdf-ocr-fallback.md","product:trm/Viking-VFS-&-Tiered-Compaction.md"]
---

# RFC: GAP-06--agent-harnesses-local-execution - **Agent Harnesses & Local Execution (Graft, SAM, Herdr) (dynamic-gap-7ee2d179 - Content Types)**

## 1. Problem Statement & Context
API reference (`apireference`), Code sample (`sample`), Reference architecture (`referencearchitecture`), Tutorial (`tutorial`) [3].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-07-pdf-ocr-fallback** (`product:trm/2026-08-07-pdf-ocr-fallback.md`) [matched: agent, local, execution, content, types]:
  > # Scanned-PDF OCR Fallback Implementation Plan > **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Go...
- **2026-08-07-pdf-ocr-fallback** (`product:trm/superpowers/plans/2026-08-07-pdf-ocr-fallback.md`) [matched: agent, local, execution, content, types]:
  > # Scanned-PDF OCR Fallback Implementation Plan > **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Go...
- **viking-vfs---tiered-compaction** (`product:trm/Viking-VFS-&-Tiered-Compaction.md`) [matched: agent, execution, graft, content, types]:
  > ...Write-Ahead Logging (WAL) state machine and AST skeletonizer designed to reduce agent token overhead by up to 94.5% during codebase exploration and knowledge synthesis. --- ## Architecture Overview `![Viking VFS: three-tier resolution & AST skeletonization](viking-vfs-architect...`

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-07-pdf-ocr-fallback.md`, `product:trm/superpowers/plans/2026-08-07-pdf-ocr-fallback.md`, `product:trm/Viking-VFS-&-Tiered-Compaction.md`.
- Primary evidence (2026-08-07-pdf-ocr-fallback): # Scanned-PDF OCR Fallback Implementation Plan > **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Go...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
