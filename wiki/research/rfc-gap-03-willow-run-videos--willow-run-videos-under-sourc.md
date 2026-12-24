---
resolution_check: "needs_external_source"
checked_at: "2026-12-22T07:40:11.445Z"
title: "RFC: GAP-03--willow-run-videos - **Willow Run Videos (under-sourced - Rivet Counts & Fasteners)**"
category: "research"
topic: "rfc-gap-03-willow-run-videos--willow-run-videos-under-sourc"
gap_id: "GAP-03--willow-run-videos"
status: "draft"
created_at: "2026-10-20T10:27:36.492Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-80-willow-run-videos--willow-run-videos-open-contra.md","wiki/research/rfc-gap-05-willow-run-videos--willow-run-videos-under-sourc.md","wiki/research/rfc-gap-11-willow-run-videos--willow-run-videos-under-sourc.md"]
---

# RFC: GAP-03--willow-run-videos - **Willow Run Videos (under-sourced - Rivet Counts & Fasteners)**

## 1. Problem Statement & Context
**Rivet Counts & Fasteners**: Transcripts estimate that each B-24 Liberator required between 360,000 rivets in 550 sizes [1] and over 550,000 rivets [2].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-80-willow-run-videos--willow-run-videos-open-contra** (`wiki/research/rfc-gap-80-willow-run-videos--willow-run-videos-open-contra.md`) [hybrid]:
  >
- **rfc-gap-05-willow-run-videos--willow-run-videos-under-sourc** (`wiki/research/rfc-gap-05-willow-run-videos--willow-run-videos-under-sourc.md`) [lexical_only]:
  >
- **rfc-gap-11-willow-run-videos--willow-run-videos-under-sourc** (`wiki/research/rfc-gap-11-willow-run-videos--willow-run-videos-under-sourc.md`) [lexical_only]:
  >

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?

## Local Verification Check (2026-12-22)

VERDICT: NEEDS_EXTERNAL_SOURCE

- **Not resolved locally:** the "1,847 defects" figure, the aluminum-coffin melt-down, Clara Ford's union ultimatum and the Detroit pioneer anecdotes still lack a primary source. I searched only a few files for the coffin and ultimatum claims, so their absence is not confirmed corpus-wide.
- **"1,847 defects" is single-sourced and contradicted.**
  - `wiki\conversations\2026-12-22\willow-run.md:76` and `:103` trace it to one notebook claim, a May 17, 1942 rollout rejected for 1,847 defects.
  - The same lines cite *Freedom's Forge*, which dates the first completed Ford B-24 rollout to September 10, 1942, with 18 planes by month's end and 56 by year's end.
  - `wiki\conversations\2026-12-22\willow-run-videos.md:145` lists May, September, October and December 1942 as competing dates. It says 1942 USAAF inspection reports or Sorensen's daily journals are needed to verify.
- **"Willow Run built B-17s" is contradicted by the local corpus.**
  - The notebook sources describe B-24 Liberator production. Local B-17 mentions are limited to the Yankee Air Museum's B-17 "Yankee Lady" (`wiki\conversations\2026-12-22\willow-run-videos.md:104`, `:106`).
  - The corpus supports treating this as a conflation with the museum's aircraft, not as a production claim.
- **`wiki\research\rfc-gap-03.md` is not about this claim.** It covers a different GAP-03 (Bentley vs. BFRC/Wyoming archives for Clara Ford and Bugas papers) and has no match for "1,847", "aluminum coffin" or "ultimatum". It does note that Clara Ford's personal papers are at BFRC (Dearborn), which hints at the repository for the union-ultimatum claim.
- **External sources needed:** 1942 USAAF/Ford inspection or rollout records, *Freedom's Forge* page cites, and BFRC (Benson Ford Research Center) material on Clara Ford.
