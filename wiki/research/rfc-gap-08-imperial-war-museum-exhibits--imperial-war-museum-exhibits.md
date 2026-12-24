---
title: "RFC: GAP-08--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (dynamic-gap-6e27d0ba - Tactical Evolution (1914 vs. Late 1917)"
category: "research"
topic: "rfc-gap-08-imperial-war-museum-exhibits--imperial-war-museum-exhibits"
gap_id: "GAP-08--imperial-war-museum-exhibits"
status: "draft"
created_at: "2026-12-22T11:03:54.561Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/raf-museum-gap-02-06-primary-archive-records.md","wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md","wiki/concepts/2026-09-25/deterministic-fs-sync-patterns-nodejs.md"]
---

# RFC: GAP-08--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (dynamic-gap-6e27d0ba - Tactical Evolution (1914 vs. Late 1917)

## 1. Problem Statement & Context
)**: In 1914, the basic infantry unit was the **company**, consisting of **about 250 men** armed with rifles and bayonets [1]. By late 1917, new weapons had driven a revolution in tactics, and each **platoon** had **two Lewis guns**—light enough to be carried while walking forward—to provide covering fire while the rest of the platoon attacked [1].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **raf-museum-gap-02-06-primary-archive-records** (`wiki/research/raf-museum-gap-02-06-primary-archive-records.md`) [hybrid]:
  > 
- **cast-iron-charlie-weekly-scan-2026-11-09** (`wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md`) [hybrid]:
  > 
- **kb** (`wiki/concepts/2026-09-25/deterministic-fs-sync-patterns-nodejs.md`) [vector_only]:
  > --- source: copilot skill: drive-it topic: kb title: Deterministic File System Sync Patterns in Node.js created: 2026-09-25T20:06:50Z folder_id: 1Faya0q0j3S62NGq_U-nxrefwbwfGQq0g status: drop category: wiki sourceRepository: kb-sync ---  ## Findings

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
