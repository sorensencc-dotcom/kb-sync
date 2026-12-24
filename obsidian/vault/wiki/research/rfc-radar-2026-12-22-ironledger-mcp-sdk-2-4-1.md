---
title: "RFC: radar-2026-12-22-ironledger-mcp-sdk-2-4-1 - Upgrade ironledger mcp dependency from 2.3.0 to 2.4.1"
category: "research"
topic: "rfc-radar-2026-12-22-ironledger-mcp-sdk-2-4-1-upgrade-ironledger-mcp-depende"
gap_id: "radar-2026-12-22-ironledger-mcp-sdk-2-4-1"
status: "draft"
created_at: "2026-12-22T13:05:02.737Z"
expansion_method: "raw"
retrieval_mode: "hybrid-rrf"
ast_grounded_symbols: []
citations: ["_kb-sync-staging/trm/directives/GAP-03_monday_keelhauling_directive.json","wiki/research/rfc-gap-21-clara-ford-succession-gillespie-gambit.md","wiki/research/rfc-gap-18-edsel-sorensen-protector-vs-frustrator.md","_kb-sync-staging/trm/directives/GAP-02_cesor_farms_flying_cow_directive.json","wiki/research/rfc-gap-05-harry-bennett-service-departme.md"]
---

# RFC: radar-2026-12-22-ironledger-mcp-sdk-2-4-1 - Upgrade ironledger mcp dependency from 2.3.0 to 2.4.1

## 1. Problem Statement & Context
# Upgrade ironledger mcp dependency from 2.3.0 to 2.4.1

Target Repo: ironledger
Priority: P2

## Context
- `C:\dev\ironledger\pyproject.toml` pins `mcp==2.3.0`, and `src/ironledger/mcp/loopback.py` serves `MCPServer("ironledger", middleware=[IdempotencyMiddleware(...)]).streamable_http_app(stateless_http=True, host=host)` over Uvicorn.
- `modelcontextprotocol/python-sdk` `v2.4.1` (released `2026-12-21`, following `v2.4.0` on `2026-12-18`) switches `2026-07-28` Streamable HTTP body decoding to `pydantic_core.from_json()` (`#4170`, rejecting overly nested JSON before Pydantic model validation runs while preserving `recover_request_id()` on `PARSE_ERROR`), bounds `ElicitResult.content` multi-select lists (`max_length=1000`, `#4173`), disables Rich keyword regex highlighting while truncating log messages to 4,096 characters (`#4166`), and includes `v2.4.0` duplicate `Host` (`421`)/`Origin` (`403`) hardening plus dedicated transport `MCPError` subclasses.
- Primary release notes: https://github.com/modelcontextprotocol/python-sdk/releases

## Acceptance Criteria
1. Update `mcp==2.3.0` to `mcp==2.4.1` in `C:\dev\ironledger\pyproject.toml` and verify lockfile sync (`uv.lock` / `requirements.lock`) if `mcp` should be tracked there.
2. Verify `src/ironledger/mcp/loopback.py` (`MCPServer`, `streamable_http_app(stateless_http=True, host=host)`) and `src/ironledger/mcp/idempotency.py` (`MCPError`, `IdempotencyMiddleware`) remain compatible with `mcp==2.4.1` (including any middleware or `Host`/`Origin` header handling changes).
3. Run `pytest tests/test_mcp_*.py` against the updated environment and confirm all MCP tests pass.

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via hybrid-rrf search:

- **gap-03_monday_keelhauling_directive** (`_kb-sync-staging/trm/directives/GAP-03_monday_keelhauling_directive.json`) [vector_only]:
  > {   "$schema": "https://json-schema.org/draft/2020-12/schema",   "batch_id": "batch-2026-08-30-gap-03-keelhauling",   "task_id": "TASK-HISTORICAL-GAP-03",   "focus_domain": "cast-iron-charlie-research-logs",   "triage_metadata": {     "gap_id": "GAP-
- **clara-ford-succession-gillespie-gambit** (`wiki/research/rfc-gap-21-clara-ford-succession-gillespie-gambit.md`) [vector_only]:
  > --- source_title: "RFC GAP-21: Clara Ford Succession Maneuvers & The Gillespie Gambit" repository: "CIC Research Vault — Archival Resolutions" document_date: "2026-09-03" verification_status: "verified" category: "biography" topic: clara-ford-success
- **edsel-sorensen-dynamics** (`wiki/research/rfc-gap-18-edsel-sorensen-protector-vs-frustrator.md`) [vector_only]:
  > --- source_title: "RFC GAP-18: Edsel Ford vs. Charles Sorensen Relationship Dynamics Protector vs. Frustrator" repository: "CIC Research Vault — Archival Resolutions" document_date: "2026-09-03" verification_status: "verified" category: "biography" t
- **gap-02_cesor_farms_flying_cow_directive** (`_kb-sync-staging/trm/directives/GAP-02_cesor_farms_flying_cow_directive.json`) [vector_only]:
  > {   "$schema": "https://json-schema.org/draft/2020-12/schema",   "batch_id": "batch-2026-08-30-gap-02-flying-cow",   "task_id": "TASK-HISTORICAL-GAP-02",   "focus_domain": "cesor-farms-willow-run-cargo",   "triage_metadata": {     "gap_id": "GAP-02",
- **harry-bennett-service-department** (`wiki/research/rfc-gap-05-harry-bennett-service-departme.md`) [vector_only]:
  > --- source_title: "Harry Bennett's Service Department — Shadow Authority & Executive Bypassing GAP-05" repository: "NARA RG 25 NLRB Records, Bentley Historical Library, & Ford Security Archives" document_date: "2026-08-30" verification_status: "verif

### 3. AST Call-Graph & Blast Radius Analysis
*No static call-graph symbols detected in target codebase for this item.*

## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
