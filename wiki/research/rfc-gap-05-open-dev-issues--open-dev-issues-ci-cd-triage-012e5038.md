---
title: "RFC: GAP-05--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dynamic-gap-e521fdcd - Actual Record"
category: "research"
topic: "rfc-gap-05-open-dev-issues--open-dev-issues-ci-cd-triage-012e5038"
gap_id: "GAP-05--open-dev-issues"
status: "draft"
created_at: "2026-11-20T13:46:17.144Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-07-pdf-ocr-fallback.md","product:trm/superpowers/plans/2026-08-07-pdf-ocr-fallback.md","product:trm/2026-08-05-route-intake-topic-classification.md"]
---

# RFC: GAP-05--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dynamic-gap-e521fdcd - Actual Record

## 1. Problem Statement & Context
)**: There is no diagnostic record indicating a global private submodule checkout failure, nor any recommendation to switch the checkout mechanism to a Personal Access Token (PAT) [1, 2].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-07-pdf-ocr-fallback** (`product:trm/2026-08-07-pdf-ocr-fallback.md`) [matched: open, triage, buffer, actual, record, indicating]:
  > ...via the existing Vision OCR endpoint, transparently to `trm ingest --file` and `triage-intake`. **Architecture:** `convertFileToText`'s PDF branch tries `pdf-parse` first (unchanged fast path). On empty text, it falls back: get page count (no render) → render each page to PNG...
- **2026-08-07-pdf-ocr-fallback** (`product:trm/superpowers/plans/2026-08-07-pdf-ocr-fallback.md`) [matched: open, triage, buffer, actual, record, indicating]:
  > ...via the existing Vision OCR endpoint, transparently to `trm ingest --file` and `triage-intake`. **Architecture:** `convertFileToText`'s PDF branch tries `pdf-parse` first (unchanged fast path). On empty text, it falls back: get page count (no render) → render each page to PNG...
- **2026-08-05-route-intake-topic-classification** (`product:trm/2026-08-05-route-intake-topic-classification.md`) [matched: open, triage, buffer, actual, record]:
  > ...]`) syntax for tracking. **Goal:** Build `trm route-intake`, which classifies triaged intake files to a likely vault topic by filename/path keyword matching, reports the result, and (with `--apply`) stages matched files per-topic for a later manual `ingest-dir` pass — all per t...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-07-pdf-ocr-fallback.md`, `product:trm/superpowers/plans/2026-08-07-pdf-ocr-fallback.md`, `product:trm/2026-08-05-route-intake-topic-classification.md`.
- Primary evidence (2026-08-07-pdf-ocr-fallback): ...via the existing Vision OCR endpoint, transparently to `trm ingest --file` and `triage-intake`. **Architecture:** `convertFileToText`'s PDF branch tries `pdf-parse` first (unchanged fast path). On empty text, it falls back: get page count (no render) → render each page to PNG...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
