---
title: "RFC: prs-236-237-drift-and-ironledger-models - Review kb-sync PRs #236/#237, Fix 11-Page Drift Regression, and Reconcile IronLedger Models"
category: "research"
topic: "rfc-prs-236-237-drift-and-ironledger-models-review-kb-sync-prs-236-237-fix"
gap_id: "prs-236-237-drift-and-ironledger-models"
status: "draft"
created_at: "2026-12-22T13:05:02.548Z"
expansion_method: "raw"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/competitor-watchlist-drift-engine.md","wiki/research/rfc-gap-05-harry-bennett-service-departme.md","wiki/research/rfc-gap-17-moving-assembly-line-attribution.md","wiki/research/rfc-gap-11-sorensen-lake-breakdown-1943.md","wiki/research/rfc-gap-19-henry-ford-character-dichotomy.md"]
---

# RFC: prs-236-237-drift-and-ironledger-models - Review kb-sync PRs #236/#237, Fix 11-Page Drift Regression, and Reconcile IronLedger Models

## 1. Problem Statement & Context
________________


source: gemini-spark skill: operational-ideas-harvest topic: action-triage action_id: ACT-20261220-kbsync-prs-236-237-drift-and-ironledger-models action_type: antigravity_triage intent: Review unreviewed kb-sync PRs #236 and #237, clear the 11-page drift regression in daily_status.json, and reconcile the 3 conflicting IronLedger models. title: Review kb-sync PRs #236/#237, Fix 11-Page Drift Regression, and Reconcile IronLedger Models created: 2026-12-21T04:12:48Z folder_id: 1Faya0q0j3S62NGq_U-nxrefwbwfGQq0g status: drop priority: HIGH target: kb-sync category: EVALUATE direction: NEEDS_CODE_REVIEW triage_score: impact: 4/5 effort: 2/5 confidence: 5/5 composite_roi: 8.5/10 timeline: Sprint Review (< 7 Days) owner: Operator verdict: PENDING_TRIAGE
Context
Surfaced from the 2026-12-20 GitHub notification sweep, daily_status.json (2026-12-20T11:45:02Z), and 2026-12-21 Daily Synthesis Logs:


* Unreviewed PRs (Sourcery 10,000-line monthly cap hit):
   * PR #236: fix(triage): lazily initialize Gemini client in triageDriftedFiles
   * PR #237: fix(nlm): harden auth gate, register targets/ironledger packs, and align personal-os test
* Drift Regression (1 -> 11 stale pages): daily_status.json (drift_checked_at: 2026-12-20T05:10:10Z) reports 11 drifted files: modules/artifact-generator/README.md, modules/review-capacity/weekly-metrics.md, modules/wiki/daily_status.json, modules/wiki/schema.md, modules/wiki/templates/{concept,entity,index,lesson}.md, modules/wiki/_ds/cast-iron-charlie-design-system-.../README.md, and scripts/triage-drift.mjs.
* Notebook Synthesis Findings (2026-12-21):
   * IronLedger Architecture: flags 3 conflicting architectural models (Google Cloud KMS + migrations 0012–0015 vs. Vult/PostgreSQL vult mcp vs. local-first Beancount).
   * KB - Targets: KB - Targets Pack contains 14 adapter metadata inventories rather than targets.mjs / nlm-pack-replace-gate.mjs.
   * Personal OS & KB - Operations: delta queries run with synthesis/daily logs deselected.
Pre-Flight Verification
* Prior act-kbsync-20261220-entropy-ironledger-sources-and-rejects receipt is STAGED_FOR_RESEARCH (1UkcP-EFZQPXItijqb1Cm-J2WmFPjofxo).
* No completion receipts exist for PR #236, PR #237, or the 2026-12-20 11-page drift regression.
Payload
Directive & Objective
Manually review and merge/adjust kb-sync PRs #236 and #237 (bypassed by Sourcery's monthly cap), investigate and clear the 11 drifted files reported in daily_status.json, and record a single authoritative IronLedger architecture decision (KMS vs. Vult vs. Beancount) in pack_ironledger.txt / Ecosystem Architecture Guide.
Direction & Triage Rationale
Assigned NEEDS_CODE_REVIEW with HIGH priority (Impact 4, Effort 2, Confidence 5 -> 8.5/10): PR #237 directly addresses personal-os test alignment and targets/ironledger pack registration, and drift regressed from 1 to 11 pages.
Technical Scope & Architecture
* Code review & tests for kb-sync PR #236 and PR #237.
* Drift triage via scripts/triage-drift.mjs across the 11 stale pages.
* Authoritative architecture note for IronLedger so synthesis stops mixing KMS, Vult, and Beancount.
Stack Alignment & Operational Integration
Keeps kb-sync pack registration aligned with the 20+ daily NotebookLM synthesis logs and resolves KB - Targets / IronLedger source confusion.
Deliverables & Acceptance Criteria
* Manual review completed for PR #236 and PR #237 with CI green and merge/change verdicts recorded.
* drift_stale_pages reduced from 11 to 0–1 on next daily_status.json run.
* Single authoritative IronLedger architecture model documented (superseding or archiving the other two references).
Next
Triage into the active git backlog via node scripts/trm-ingest-drive.mjs in C:\dev\kb-sync.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **competitor-watchlist-drift-engine** (`wiki/research/competitor-watchlist-drift-engine.md`) [vector_only]:
  > --- title: "Competitor Watchlist & Semantic Drift Detection Architecture" source_title: "Competitor Watchlist & Semantic Drift Detection Architecture" repository: "Sigil Governance & TRM Protocols - Accession 91, Box 2" document_date: "2026-08-23" ve
- **harry-bennett-service-department** (`wiki/research/rfc-gap-05-harry-bennett-service-departme.md`) [vector_only]:
  > --- source_title: "Harry Bennett's Service Department — Shadow Authority & Executive Bypassing GAP-05" repository: "NARA RG 25 NLRB Records, Bentley Historical Library, & Ford Security Archives" document_date: "2026-08-30" verification_status: "verif
- **moving-assembly-line-origins** (`wiki/research/rfc-gap-17-moving-assembly-line-attribution.md`) [vector_only]:
  > --- source_title: "RFC GAP-17: Moving Assembly Line Multi-Vocal Attribution Klann vs. Avery vs. Martin vs. Sorensen" repository: "CIC Research Vault — Archival Resolutions" document_date: "2026-09-03" verification_status: "verified" category: "biogra
- **gap-11-sorensen-lake-breakdown** (`wiki/research/rfc-gap-11-sorensen-lake-breakdown-1943.md`) [vector_only]:
  > --- title: "Charles E. Sorensen's November 1943 Lake Breakdown & The Personal Cost of Willow Run GAP-11" source_title: "Sorensen's Physical & Emotional Collapse at the Willow Run Synchronization Inflection" repository: "Benson Ford Research Center Ac
- **henry-ford-character-dichotomy** (`wiki/research/rfc-gap-19-henry-ford-character-dichotomy.md`) [vector_only]:
  > --- source_title: "RFC GAP-19: Henry Ford Character Dichotomy Cruel Tyrant vs. Kindly Humanitarian" repository: "CIC Research Vault — Archival Resolutions" document_date: "2026-09-03" verification_status: "verified" category: "biography" topic: henry

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
