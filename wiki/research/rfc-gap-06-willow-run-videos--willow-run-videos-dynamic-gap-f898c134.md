---
title: "RFC: GAP-06--willow-run-videos - **Willow Run Videos (dynamic-gap-2a9cef3a - Stations 1 through 14 ("8-Hour Stations")"
category: "research"
topic: "rfc-gap-06-willow-run-videos--willow-run-videos-dynamic-gap-f898c134"
gap_id: "GAP-06--willow-run-videos"
status: "draft"
created_at: "2026-12-04T11:34:52.319Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md","product:trm/2026-08-08-video-time-range-keyword-filter-design.md","product:trm/2026-08-08-video-time-range-keyword-filter.md"]
---

# RFC: GAP-06--willow-run-videos - **Willow Run Videos (dynamic-gap-2a9cef3a - Stations 1 through 14 ("8-Hour Stations")

## 1. Problem Statement & Context
)**: Production began across four parallel feeder lines accommodating the 55-foot center wing section, fore and aft fuselage sections, the tail assembly, and associated sub-components [3].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **cast-iron-charlie-weekly-scan-2026-11-09** (`wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md`) [matched: through, hour, production, began, across, four]:
  > ...eep for the "Cast Iron Charlie" documentary, run Nov 9, 2026 (last scan Nov 2). Four Facebook groups searched (Willow Run — Tales From The Bomber Plant; Edsel Ford, the Man, the Myth, the Story; Willow Run — Ford's Army Air Forces Plant No. 31; Historical Detroit Area Architectur...
- **2026-08-08-video-time-range-keyword-filter-design** (`product:trm/2026-08-08-video-time-range-keyword-filter-design.md`) [matched: videos, through, hour, across]:
  > ...ull duration: whisper transcribes the whole audio track, ffmpeg samples frames across the whole timeline, and every sampled frame gets a Vision API call. For a long candidate video (e.g. 60 minutes) where only a known segment is relevant (e.g. 15:00–25:00), or where most of...
- **2026-08-08-video-time-range-keyword-filter** (`product:trm/2026-08-08-video-time-range-keyword-filter.md`) [matched: videos, through, hour, across]:
  > ...ptions fingerprint so cached transcript/frame-analysis results are never reused across a trim/keyword option change. **Tech Stack:** TypeScript, Jest (`ts-jest`), Commander CLI, execFile-based ffmpeg/ffprobe/whisper.cpp subprocess calls (all mocked in unit/integration tests —...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `wiki/research/cast-iron-charlie-weekly-scan-2026-11-09.md`, `product:trm/2026-08-08-video-time-range-keyword-filter-design.md`, `product:trm/2026-08-08-video-time-range-keyword-filter.md`.
- Primary evidence (cast-iron-charlie-weekly-scan-2026-11-09): ...eep for the "Cast Iron Charlie" documentary, run Nov 9, 2026 (last scan Nov 2). Four Facebook groups searched (Willow Run — Tales From The Bomber Plant; Edsel Ford, the Man, the Myth, the Story; Willow Run — Ford's Army Air Forces Plant No. 31; Historical Detroit Area Architectur...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
