---
title: "RFC: act-kbsync-20261220-entropy-ironledger-sources-and-rejects - Remediate NotebookLM Audit Failures, Excluded Sources, and Outbox Rejections (2026-12-20)"
category: "research"
topic: "rfc-act-kbsync-20261220-entropy-ironledger-sources-and-rejects-remediate-notebooklm-audit-fai"
gap_id: "act-kbsync-20261220-entropy-ironledger-sources-and-rejects"
status: "draft"
created_at: "2026-12-22T13:05:02.720Z"
expansion_method: "raw"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/sorensen-monday-keelhauling-gap-03.md","wiki/research/rfc-gap-05-harry-bennett-service-departme.md","wiki/research/rfc-gap-11-sorensen-lake-breakdown-1943.md","wiki/research/rfc-gap-17-moving-assembly-line-attribution.md","wiki/research/rfc-gap-09-aluminum-coffin-scrap-legend.md"]
---

# RFC: act-kbsync-20261220-entropy-ironledger-sources-and-rejects - Remediate NotebookLM Audit Failures, Excluded Sources, and Outbox Rejections (2026-12-20)

## 1. Problem Statement & Context
________________


id: act-kbsync-20261220-entropy-ironledger-sources-and-rejects source: daily_nlm_briefing_scheduler action_type: antigravity_triage target_repo: kb-sync repo: kb-sync priority: HIGH status: pending created_at: "2026-12-20T11:52:40-05:00" intent: "Remediate KB - Targets entropy loop, frozen pack_modules.txt, excluded IronLedger Architecture sources, and 2 rejected outbox cards missing acceptance criteria"
Remediate NotebookLM Audit Failures, Excluded Sources, and Outbox Rejections (2026-12-20)
Context
Daily intelligence audit on 2026-12-20 confirmed recovery from 0/21 synthesis logs on 2026-12-19 to 42 synthesis logs across 36 unique notebooks (01:14Z–02:05Z). However, four fail-closed triggers require remediation in kb-sync:


1. KB - Targets repeated-question entropy loop (74 turns): The notebook continues to loop on modules/obsidian/synthesize-wiki.ts, which is missing from notebook sources.
2. KB - Modules frozen pack (pack_modules.txt): Still frozen at 2026-10-05 and missing from THEMATIC_PACK_MAP (not retired).
3. IronLedger Architecture excluded sources: Query on 2026-12-20 saw only Fidelity IPO window and Vult 0.5.1 sources, excluding core IronLedger architecture docs.
4. Two newly rejected outbox receipts (2026-12-20T15:42Z–15:43Z): Both failed intake with "No real acceptance criteria present":
   * receipt-act-20261220-01-anthropic-pretraining-fallback-rejected.md
   * receipt-act-20261220-02-parallel-agent-cache-budget-rejected.md
5. Additional pipeline signals: trm-notebooklm-mine-20261219-060117.log exited with code 1 (5,422s); kb-sync drift check reports 11 stale pages; Morning Ingestion Dashboard observed an empty workspace on one turn; PR #235 (8 Sourcery issues) and PR #234 (6 Sourcery issues, including failed writes advancing last_mined) have blocking findings.
Acceptance Criteria
* KB - Targets question-generation / chat-injection query stops looping on modules/obsidian/synthesize-wiki.ts (either the source is synced into the notebook or the ungrounded question is suppressed via deduplication/entropy gate), verified by the next synthesis run showing 0 repeated unanswered turns for that path.
* pack_modules.txt is either explicitly registered in THEMATIC_PACK_MAP and refreshed past 2026-10-05, or formally retired and removed from active pack audit checks in kb-sync, with unit tests passing.
* IronLedger Architecture notebook pack includes core IronLedger architecture sources (not solely Fidelity IPO / Vult 0.5.1 files), verified by checking the uploaded pack manifest / source list.
* Outbox card generator / upstream triage emitters enforce a non-empty ## Acceptance Criteria block (with at least one - [ ] item) before writing to TRM-Research/mobile-inbox, preventing repeats of the act-20261220-01 and act-20261220-02 rejections.
* Fix blocking Sourcery review findings on kb-sync PR #234 (prevent failed synthesis writes from advancing last_mined) and PR #235 (personal-os utilities test failure).
* Verify the next trm-notebooklm-mine run exits with code 0 and confirm daily_status.json drift stale page count trends down from 11.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **sorensen-monday-keelhauling** (`wiki/research/sorensen-monday-keelhauling-gap-03.md`) [vector_only]:
  > --- source_title: "Sorensen Monday Keelhauling Meetings — Archival Resolution GAP-03" repository: "Benson Ford Research Center & Bentley Historical Library" document_date: "2026-09-02" verification_status: "verified" category: "research" topic: soren
- **harry-bennett-service-department** (`wiki/research/rfc-gap-05-harry-bennett-service-departme.md`) [vector_only]:
  > --- source_title: "Harry Bennett's Service Department — Shadow Authority & Executive Bypassing GAP-05" repository: "NARA RG 25 NLRB Records, Bentley Historical Library, & Ford Security Archives" document_date: "2026-08-30" verification_status: "verif
- **gap-11-sorensen-lake-breakdown** (`wiki/research/rfc-gap-11-sorensen-lake-breakdown-1943.md`) [vector_only]:
  > --- title: "Charles E. Sorensen's November 1943 Lake Breakdown & The Personal Cost of Willow Run GAP-11" source_title: "Sorensen's Physical & Emotional Collapse at the Willow Run Synchronization Inflection" repository: "Benson Ford Research Center Ac
- **moving-assembly-line-origins** (`wiki/research/rfc-gap-17-moving-assembly-line-attribution.md`) [vector_only]:
  > --- source_title: "RFC GAP-17: Moving Assembly Line Multi-Vocal Attribution Klann vs. Avery vs. Martin vs. Sorensen" repository: "CIC Research Vault — Archival Resolutions" document_date: "2026-09-03" verification_status: "verified" category: "biogra
- **gap-09-aluminum-coffin-legend** (`wiki/research/rfc-gap-09-aluminum-coffin-scrap-legend.md`) [vector_only]:
  > --- title: "Debunking the 'South American Aluminum Coffin' Scrapping Legend GAP-09" source_title: "Wartime Non-Ferrous Scrap Allocations & Aircraft Metallurgy Standards" repository: "War Production Board Records NARA RG 179 & Benson Ford Research Cen

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
