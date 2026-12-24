---
title: "RFC: GAP-02--willow-run-videos - **Willow Run Videos (dyn-src-1fa3530d - Union and Political Motivations)**"
category: "research"
topic: "rfc-gap-02-willow-run-videos--willow-run-videos-dyn-src-1fa-bad7599e"
gap_id: "GAP-02--willow-run-videos"
status: "draft"
created_at: "2026-12-04T11:34:51.493Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-08-video-time-range-keyword-filter-design.md","product:trm/superpowers/specs/2026-08-08-video-time-range-keyword-filter-design.md","product:trm/2026-08-08-video-time-range-keyword-filter.md"]
---

# RFC: GAP-02--willow-run-videos - **Willow Run Videos (dyn-src-1fa3530d - Union and Political Motivations)**

## 1. Problem Statement & Context
Additional analyses in the project files corroborate that Ford sought to avoid Wayne County to escape higher tax assessments, Detroit Democratic politics, and Wayne County union organizers [5, 6].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-08-video-time-range-keyword-filter-design** (`product:trm/2026-08-08-video-time-range-keyword-filter-design.md`) [matched: videos, union, analyses, project, files]:
  > ...est-dir`'s video pipeline (shipped 2026-08-08, hardened same day — see `memory/project-trm-video-ingest-shipped-2026-08-08.md` and `memory/project-trm-video-smoke-test-2026-08-08.md`) always processes a video's full duration: whisper transcribes the whole audio track, ffmpeg...
- **2026-08-08-video-time-range-keyword-filter-design** (`product:trm/superpowers/specs/2026-08-08-video-time-range-keyword-filter-design.md`) [matched: videos, union, analyses, project, files]:
  > ...est-dir`'s video pipeline (shipped 2026-08-08, hardened same day — see `memory/project-trm-video-ingest-shipped-2026-08-08.md` and `memory/project-trm-video-smoke-test-2026-08-08.md`) always processes a video's full duration: whisper transcribes the whole audio track, ffmpeg...
- **2026-08-08-video-time-range-keyword-filter** (`product:trm/2026-08-08-video-time-range-keyword-filter.md`) [matched: videos, union, analyses, files]:
  > ...for `--auto-keywords` — no free-text mining. --- ## File Structure New files: - `src/core/videoTimeRange.ts` — time-string parsing, Phase 1 syntax validation, Phase 2 duration-dependent normalization/clamping. - `src/ingestion/videoExtract/keywordFilter.ts` — keyword n...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-08-video-time-range-keyword-filter-design.md`, `product:trm/superpowers/specs/2026-08-08-video-time-range-keyword-filter-design.md`, `product:trm/2026-08-08-video-time-range-keyword-filter.md`.
- Primary evidence (2026-08-08-video-time-range-keyword-filter-design): ...est-dir`'s video pipeline (shipped 2026-08-08, hardened same day — see `memory/project-trm-video-ingest-shipped-2026-08-08.md` and `memory/project-trm-video-smoke-test-2026-08-08.md`) always processes a video's full duration: whisper transcribes the whole audio track, ffmpeg...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
