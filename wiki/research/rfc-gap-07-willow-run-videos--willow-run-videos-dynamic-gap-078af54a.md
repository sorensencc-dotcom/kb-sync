---
resolution_check: "needs_external_source"
checked_at: "2026-11-26T18:41:53.619Z"
title: "RFC: GAP-07--willow-run-videos - **Willow Run Videos (dynamic-gap-fc9e9117 - The Photograph and Aircraft"
category: "research"
topic: "rfc-gap-07-willow-run-videos--willow-run-videos-dynamic-gap-078af54a"
gap_id: "GAP-07--willow-run-videos"
status: "draft"
created_at: "2026-11-23T13:28:43.729Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/fifo-week-qa-2026-11-02-to-2026-11-09.md","wiki/research/the-henry-ford-sorensen-photographic-accessions.md","product:trm/2026-08-08-video-time-range-keyword-filter-design.md"]
---

# RFC: GAP-07--willow-run-videos - **Willow Run Videos (dynamic-gap-fc9e9117 - The Photograph and Aircraft

## 1. Problem Statement & Context
)**: The archival photograph dated **September 11, 1944 (9-11-44)** captures a **Ford-built (FO) B-24L Liberator** immediately after executing a 90-degree right turn on the factory floor's rotating turntable [1].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **fifo-week-qa-2026-11-02-to-2026-11-09** (`wiki/research/fifo-week-qa-2026-11-02-to-2026-11-09.md`) [matched: videos, aircraft, dated, september]:
  > ...xt Weekly rollup of daily TRM Drive FIFO gap (1/day) research. Source of truth: dated findings files (GAP-NN-findings.md*) under TRM-Research / related Drive locations, not current 01_actionable_gaps card text. Period: prior 7 days Mon–Mon (America/New_York), findings dated 2026-...
- **the-henry-ford-sorensen-photographic-accessions** (`wiki/research/the-henry-ford-sorensen-photographic-accessions.md`) [matched: photograph, archival, september]:
  > # The Henry Ford: Charles E. Sorensen Archival & Photographic Accessions **Source Repository**: The Henry Ford / Benson Ford Research Center (Dearborn, Michigan) **Accession Series**: Photographic Vertical File Series (`84.1.1660`), General Photographs Series (`64.167.833`), E...
- **2026-08-08-video-time-range-keyword-filter-design** (`product:trm/2026-08-08-video-time-range-keyword-filter-design.md`) [matched: videos, dated, built]:
  > ...ript, without dropping any transcript text and without changing behavior for videos where no keyword flag is given. - All existing video ingest behavior (caps, per-video metrics, partial- progress resume, dependency-version logging, subprocess-kill safety) keeps working...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `wiki/research/fifo-week-qa-2026-11-02-to-2026-11-09.md`, `wiki/research/the-henry-ford-sorensen-photographic-accessions.md`, `product:trm/2026-08-08-video-time-range-keyword-filter-design.md`.
- Primary evidence (fifo-week-qa-2026-11-02-to-2026-11-09): ...xt Weekly rollup of daily TRM Drive FIFO gap (1/day) research. Source of truth: dated findings files (GAP-NN-findings.md*) under TRM-Research / related Drive locations, not current 01_actionable_gaps card text. Period: prior 7 days Mon–Mon (America/New_York), findings dated 2026-...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?

## Local Verification Check (2026-11-26)

VERDICT: NEEDS_EXTERNAL_SOURCE

- **Open gap and auto-generated stub RFC with no local primary source:** In [trm-research-gaps.md](file:///C:/dev/kb-sync/trm-research-gaps.md#L41-L42), `GAP-07` (`Willow Run Videos` / `dynamic-gap-fc9e9117 - The Photograph and Aircraft`) and paired `GAP-08` (`Contemporary Labeling`, citing `"(the “tax turn”)"` and photo credit to **Steve Puhl**) remain open (`[/]`), and neither the `9-11-44` photograph nor the underlying source for footnotes `[1]` and `[2]` is stored in `C:/dev/kb-sync`. The linked draft [rfc-gap-07-willow-run-videos--willow-run-videos-dynamic-gap.md](file:///C:/dev/kb-sync/wiki/research/rfc-gap-07-willow-run-videos--willow-run-videos-dynamic-gap.md#L1-L38) is an auto-generated heuristic stub (`status: "draft"`) with empty cache snippets, citing only sibling stub [rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-1fa.md](file:///C:/dev/kb-sync/wiki/research/rfc-gap-01-willow-run-videos--willow-run-videos-dyn-src-1fa.md#L42-L49) (already marked `needs_external_source`), `trm-research-gaps.md`, and an unrelated engine-casting stub ([rfc-gap-03-the-sorensen-photographic-archive--the-sorensen-photographic-arc.md](file:///C:/dev/kb-sync/wiki/research/rfc-gap-03-the-sorensen-photographic-archive--the-sorensen-photographic-arc.md#L17)); paired [rfc-gap-08-willow-run-videos--willow-run-videos-dynamic-gap.md](file:///C:/dev/kb-sync/wiki/research/rfc-gap-08-willow-run-videos--willow-run-videos-dynamic-gap.md#L1-L38) is likewise an unverified stub.
- **No September 11, 1944 B-24L photograph in local archival catalogs:** Across the non-stub research inventory in [index-research.md](file:///C:/dev/kb-sync/wiki/index-research.md#L750-L778) and [index-source.md](file:///C:/dev/kb-sync/wiki/index-source.md#L1-L14), the only local photographic accession dossier covering Willow Run is [the-henry-ford-sorensen-photographic-accessions.md](file:///C:/dev/kb-sync/wiki/research/the-henry-ford-sorensen-photographic-accessions.md#L21-L54). Its seven WWII/Willow Run entries cover 1940–1943 and include only one turntable reference—Benson Ford Research Center / The Henry Ford Object ID `64.167.833.P.75904` (`THF114380`, July 1941 1:98 scale model layout; [lines 39–41](file:///C:/dev/kb-sync/wiki/research/the-henry-ford-sorensen-photographic-accessions.md#L39-L41))—with no entry for September 11, 1944, a Ford-built (`FO`) B-24L Liberator, or Steve Puhl; [willow-run.md](file:///C:/dev/kb-sync/wiki/conversations/2026-10-10/willow-run.md#L17-L33) contains only dry-run placeholders.
- **Unreconciled turntable layout across sibling local records:** While `GAP-07` and sibling `GAP-01` ([trm-research-gaps.md](file:///C:/dev/kb-sync/trm-research-gaps.md#L32)) describe a 90-degree right turn on a single rotating turntable (at Station 20), sibling stubs under `CIC - Research Deltas & Living Matrix` ([trm-research-gaps.md](file:///C:/dev/kb-sync/trm-research-gaps.md#L114-L123); [rfc-gap-07-cic-research-deltas-living-matrix--cic-research-deltas-living-ma.md](file:///C:/dev/kb-sync/wiki/research/rfc-gap-07-cic-research-deltas-living-matrix--cic-research-deltas-living-ma.md#L17)) cite a 90-degree southward turn at Frame 141 using **four massive turntables**, and [rfc-gap-12-cic-reddit--cic-reddit-under-sourced-fram.md](file:///C:/dev/kb-sync/wiki/research/rfc-gap-12-cic-reddit--cic-reddit-under-sourced-fram.md#L17) flags that "Frame 141" lacks local primary drawing confirmation.
- **External sources required to resolve:** Locate and inspect the original `9-11-44` photograph, archival negative/catalog number, and full caption credited to **Steve Puhl** (referenced in [trm-research-gaps.md](file:///C:/dev/kb-sync/trm-research-gaps.md#L41-L42)), and cross-check the `FO` B-24L variant date and turntable layout against external holdings already targeted in local follow-up RFCs—**USAAF aircraft serial-number acceptance logs (Plant Code "FO" for Ford)** ([rfc-gap-02-willow-run-videos--willow-run-videos-follow-up-p.md](file:///C:/dev/kb-sync/wiki/research/rfc-gap-02-willow-run-videos--willow-run-videos-follow-up-p.md#L18)), **Albert Kahn Associates Records** (Bentley Historical Library, Call No. `0420 Aa/2`, Job `1888`/`1888R`; [rfc-gap-02-willow-run-videos--willow-run-videos-follow-up-t.md](file:///C:/dev/kb-sync/wiki/research/rfc-gap-02-willow-run-videos--willow-run-videos-follow-up-t.md#L17)), and **Benson Ford Research Center** photographic series (`64.167.833` / `64.167.189` / `84.1.1660`) and L-plan drawings ([rfc-gap-02-cic-reddit--cic-reddit-follow-up-benson-f.md](file:///C:/dev/kb-sync/wiki/research/rfc-gap-02-cic-reddit--cic-reddit-follow-up-benson-f.md#L17)).
