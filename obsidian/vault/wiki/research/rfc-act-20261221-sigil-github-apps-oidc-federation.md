---
title: "RFC: ACT-20261221-sigil-github-apps-oidc-federation - Re-Queue Sigil CI Hardening: GitHub Apps OIDC Workload Federation"
category: "research"
topic: "rfc-act-20261221-sigil-github-apps-oidc-federation-re-queue-sigil-ci-hardening-gi"
gap_id: "ACT-20261221-sigil-github-apps-oidc-federation"
status: "draft"
created_at: "2026-12-22T13:05:02.620Z"
expansion_method: "raw"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/trm-devops-triage-pipeline.md","wiki/research/rfc-gap-02--cic-daily-research-adjacent-t.md","wiki/research/open-contradictions.md","wiki/research/properties/moa-bay-mining-concession.md","wiki/research/cuban-seizures-and-retired-assets-overview.md"]
---

# RFC: ACT-20261221-sigil-github-apps-oidc-federation - Re-Queue Sigil CI Hardening: GitHub Apps OIDC Workload Federation

## 1. Problem Statement & Context
## Context
Original card `act-20261221-03-github-apps-oidc-federation` (`2026-12-21T15:18:54Z`) was **REJECTED** in `TRM-Research/mobile-outbox` with `No real acceptance criteria present`.


Source from [2026-12-21 AI Strategic Text Ledger](https://docs.google.com/document/d/1HzeMtL0ODfX6rcF-8ppKRcB5Mpo1DUyQ1S7ntJT7osM/edit?usp=drivesdk&ouid=108918430137219217175) and [GitHub Apps Workload Federation](https://blog.github.com/changelog/2026-12-18-github-apps-now-trust-actions-workflows-as-credentials/):
- Replace long-lived GitHub App private keys in GitHub Actions workflows with `actions/create-github-app-token` v3.5.0+ (`id-token: write`, omitting `private-key`).
- Respect the **10-policy-per-app cap** (1 repo, 1 workflow file, 1 branch per trust policy).


## Pre-Flight Verification
- Original card was rejected before triage (`receipt-act-20261221-03-github-apps-oidc-federation-rejected.md`).
- Re-issued as raw `text/plain` markdown with concrete acceptance criteria.


## Payload
### Directive & Objective
Inventory GitHub App private-key usage across `sigil` Actions workflows and migrate eligible workflows to OIDC workload federation under the 10-policy-per-app constraint.


### Direction & Triage Rationale
`HIGH` (`FEASIBILITY_SPIKE`, `antigravity_triage`, `composite_roi: 8.0/10`) — eliminates long-lived secret rotation overhead and reduces CI secret-leak surface area.


### Technical Scope & Architecture
- `sorensencc-dotcom/sigil` `.github/workflows/` using `actions/create-github-app-token` or GitHub App private key secrets
- Trust policy allocation within the 10-policy-per-app cap


### Stack Alignment & Operational Integration
Complements Sigil's existing `Secret scan` job in `Sigil CI & Quality Gates`.


### Deliverables & Acceptance Criteria
- [ ] Inventory every `sigil` workflow currently reading a GitHub App private key secret and verify total count is within the 10-policy-per-app cap.
- [ ] Document the exact OIDC trust policy mapping (repo, workflow file, branch) for each eligible workflow.
- [ ] Migrate one pilot workflow to `actions/create-github-app-token` v3.5.0+ with `id-token: write` and no `private-key`, confirming a green CI run.
- [ ] Record whether remaining long-lived private key secrets can be deprecated and deleted from repository settings.


## Next
Triage into the active git backlog via node scripts/trm-ingest-drive.mjs in C:\dev\kb-sync.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **trm-devops-triage** (`wiki/research/trm-devops-triage-pipeline.md`) [vector_only]:
  > --- title: "TRM DevOps Sync & Triage Pipeline Architecture" category: "architecture" topic: "trm-devops-triage" created_at: "2026-08-28T18:25:00Z" tags: "trm", "devops", "triage", "architecture", "notebooklm", "concurrency" ---  # TRM DevOps Sync & T
- **al-toy-jeep-day-1945** (`wiki/research/rfc-gap-02--cic-daily-research-adjacent-t.md`) [vector_only]:
  > --- source_title: "The Al-Toy Jeep Day Banquet 1945 — Industrial Launch & Promotional Lore GAP-02" repository: "Willys-Overland Archival Collection & Commercial Marketing Records" document_date: "2026-08-30" verification_status: "verified" category:
- **open-contradictions** (`wiki/research/open-contradictions.md`) [vector_only]:
  > --- source_title: "Open Contradictions — TRM Synthesis" repository: "CIC Research Vault — Live Synthesis" document_date: "2026-08-30" verification_status: "verified" category: "daily" topic: open-contradictions status: resolved resolved_by: "willow-r
- **moa-bay-mining-concession** (`wiki/research/properties/moa-bay-mining-concession.md`) [vector_only]:
  > # Property Profile: Moa Bay Mining Concession  ## Core Metadata - **Parcel/Asset Name:** Moa Bay Mining Concession - **Corporate Parent:** Freeport Sulphur Company - **Location / Province:** Oriente - **Area:** N/A - **Seizure Decree:** Law 851 - **F
- **cuban-seizures-overview** (`wiki/research/cuban-seizures-and-retired-assets-overview.md`) [vector_only]:
  > --- source_title: "CIC Cuban Seizures & Retired Assets Operational Dossier" repository: "FCSC Foreign Claims Settlement Commission & NARA Records" document_date: "2026-08-29" verification_status: "verified" category: "cuban-seizures" topic: "cuban-se

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
