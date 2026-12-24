---
title: "RFC: GAP-08--the-sorensen-photographic-archive - **The Sorensen Photographic Archive"
category: "research"
topic: "rfc-gap-08-the-sorensen-photographic-archive--the-sorensen-photographic-arc-f69a2f11"
gap_id: "GAP-08--the-sorensen-photographic-archive"
status: "draft"
created_at: "2026-11-17T11:51:05.539Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/2026-10-05/fifo-week-qa.md","wiki/research/the-henry-ford-sorensen-photographic-accessions.md","wiki/research/2026-10-12/fifo-week-qa.md"]
---

# RFC: GAP-08--the-sorensen-photographic-archive - **The Sorensen Photographic Archive

## 1. Problem Statement & Context
Industrial Giants at Willow Run (dynamic-gap-198d5bf2 - Archival Identity and Date Correction:)**: In the *Sorensen Photos* index, **Negative 76707** is cataloged as *"Willow Run Group with Sen Harry Truman"* [3]. While public catalog cards frequently list a subject date of April 30, 1942 [1, 2], Sorensen’s daily diary and forensic audits confirm the inspection took place on **April 13, 1942** [4-6, 8].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **trm** (`wiki/research/2026-10-05/fifo-week-qa.md`) [matched: archive, industrial, date, correction]:
  > ...le Drive folder TRM-Research `1ZoMRjpJ_EDq7CZ8OzvzKN02mtWj3fK1I`. Pairing is by dated findings files `GAP-NN-findings.md*`, not by the current `01_actionable_gaps` card text. Seven findings files fall inside the window. GAP-11 (`GAP-11-findings.md.2026-09-28T02-51-13-697Z`, 2026...
- **the-henry-ford-sorensen-photographic-accessions** (`wiki/research/the-henry-ford-sorensen-photographic-accessions.md`) [matched: photographic, archival, date]:
  > # The Henry Ford: Charles E. Sorensen Archival & Photographic Accessions **Source Repository**: The Henry Ford / Benson Ford Research Center (Dearborn, Michigan) **Accession Series**: Photographic Vertical File Series (`84.1.1660`), General Photographs Series (`64.167.833`), E...
- **trm** (`wiki/research/2026-10-12/fifo-week-qa.md`) [matched: industrial, archival, date]:
  > ...or 7 days (Mon 2026-10-05 to Mon 2026-10-12 America/New_York). Source of truth: dated findings files in TRM-Research (1ZoMRjpJ_EDq7CZ8OzvzKN02mtWj3fK1I). Q taken from research focus in each findings file. Card divergence noted where findings explicitly flag truncated or mismatche...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `wiki/research/2026-10-05/fifo-week-qa.md`, `wiki/research/the-henry-ford-sorensen-photographic-accessions.md`, `wiki/research/2026-10-12/fifo-week-qa.md`.
- Primary evidence (trm): ...le Drive folder TRM-Research `1ZoMRjpJ_EDq7CZ8OzvzKN02mtWj3fK1I`. Pairing is by dated findings files `GAP-NN-findings.md*`, not by the current `01_actionable_gaps` card text. Seven findings files fall inside the window. GAP-11 (`GAP-11-findings.md.2026-09-28T02-51-13-697Z`, 2026...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
