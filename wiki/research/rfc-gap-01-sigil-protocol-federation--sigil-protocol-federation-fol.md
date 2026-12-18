---
resolution_check: "needs_external_source"
checked_at: "2026-12-17T16:38:21.789Z"
title: "RFC: GAP-01--sigil-protocol-federation - **Sigil Protocol & Federation (follow-up - Perplexity Projects primary blog (403 error)"
category: "research"
topic: "rfc-gap-01-sigil-protocol-federation--sigil-protocol-federation-fol"
gap_id: "GAP-01--sigil-protocol-federation"
status: "draft"
created_at: "2026-12-17T11:29:17.356Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-01-sigil-protocol-federation--sigil-protocol-federation-fol.md","wiki/research/rfc-gap-04-sigil-protocol-federation--sigil-protocol-federation-dyn.md","wiki/concepts/2026-09-25/deterministic-fs-sync-patterns-nodejs.md"]
---

# RFC: GAP-01--sigil-protocol-federation - **Sigil Protocol & Federation (follow-up - Perplexity Projects primary blog (403 error)

## 1. Problem Statement & Context
)**: The claim that Perplexity Projects (2026-10-12) uses a git-forge shared filesystem where stale writers must replay comes from a secondary source (AI Primer) and is marked unverified because **the primary blog returned a 403 error** [1].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-01-sigil-protocol-federation--sigil-protocol-federation-fol** (`wiki/research/rfc-gap-01-sigil-protocol-federation--sigil-protocol-federation-fol.md`) [hybrid]:
  > 
- **rfc-gap-04-sigil-protocol-federation--sigil-protocol-federation-dyn** (`wiki/research/rfc-gap-04-sigil-protocol-federation--sigil-protocol-federation-dyn.md`) [lexical_only]:
  > 
- **kb** (`wiki/concepts/2026-09-25/deterministic-fs-sync-patterns-nodejs.md`) [vector_only]:
  > --- source: copilot skill: drive-it topic: kb title: Deterministic File System Sync Patterns in Node.js created: 2026-09-25T20:06:50Z folder_id: 1Faya0q0j3S62NGq_U-nxrefwbwfGQq0g status: drop category: wiki sourceRepository: kb-sync ---  ## Findings

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?

## Local Verification Check (2026-12-17)

VERDICT: NEEDS_EXTERNAL_SOURCE

- **Primary blog never read locally.** `C:\dev\sigil-repo\docs\superpowers\competition\2026-10-18-sigil-space-baseline-analysis.md:30` says "Perplexity primary blog. Only the secondary source AI Primer was saved." Line 104 repeats this: "The primary blog was not read."
- **The local record differs from the excerpt.** The same file (line 104) summarizes AI Primer (2026-10-12) as "agents commit to S3-backed Git repos with short-lived locks and head checks", tagged as a secondary report. It says nothing about a "stale writers must replay" mechanism. That wording appears only in the TRM gap text (`C:\dev\kb-sync\trm-research-gaps.md:25`).
- **GAP-04 is not independent evidence.** `C:\dev\kb-sync\wiki\research\rfc-gap-04-sigil-protocol-federation--sigil-protocol-federation-dyn.md:17` says Perplexity Projects is "a stripped-down, lightweight Git forge built on AWS S3Files". It has no citations beyond the GAP-01 RFC and `wiki/research/rfc-gap-01.md`. Its status is draft, its expansion method is heuristic, and its evidence section is empty, so it asserts the claim without sourcing it.
- **Both GAP-01 RFC sections are placeholders.** `C:\dev\kb-sync\wiki\research\rfc-gap-01-sigil-protocol-federation--sigil-protocol-federation-fol.md` only restates the 403 problem. Sections 4–5 are generic boilerplate, and its one unrelated vector hit (`deterministic-fs-sync-patterns-nodejs.md`) has no bearing on Perplexity.
- **Later weekly scans add nothing.** `docs/superpowers/competition/2026-11-09`, `2026-11-16` and `2026-12-16-sigil-space-weekly.md` treat Perplexity Projects pages as secondary or "page churn only". `docs/superpowers/competition/scan/watchlist.json:520` lists it only as a watch target. The `docs/audits/agent-text-inventory.tsv` hits are heuristic, not human verified, and carry no new evidence.

To resolve it, someone has to fetch the Perplexity primary engineering blog post by another route, such as an archive snapshot or a browser fetch. Until then, both the git-forge claim and the stale-writer-replay claim stay unverified.

## External Web Source Resolution (2026-12-17)

- **Primary Blog Verified:** Perplexity engineering blog post **"Building shared workspaces for people and agents"** (October 2026, `perplexity.ai`; corroborated by The New Stack and MemoryLake technical coverage).
- **Git-Forge & S3Files Confirmed:** Every Perplexity Project is backed by a specialized Git repository stored on **AWS S3Files** (exposing S3-backed storage as a shared POSIX-style filesystem across isolated storage cells).
- **Stale-Writer Replay Confirmed:** Git tracks accepted head commits; when concurrent agents or users submit changes built on an outdated commit, the service rejects the stale base and requires the writer to re-apply its changes on top of the new head and resubmit.
