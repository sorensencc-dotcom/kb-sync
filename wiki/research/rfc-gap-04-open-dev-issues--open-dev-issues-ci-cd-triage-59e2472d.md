---
title: "RFC: GAP-04--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dynamic-gap-ba9384c9 - Toolforge Release Workflow)**"
category: "research"
topic: "rfc-gap-04-open-dev-issues--open-dev-issues-ci-cd-triage-59e2472d"
gap_id: "GAP-04--open-dev-issues"
status: "draft"
created_at: "2026-11-30T11:42:32.402Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-05-route-intake-topic-classification.md","product:trm/2026-08-07-pdf-ocr-fallback-design.md","product:trm/superpowers/plans/2026-08-05-route-intake-topic-classification.md"]
---

# RFC: GAP-04--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dynamic-gap-ba9384c9 - Toolforge Release Workflow)**

## 1. Problem Statement & Context
(`0825b92` on branch `main`): Manages **artifact generation**, **changelog calculation**, **version bumping**, and **package publishing** [4].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-05-route-intake-topic-classification** (`product:trm/2026-08-05-route-intake-topic-classification.md`) [matched: open, triage, buffer, release]:
  > ...]`) syntax for tracking. **Goal:** Build `trm route-intake`, which classifies triaged intake files to a likely vault topic by filename/path keyword matching, reports the result, and (with `--apply`) stages matched files per-topic for a later manual `ingest-dir` pass — all per t...
- **2026-08-07-pdf-ocr-fallback-design** (`product:trm/2026-08-07-pdf-ocr-fallback-design.md`) [matched: open, triage, buffer, release]:
  > ...bp) in `ingestDir.ts`. It has no PDF input path — it only accepts single-image buffers. Neither existing system covers scanned PDFs. This design adds the missing link: render PDF pages to images, run each through the existing OCR endpoint. ## Goals - `convertFileToTex...
- **2026-08-05-route-intake-topic-classification** (`product:trm/superpowers/plans/2026-08-05-route-intake-topic-classification.md`) [matched: open, triage, buffer, release]:
  > ...]`) syntax for tracking. **Goal:** Build `trm route-intake`, which classifies triaged intake files to a likely vault topic by filename/path keyword matching, reports the result, and (with `--apply`) stages matched files per-topic for a later manual `ingest-dir` pass — all per t...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-05-route-intake-topic-classification.md`, `product:trm/2026-08-07-pdf-ocr-fallback-design.md`, `product:trm/superpowers/plans/2026-08-05-route-intake-topic-classification.md`.
- Primary evidence (2026-08-05-route-intake-topic-classification): ...]`) syntax for tracking. **Goal:** Build `trm route-intake`, which classifies triaged intake files to a likely vault topic by filename/path keyword matching, reports the result, and (with `--apply`) stages matched files per-topic for a later manual `ingest-dir` pass — all per t...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
