---
title: "RFC: GAP-02--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dyn-src-c62a11bd - Disproven Submodule and PAT Hypothesis"
category: "research"
topic: "rfc-gap-02-open-dev-issues--open-dev-issues-ci-cd-triage-fc03081c"
gap_id: "GAP-02--open-dev-issues"
status: "draft"
created_at: "2026-11-30T11:42:32.168Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-05-route-intake-topic-classification.md","product:trm/2026-08-07-pdf-ocr-fallback.md","product:trm/superpowers/plans/2026-08-05-route-intake-topic-classification.md"]
---

# RFC: GAP-02--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dyn-src-c62a11bd - Disproven Submodule and PAT Hypothesis

## 1. Problem Statement & Context
)**: The record explicitly states that there is no diagnostic evidence indicating a failure to pull down private submodules due to insufficient default `GITHUB_TOKEN` permissions [1].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-05-route-intake-topic-classification** (`product:trm/2026-08-05-route-intake-topic-classification.md`) [matched: open, triage, buffer, record]:
  > ...]`) syntax for tracking. **Goal:** Build `trm route-intake`, which classifies triaged intake files to a likely vault topic by filename/path keyword matching, reports the result, and (with `--apply`) stages matched files per-topic for a later manual `ingest-dir` pass — all per t...
- **2026-08-07-pdf-ocr-fallback** (`product:trm/2026-08-07-pdf-ocr-fallback.md`) [matched: open, triage, buffer, record]:
  > ...via the existing Vision OCR endpoint, transparently to `trm ingest --file` and `triage-intake`. **Architecture:** `convertFileToText`'s PDF branch tries `pdf-parse` first (unchanged fast path). On empty text, it falls back: get page count (no render) → render each page to PNG...
- **2026-08-05-route-intake-topic-classification** (`product:trm/superpowers/plans/2026-08-05-route-intake-topic-classification.md`) [matched: open, triage, buffer, record]:
  > ...]`) syntax for tracking. **Goal:** Build `trm route-intake`, which classifies triaged intake files to a likely vault topic by filename/path keyword matching, reports the result, and (with `--apply`) stages matched files per-topic for a later manual `ingest-dir` pass — all per t...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-05-route-intake-topic-classification.md`, `product:trm/2026-08-07-pdf-ocr-fallback.md`, `product:trm/superpowers/plans/2026-08-05-route-intake-topic-classification.md`.
- Primary evidence (2026-08-05-route-intake-topic-classification): ...]`) syntax for tracking. **Goal:** Build `trm route-intake`, which classifies triaged intake files to a likely vault topic by filename/path keyword matching, reports the result, and (with `--apply`) stages matched files per-topic for a later manual `ingest-dir` pass — all per t...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
