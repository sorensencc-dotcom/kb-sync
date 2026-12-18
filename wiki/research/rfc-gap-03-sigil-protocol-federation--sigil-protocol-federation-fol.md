---
resolution_check: "needs_external_source"
checked_at: "2026-12-17T16:54:52.602Z"
title: "RFC: GAP-03--sigil-protocol-federation - **Sigil Protocol & Federation (follow-up - Microsoft Teams multi-agent behavior"
category: "research"
topic: "rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-fol"
gap_id: "GAP-03--sigil-protocol-federation"
status: "draft"
created_at: "2026-12-17T11:29:17.227Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-02-sigil-protocol-federation--sigil-protocol-federation-fol.md","wiki/research/rfc-gap-02-sigil-protocol-federation--sigil-protocol-federation-dyn.md","wiki/research/rfc-act-sigil-offline-agent-memory-dreaming-consolidation.md"]
---

# RFC: GAP-03--sigil-protocol-federation - **Sigil Protocol & Federation (follow-up - Microsoft Teams multi-agent behavior

## 1. Problem Statement & Context
)**: The description that Teams requires mentioning each agent in a chat and that agents cannot call each other is sourced from Topedia as **2025 behavior and currently unverified** [2].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-02-sigil-protocol-federation--sigil-protocol-federation-fol** (`wiki/research/rfc-gap-02-sigil-protocol-federation--sigil-protocol-federation-fol.md`) [hybrid]:
  > 
- **rfc-gap-02-sigil-protocol-federation--sigil-protocol-federation-dyn** (`wiki/research/rfc-gap-02-sigil-protocol-federation--sigil-protocol-federation-dyn.md`) [hybrid]:
  > 
- **rfc-act-sigil-offline-agent-memory-dreaming-consolidation-sigil-offline-agent-memory-dre** (`wiki/research/rfc-act-sigil-offline-agent-memory-dreaming-consolidation.md`) [lexical_only]:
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

- No local file verifies the Teams claim that each agent must be @-mentioned and that agents can't call each other. The only hits for the claim are the gap statement itself, in `C:\dev\kb-sync\trm-research-gaps.md:27`, and the draft RFC, in `C:\dev\kb-sync\wiki\research\rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-fol.md`.
- That RFC is a stub. Its evidence section cites only `rfc-gap-02-…-fol.md`, `rfc-gap-02-…-dyn.md` and `rfc-act-sigil-offline-agent-memory-dreaming-consolidation.md`. The retrieved excerpts are empty, and the resolution section is generic boilerplate. Nothing in it cites Topedia.
- A search for "Topedia" across `C:\dev\sigil-repo` and `C:\dev\kb-sync` found no source document. The `kb-sync` search timed out partway, so that result is incomplete. The "[2]" citation in the excerpt has no local referent.
- `C:\dev\sigil-repo\docs\specs\sigil-protocol-spec-v1.0.0-draft.md` mentions Teams only in two places:
  - Line 47 lists "Automatic bidirectional synchronization with Slack or Teams" as a non-goal.
  - Line 750 lists "Slack, Teams, Discord, and other chat bridges" as out of scope.
  - Neither line says anything about Teams multi-agent behavior.
- `docs/superpowers/competition/2026-12-16-sigil-space-weekly.md` has only an unrelated "Nia Teams agent bridge" entry (nia-teams/agent-bridge). It is not Microsoft Teams, so it doesn't verify the claim.
- The claim needs current Microsoft documentation, such as Teams agent/bot chat mention behavior or the Teams AI library docs, plus the original Topedia page.

## External Web Source Resolution (2026-12-17)

- **Topedia Source Confirmed:** Topedia (`topedia.com`) documents that while users can `@mention` multiple individual AI agents (e.g., SharePoint Agents or Copilot Studio agents) in the same Microsoft Teams group chat, channel, or meeting, those agents **cannot directly trigger, call, or `@mention` each other** in a native peer-to-peer loop.
- **Architectural Implication:** Native Teams chat requires a human-in-the-loop `@mention` per agent; autonomous multi-agent delegation requires a custom backend orchestrator (e.g., Microsoft 365 Agents Toolkit, Semantic Kernel, or Copilot Studio backend) behind a single bot endpoint.
