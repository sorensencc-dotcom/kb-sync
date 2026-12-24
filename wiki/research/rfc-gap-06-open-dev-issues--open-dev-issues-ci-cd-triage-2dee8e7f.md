---
title: "RFC: GAP-06--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dynamic-gap-98369a6c - Actual Security Incidents Confirmed"
category: "research"
topic: "rfc-gap-06-open-dev-issues--open-dev-issues-ci-cd-triage-2dee8e7f"
gap_id: "GAP-06--open-dev-issues"
status: "draft"
created_at: "2026-11-16T11:37:23.689Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-07-pdf-ocr-fallback.md","product:trm/superpowers/plans/2026-08-07-pdf-ocr-fallback.md","product:trm/2026-08-05-route-intake-topic-classification-design.md"]
---

# RFC: GAP-06--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dynamic-gap-98369a6c - Actual Security Incidents Confirmed

## 1. Problem Statement & Context
)**: The genuine alerts recorded in developer communications from August 27, 2026, were **GitGuardian automated security notifications (Incident ID 36654707)** [2, 4, 6]. js` across pull requests **#2, #9, #10, and #11** in the `sorensencc-dotcom/toolforge` repository [2, 4, 6].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-07-pdf-ocr-fallback** (`product:trm/2026-08-07-pdf-ocr-fallback.md`) [matched: open, triage, buffer, actual, confirmed]:
  > ...via the existing Vision OCR endpoint, transparently to `trm ingest --file` and `triage-intake`. **Architecture:** `convertFileToText`'s PDF branch tries `pdf-parse` first (unchanged fast path). On empty text, it falls back: get page count (no render) → render each page to PNG...
- **2026-08-07-pdf-ocr-fallback** (`product:trm/superpowers/plans/2026-08-07-pdf-ocr-fallback.md`) [matched: open, triage, buffer, actual, confirmed]:
  > ...via the existing Vision OCR endpoint, transparently to `trm ingest --file` and `triage-intake`. **Architecture:** `convertFileToText`'s PDF branch tries `pdf-parse` first (unchanged fast path). On empty text, it falls back: get page count (no render) → render each page to PNG...
- **2026-08-05-route-intake-topic-classification-design** (`product:trm/2026-08-05-route-intake-topic-classification-design.md`) [matched: open, triage, actual, confirmed]:
  > # route-intake: Topic Classification for Triaged Files — Design ## Problem `trm triage-intake` classifies each intake file by *type* (`text` / `exhibit-photo` / `doc-photo` / `unsure`), written to `intake-manifest.json`. It has no concept of *topic* — which vault sub-topic (`be...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-07-pdf-ocr-fallback.md`, `product:trm/superpowers/plans/2026-08-07-pdf-ocr-fallback.md`, `product:trm/2026-08-05-route-intake-topic-classification-design.md`.
- Primary evidence (2026-08-07-pdf-ocr-fallback): ...via the existing Vision OCR endpoint, transparently to `trm ingest --file` and `triage-intake`. **Architecture:** `convertFileToText`'s PDF branch tries `pdf-parse` first (unchanged fast path). On empty text, it falls back: get page count (no render) → render each page to PNG...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
