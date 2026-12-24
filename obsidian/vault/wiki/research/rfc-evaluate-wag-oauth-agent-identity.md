---
title: "RFC: evaluate-wag-oauth-agent-identity - Evaluate Workload Authorization Grant (WAG) OAuth spec for sigil agent identity source_urls:"
category: "research"
topic: "rfc-evaluate-wag-oauth-agent-identity-evaluate-workload-authorizatio"
gap_id: "evaluate-wag-oauth-agent-identity"
status: "draft"
created_at: "2026-12-22T13:05:02.074Z"
expansion_method: "raw"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["wiki/research/rfc-gap-17-moving-assembly-line-attribution.md","wiki/research/whichllm-model-selection-evaluator.md","wiki/research/properties/sorensen-cuban-estate-fcsc.md","wiki/research/under-sourced.md","wiki/research/trm-devops-triage-pipeline.md"]
---

# RFC: evaluate-wag-oauth-agent-identity - Evaluate Workload Authorization Grant (WAG) OAuth spec for sigil agent identity source_urls:

## 1. Problem Statement & Context
________________




id: card-20261210-ai-01 created_at: 2026-12-10T14:10:05Z source: AI News Radar target: sigil category: EVALUATE priority: high title: Evaluate Workload Authorization Grant (WAG) OAuth spec for sigil agent identity source_urls:


* https://claude.com/resources/articles/workload-authorization-grant
* https://workspace.google.com/blog/product-announcements/introducing-the-gemini-agent-and-minis-in-google-workspace


________________


Evaluate Workload Authorization Grant (WAG) OAuth Spec for sigil
Anthropic, Okta, OpenAI, Defakto, and Ping Identity co-authored Workload Authorization Grant (WAG), an OAuth-based open standard for per-agent traceable credentials without shared keys (live in Claude Tag and Managed Agents beta). Google Workspace's Team Minis also enforce per-agent corporate identities with zero default private data access.
Next Steps
* Compare WAG token-exchange and audit-trail claims against sigil connector Bearer/identity registry design.
* Assess whether sigil should emit per-agent sub-tokens for downstream MCP/Observability correlation.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **moving-assembly-line-origins** (`wiki/research/rfc-gap-17-moving-assembly-line-attribution.md`) [vector_only]:
  > --- source_title: "RFC GAP-17: Moving Assembly Line Multi-Vocal Attribution Klann vs. Avery vs. Martin vs. Sorensen" repository: "CIC Research Vault — Archival Resolutions" document_date: "2026-09-03" verification_status: "verified" category: "biogra
- **whichllm-model-selection-evaluator** (`wiki/research/whichllm-model-selection-evaluator.md`) [vector_only]:
  > --- title: "WhichLLM v2.4.0 Model Selection Evaluator Specification" source_title: "WhichLLM v2.4.0 Model Selection Evaluator Specification" repository: "Toolforge & CIC Evaluator Suite" document_date: "2026-08-24" verification_status: "verified" cat
- **sorensen-cuban-estate-fcsc** (`wiki/research/properties/sorensen-cuban-estate-fcsc.md`) [vector_only]:
  > --- title: "Sorensen Cuban Estate & Agricultural Land Nationalization" source_title: "Archival Dossier: Charles E. Sorensen Cuban Land Holdings & INRA Nationalization" repository: "Bentley Historical Library Box 14 & NARA Record Group 59" document_da
- **under-sourced** (`wiki/research/under-sourced.md`) [vector_only]:
  > --- source_title: "Under Sourced — TRM Synthesis" repository: "CIC Research Vault — Live Synthesis" document_date: "2026-09-03" verification_status: "verified" category: "daily" topic: under-sourced status: resolved resolved_by: "rfc-gap-10-clara-for
- **trm-devops-triage** (`wiki/research/trm-devops-triage-pipeline.md`) [vector_only]:
  > --- title: "TRM DevOps Sync & Triage Pipeline Architecture" category: "architecture" topic: "trm-devops-triage" created_at: "2026-08-28T18:25:00Z" tags: "trm", "devops", "triage", "architecture", "notebooklm", "concurrency" ---  # TRM DevOps Sync & T

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
