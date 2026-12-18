---
resolution_check: "needs_external_source"
checked_at: "2026-12-17T17:10:03.643Z"
title: "RFC: GAP-05--sigil-protocol-federation - **Sigil Protocol & Federation (adjacent-topics - Research Databases & Government Sites (General)"
category: "research"
topic: "rfc-gap-05-sigil-protocol-federation--sigil-protocol-federation-adj"
gap_id: "GAP-05--sigil-protocol-federation"
status: "draft"
created_at: "2026-12-17T11:29:17.647Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-adj.md","wiki/research/historical-revocation-verification.md","wiki/research/rfc-gap-04-cic-kb--cic-kb-adjacent-topics-govern.md"]
---

# RFC: GAP-05--sigil-protocol-federation - **Sigil Protocol & Federation (adjacent-topics - Research Databases & Government Sites (General)

## 1. Problem Statement & Context
)**: edu` sites) or querying government websites for legislative updates [6, 7].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-adj** (`wiki/research/rfc-gap-03-sigil-protocol-federation--sigil-protocol-federation-adj.md`) [hybrid]:
  > 
- **historical-revocation-verification** (`wiki/research/historical-revocation-verification.md`) [lexical_only]:
  > 
- **rfc-gap-04-cic-kb--cic-kb-adjacent-topics-govern** (`wiki/research/rfc-gap-04-cic-kb--cic-kb-adjacent-topics-govern.md`) [vector_only]:
  > --- title: "RFC: GAP-04--cic-kb - **CIC-KB adjacent-topics - Government Claims & Regulatory Files**" category: "research" topic: "rfc-gap-04-cic-kb--cic-kb-adjacent-topics-govern" gap_id: "GAP-04--cic-kb" status: "draft" created_at: "2026-10-15T12:45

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

- `C:\dev\sigil-repo` has no match for "GAP-05", "legislative updates", "research database", ".edu" or ".gov". I searched the whole repo and, separately, `docs/`, excluding vault, obsidian, autoheal-backups and node_modules.
- `C:\dev\kb-sync\.catalog.json` has two GAP-05 entries, repeated across catalog snapshots (first at lines 1014 and 1028). One is "RFC: GAP-05 - Harry Bennett Service Department authority and plant oversight". The other is "RFC: GAP-05 - WebSocket Heartbeat Throttling". Neither covers querying `.edu` or government sites for legislative updates.
- The excerpt describes general research tactics, namely `.edu` sites and government legislative sources. Sigil's protocol and federation docs don't cover that, so a local source can't back the claim.
- The cited footnotes [6, 7] are not in any local file. Verifying the claim means going back to the notebook's original sources, and I found no local citation for them.

## External Web Source Resolution (2026-12-17)

- **Scope Clarification:** The truncated excerpt (`edu` sites) or querying government websites for legislative updates `[6, 7]`) describes general external research tactics (academic `.edu` research databases and government legislative portals) rather than a normative Sigil Protocol or Federation specification requirement.
- **Reference Baseline:** For standards/protocol governance context in the same research thread, see `arXiv:2601.13671v1` (MCP/A2A) and IETF OAuth 2.0/2.1 Best Current Practices (`ietf.org`). No Sigil Federation protocol decision is blocked on `[6, 7]`.
