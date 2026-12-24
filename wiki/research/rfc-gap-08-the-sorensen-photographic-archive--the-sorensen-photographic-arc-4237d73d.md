---
title: "RFC: GAP-08--the-sorensen-photographic-archive - **The Sorensen Photographic Archive"
category: "research"
topic: "rfc-gap-08-the-sorensen-photographic-archive--the-sorensen-photographic-arc-4237d73d"
gap_id: "GAP-08--the-sorensen-photographic-archive"
status: "draft"
created_at: "2026-12-08T11:43:21.424Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-23-the-sorensen-photographic-archive--the-sorensen-photographic-arc.md","wiki/research/rfc-gap-37-the-sorensen-photographic-archive--the-sorensen-photographic-arc.md","wiki/research/rfc-gap-32-the-sorensen-photographic-archive--the-sorensen-photographic-arc.md"]
---

# RFC: GAP-08--the-sorensen-photographic-archive - **The Sorensen Photographic Archive

## 1. Problem Statement & Context
Industrial Giants at Willow Run (under-sourced - Quality and defect audits:)**: The *Willow Run Archive Memo* documents early quality failures—including Charles Lindbergh’s May 1942 critique of Willow Run-shipped parts at Tulsa—and flags the **800 squawks → <10 by May 1945** benchmark as **UNKNOWN** (lacking a sourced AAF squawk/acceptance table in that audit pass) [6], whereas *Tales From the Bomber Plant* reports that early defect ("squawk") counts reached up to 800 per ship before dropping below 10 by May 1945 [7].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-23-the-sorensen-photographic-archive--the-sorensen-photographic-arc** (`wiki/research/rfc-gap-23-the-sorensen-photographic-archive--the-sorensen-photographic-arc.md`) [hybrid]:
  > 
- **rfc-gap-37-the-sorensen-photographic-archive--the-sorensen-photographic-arc** (`wiki/research/rfc-gap-37-the-sorensen-photographic-archive--the-sorensen-photographic-arc.md`) [hybrid]:
  > 
- **rfc-gap-32-the-sorensen-photographic-archive--the-sorensen-photographic-arc** (`wiki/research/rfc-gap-32-the-sorensen-photographic-archive--the-sorensen-photographic-arc.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
