---
title: "RFC: GAP-03--cic-willys-overland - **CIC - Willys-Overland (dynamic-gap-2d5caafe - 1.)**"
category: "research"
topic: "rfc-gap-03-cic-willys-overland--cic-willys-overland-dynamic-g-9172d147"
gap_id: "GAP-03--cic-willys-overland"
status: "draft"
created_at: "2026-11-28T11:20:53.955Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/the-henry-ford-sorensen-photographic-accessions.md","product:trm/2026-08-05-route-intake-topic-classification-design.md","product:trm/2026-08-08-video-time-range-keyword-filter-design.md"]
---

# RFC: GAP-03--cic-willys-overland - **CIC - Willys-Overland (dynamic-gap-2d5caafe - 1.)**

## 1. Problem Statement & Context
1. The Post-War Industrial Bottleneck Following World War II, Willys-Overland was caught in an intense post-war seller's market [1]. Although consumer demand for civilian passenger cars was immense, external body and component suppliers prioritized high-volume, highly lucrative contracts with Detroit's "Big Three" [1].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **the-henry-ford-sorensen-photographic-accessions** (`wiki/research/the-henry-ford-sorensen-photographic-accessions.md`) [matched: willys, overland, post, bottleneck]:
  > ...photographic record of Truman's initial investigation of Willow Run production bottlenecks and tooling controversies. 3. **President Franklin D. Roosevelt Tour (September 18, 1942)**: - **Object ID**: `64.167.435.P.833.77104.9` ([THF93105](https://www.thehenryford.org/collec...
- **2026-08-05-route-intake-topic-classification-design** (`product:trm/2026-08-05-route-intake-topic-classification-design.md`) [matched: willys, overland, following, caught]:
  > ...ault's topic list is expected to keep growing (confirmed during this design: `willys-overland` was missing entirely until this pass surfaced it from the documentary treatment doc). ## Non-goals - Content/OCR-based classification (would duplicate `ingest-dir`'s own extract...
- **2026-08-08-video-time-range-keyword-filter-design** (`product:trm/2026-08-08-video-time-range-keyword-filter-design.md`) [matched: post, following, world, caught]:
  > ...d text survives — keywords reduce which frames feed into that text, they don't post-filter the facts themselves). **The transcript text itself is never filtered or trimmed** — the full transcript of the selected clip always flows into the composed text unchanged. Normalizat...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `wiki/research/the-henry-ford-sorensen-photographic-accessions.md`, `product:trm/2026-08-05-route-intake-topic-classification-design.md`, `product:trm/2026-08-08-video-time-range-keyword-filter-design.md`.
- Primary evidence (the-henry-ford-sorensen-photographic-accessions): ...photographic record of Truman's initial investigation of Willow Run production bottlenecks and tooling controversies. 3. **President Franklin D. Roosevelt Tour (September 18, 1942)**: - **Object ID**: `64.167.435.P.833.77104.9` ([THF93105](https://www.thehenryford.org/collec...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
