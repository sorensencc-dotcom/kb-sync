---
title: "RFC: GAP-09--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (dynamic-gap-6e27d0ba - Grenades & Rifle Bombers"
category: "research"
topic: "rfc-gap-09-imperial-war-museum-exhibits--imperial-war-museum-exhibits"
gap_id: "GAP-09--imperial-war-museum-exhibits"
status: "draft"
created_at: "2026-12-22T11:03:54.561Z"
expansion_method: "heuristic"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/raf-museum-gap-02-06-primary-archive-records.md","product:trm/2026-08-02-intake-triage-manifest-design.md","wiki/research/ford-werke-sorensen-research-log-forced-labor.md"]
---

# RFC: GAP-09--imperial-war-museum-exhibits - **Imperial War Museum Exhibits (dynamic-gap-6e27d0ba - Grenades & Rifle Bombers

## 1. Problem Statement & Context
)**: "Rifle bombers" fired grenades (either using a rod inserted into the rifle barrel or a cup discharger fitted to a Lee-Enfield rifle) to shower enemy machine-gunners [1]. Meanwhile, expert "bombers" wearing cotton grenade aprons worked their way within throwing distance to blast along enemy trenches [1].

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **raf-museum-gap-02-06-primary-archive-records** (`wiki/research/raf-museum-gap-02-06-primary-archive-records.md`) [lexical_only]:
  > 
- **2026-08-02-intake-triage-manifest-design** (`product:trm/2026-08-02-intake-triage-manifest-design.md`) [vector_only]:
  > # Intake Triage Manifest — Design  Date: 2026-08-02 Status: Approved brainstorming; implementation plan refined the vision-classifier section below — see `docs/superpowers/plans/2026-08-02-intake-triage-manifest.md`. Refinement: instead of a new `/ap
- **ford-werke-sorensen-research-log-forced-labor** (`wiki/research/ford-werke-sorensen-research-log-forced-labor.md`) [lexical_only]:
  > 

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
