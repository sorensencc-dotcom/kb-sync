---
resolution_check: "needs_external_source"
checked_at: "2026-12-17T16:46:47.476Z"
title: "RFC: GAP-02--sigil-protocol-federation - **Sigil Protocol & Federation (follow-up - Zenzap tool approvals"
category: "research"
topic: "rfc-gap-02-sigil-protocol-federation--sigil-protocol-federation-fol"
gap_id: "GAP-02--sigil-protocol-federation"
status: "draft"
created_at: "2026-12-17T11:29:17.288Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["product:trm/RESEARCH_WORKER_DEPLOYMENT.md","wiki/research/rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-adj.md","wiki/entities/test-watchlist-run.mjs.md"]
---

# RFC: GAP-02--sigil-protocol-federation - **Sigil Protocol & Federation (follow-up - Zenzap tool approvals

## 1. Problem Statement & Context
)**: While workspace admin controls for connecting agents are documented in Zenzap's Docs, the **per-tool "require approval"** feature is noted as coming from search only and remains unverified [1].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **research_worker_deployment** (`product:trm/RESEARCH_WORKER_DEPLOYMENT.md`) [lexical_only]:
  > 
- **rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-adj** (`wiki/research/rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-adj.md`) [vector_only]:
  > --- title: "RFC: GAP-03--sigil-protocol-federation - **Sigil Protocol & Federation adjacent-topics - Communication protocols and orchestration**" category: "research" topic: "rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-adj" gap_id
- **test-watchlist-run-mjs** (`wiki/entities/test-watchlist-run.mjs.md`) [lexical_only]:
  > 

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

- The only local evidence on Zenzap is `docs/superpowers/competition/2026-10-18-sigil-space-baseline-analysis.md:102`. It says the KB page "Set who can add AI agents" is verified (V), and "per-tool approval unconfirmed (U)". So the gap's claim still stands as unverified.
- The watchlist (`docs/superpowers/competition/scan/watchlist.json:477-488`) and `docs/superpowers/competition/scan/tools/fetch.py:29` track only one URL. It is `https://docs.zenzap.co/knowledge-base/ai-agents/set-who-can-add-ai-agents`, which covers admin control over who can add agents, not per-tool approval.
- `docs/superpowers/competition/scan/snapshots/zenzap/` has no files, so no page snapshot exists locally to check for "require approval". A grep for "require approval" and "per-tool" under `docs/superpowers/competition` finds only the baseline line above.
- The weekly scans from 2026-10-26 to 2026-12-16 (`docs/superpowers/competition/2026-*-sigil-space-weekly.md`) report only Zenzap "page churn", "build ids" and "no material change". They say nothing on per-tool approval.
- The gap text is `C:\dev\kb-sync\trm-research-gaps.md:26`, drafted as `C:\dev\kb-sync\wiki\research\rfc-gap-02-sigil-protocol-federation--sigil-protocol-federation-fol.md`. That RFC only restates the gap, so it adds no evidence. The `kb-sync` grep timed out, so it may have missed matches there.
- To resolve it, fetch the live Zenzap docs (`docs.zenzap.co`, AI agents section) and look for a per-tool approval setting.

## External Web Source Resolution (2026-12-17)

- **Zenzap Tool Permission Levels Verified:** Zenzap AI agent documentation (`zenzap.co` / `docs.zenzap.co` AI agent tool permissions) documents three per-tool permission tiers:
  1. **Read-Only:** Agent can search, look up, and summarize without mutating state.
  2. **Require Approval:** Agent prepares writes, status updates, or external communications and pauses for a designated human's manual sign-off before executing.
  3. **Full Action:** Allows approved workflows to run autonomously without per-step prompts.
