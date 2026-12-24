---
title: "RFC: GAP-07--cic-willys-overland - **CIC - Willys-Overland (dynamic-gap-3652d02d - Securing the "Jeep" Brand"
category: "research"
topic: "rfc-gap-07-cic-willys-overland--cic-willys-overland-dynamic-g-e3a50b0f"
gap_id: "GAP-07--cic-willys-overland"
status: "draft"
created_at: "2026-11-18T11:44:35.170Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-05-route-intake-topic-classification-design.md","product:trm/2026-08-05-route-intake-topic-classification.md","product:trm/superpowers/plans/2026-08-05-route-intake-topic-classification.md"]
---

# RFC: GAP-07--cic-willys-overland - **CIC - Willys-Overland (dynamic-gap-3652d02d - Securing the "Jeep" Brand

## 1. Problem Statement & Context
)**: Before stepping down, Frazer had the strategic foresight to secure a patent and trademark rights on the **"Jeep" brand name** for Willys-Overland [1]. While CEO and principal owner **Ward M. Canaday** initially desired a return to conventional passenger cars, securing the brand provided the critical legal asset that established the civilian Jeep line [1].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-05-route-intake-topic-classification-design** (`product:trm/2026-08-05-route-intake-topic-classification-design.md`) [matched: willys, overland, jeep, down]:
  > ...nested across nine loosely-organized subfolders (`Documents/Source Articles`, `Downloads`, `Research Logs`, `Documents/Treatment`, etc.) that don't line up with vault sub-topics at all. There is currently no step between triage and ingest that decides which topic a file's conten...
- **2026-08-05-route-intake-topic-classification** (`product:trm/2026-08-05-route-intake-topic-classification.md`) [matched: willys, overland, jeep, down]:
  > ...() => { const { result, ambiguous } = classifyPath(normalize('intake/dump/Downloads/random.pdf'), config); expect(result).toBeNull(); expect(ambiguous).toBe(false); }); it('resolves helene vs helene-i by longest-keyword precedence', () => { const...
- **2026-08-05-route-intake-topic-classification** (`product:trm/superpowers/plans/2026-08-05-route-intake-topic-classification.md`) [matched: willys, overland, jeep, down]:
  > ...() => { const { result, ambiguous } = classifyPath(normalize('intake/dump/Downloads/random.pdf'), config); expect(result).toBeNull(); expect(ambiguous).toBe(false); }); it('resolves helene vs helene-i by longest-keyword precedence', () => { const...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-05-route-intake-topic-classification-design.md`, `product:trm/2026-08-05-route-intake-topic-classification.md`, `product:trm/superpowers/plans/2026-08-05-route-intake-topic-classification.md`.
- Primary evidence (2026-08-05-route-intake-topic-classification-design): ...nested across nine loosely-organized subfolders (`Documents/Source Articles`, `Downloads`, `Research Logs`, `Documents/Treatment`, etc.) that don't line up with vault sub-topics at all. There is currently no step between triage and ingest that decides which topic a file's conten...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
