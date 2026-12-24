---
title: "RFC: GAP-03--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dynamic-gap-ba9384c9 - Governance Workflow)**"
category: "research"
topic: "rfc-gap-03-open-dev-issues--open-dev-issues-ci-cd-triage-b77d5fc1"
gap_id: "GAP-03--open-dev-issues"
status: "draft"
created_at: "2026-11-30T11:42:32.284Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/2026-08-05-route-intake-topic-classification.md","product:trm/2026-08-07-pdf-ocr-fallback.md","product:trm/Closed-Loop-Gap-Triage-&-RFC-Synthesis.md"]
---

# RFC: GAP-03--open-dev-issues - **Open Dev Issues (CI/CD Triage Buffer) (dynamic-gap-ba9384c9 - Governance Workflow)**

## 1. Problem Statement & Context
(`543b2e2` on branch `feat/openrouter-oxalpha-integration`): Enforces **branch validation**, **commit linting**, **out-of-sync base branch policies**, **dependency compliance**, and **licensing checks** [4].

## 2. Evidence Grounding & Cache Findings
The following canonical knowledge base documents corroborate and resolve this gap:

- **2026-08-05-route-intake-topic-classification** (`product:trm/2026-08-05-route-intake-topic-classification.md`) [matched: open, triage, buffer, branch]:
  > ...]`) syntax for tracking. **Goal:** Build `trm route-intake`, which classifies triaged intake files to a likely vault topic by filename/path keyword matching, reports the result, and (with `--apply`) stages matched files per-topic for a later manual `ingest-dir` pass — all per t...
- **2026-08-07-pdf-ocr-fallback** (`product:trm/2026-08-07-pdf-ocr-fallback.md`) [matched: open, triage, buffer, branch]:
  > ...via the existing Vision OCR endpoint, transparently to `trm ingest --file` and `triage-intake`. **Architecture:** `convertFileToText`'s PDF branch tries `pdf-parse` first (unchanged fast path). On empty text, it falls back: get page count (no render) → render each page to PNG...
- **closed-loop-gap-triage---rfc-synthesis** (`product:trm/Closed-Loop-Gap-Triage-&-RFC-Synthesis.md`) [matched: open, triage, governance, workflow]:
  > <!-- title: "Closed-Loop Gap Triage & RFC Synthesis" status: active owner: chris last-reviewed: 2026-09-26 brand: cic --> # Closed-Loop Gap Triage & RFC Synthesis **Type:** Workflow & Governance Pattern **Domain:** trm | kb-sync | wiki **Status:** Active **Last Update...

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Grounded against 3 canonical knowledge base document(s): `product:trm/2026-08-05-route-intake-topic-classification.md`, `product:trm/2026-08-07-pdf-ocr-fallback.md`, `product:trm/Closed-Loop-Gap-Triage-&-RFC-Synthesis.md`.
- Primary evidence (2026-08-05-route-intake-topic-classification): ...]`) syntax for tracking. **Goal:** Build `trm route-intake`, which classifies triaged intake files to a likely vault topic by filename/path keyword matching, reports the result, and (with `--apply`) stages matched files per-topic for a later manual `ingest-dir` pass — all per t...

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
