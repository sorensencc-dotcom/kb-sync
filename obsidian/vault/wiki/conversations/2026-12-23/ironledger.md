---
title: "Ironledger"
category: "wiki"
status: "active"
created_at: "2026-12-23"
tags:
  - auto-healed
  - wiki
---

# Daily Synthesis Log: IronLedger Architecture — 2026-12-23

| Metadata | Value |
|---|---|
| **Notebook** | IronLedger Architecture (`76e1932c-054a-4520-9e83-5e882dffc938`) |
| **Slug** | `ironledger` |
| **Domain Section** | `software_dev` |
| **Date** | 2026-12-23 |
| **Turn Count** | 2 |
| **Status** | SYNTHESIZED |

## Executive summary
Executed automated chat injection battery for IronLedger Architecture on 2026-12-23. Injected 2 domain-specific inquiries grounded in active registry requirements and primary entity targets.

## Grounded inquiries and model responses

### Turn 1: source-corroboration-d3d817cc-7f5b-4be3-9dbc-199bdb9ea85e
**Question:** In IronLedger Architecture, which claims in the source "IronLedger Architecture Pack" are corroborated or contradicted by the other sources here? Cite each.

**Response excerpt:**
I cannot check which claims are corroborated or contradicted by the other sources because only one source (**"IronLedger Architecture Pack"**) is currently selected for this query. The other three sources (**"Ecosystem Architecture Guide (Current).md"**, **"TRM Research Gaps & Synthesis"**, and **"pack_ironledger.txt"**) and all 59 notes (including **"IronLedger Architecture"**, **"IronLedger MCP Protocol"**, and **"Ledger Systems Compared"**) are currently excluded.

From the single included source, the **IronLedger Architecture** claims available to compare once the other sources are selected are:
* **Core Model:** IronLedger is a local-first, single-operator financial OS verified against `IronLedger/README.md` [1].
* **Accounting Authority & Projection:** Plain-text **Beancount** (`ledger/`) is the accounting authority, while **SQLite** (`ironledger.db`, `projection.db`) serves as a disposable projection rebuildable via `python -m ironledger.cli project` [1].
* **Runtime & Safe Mode:** Runs on Python 3.12+ or Docker Compose (`http://127.0.0.1:8000`, configurable via `IRONLEDGER_HOST_PORT`), and mutators require `config/safe-mode.json` with `{"enabled": false}` (defaulting to safe mode on if missing) [1].
* **Operator Workbench & MCP Server:** Features a local-first React 19 web UI (staging review, rule drift monitoring, Beancount previews, dry-run simulation, hash-chained meta-ledger auditing) and a built-in, zero-dependency read-only MCP server exposing `search`, `balances`, and `projection_status` over stdio or loopback Streamable HTTP with Bearer auth [1].
* **Superseded Designs:** Explicitly marks **Google Cloud KMS + migrations 0012–0015** and **Vult / PostgreSQL `vult mcp`** as superseded or conflicting drafts [2].

If you select the other sources or notes in your notebook and ask again, I can cross-check each of these claims against them.

### Turn 2: source-provenance-d3d817cc-7f5b-4be3-9dbc-199bdb9ea85e
**Question:** For IronLedger Architecture, what dates, authors, and primary records does the source "IronLedger Architecture Pack" rest on, and which remain unverified?

**Response excerpt:**
The **"IronLedger Architecture Pack"** rests on the following dates, authorship details, and records:

### Dates
* **2026-12-21:** The `last_updated` date recorded in the metadata for `wiki/concepts/ironledger-architecture.md` [1].
* **2026-12-22T03:45:37.984Z:** The `COMPILED AT` timestamp for the thematic knowledge pack itself [1].

### Authors
* **None stated:** No individual authors, contributors, maintainers, or organizations are named anywhere in the source [1-3].

### Primary Records
* **Included file:** The pack contains a single file (`FILE COUNT: 1`), `wiki/concepts/ironledger-architecture.md`, which is marked `status: active` and `authoritative: true` [1].
* **Cited upstream record:** The wiki file's metadata points to `sourceRepository: IronLedger` and `sourceFile: README.md` [1], and its text states that the model was **"Verified directly against IronLedger/README.md in C:\dev\IronLedger"** [2].
* **Referenced system artifacts:** The architecture description cites repository and runtime paths including `ledger/`, `ironledger.db`, `projection.db`, `config/safe-mode.json`, and `ironledger.cli` [2, 3]. It also notes two excluded, superseded drafts: **Google Cloud KMS + migrations 0012–0015** and **Vult / PostgreSQL `vult mcp`** [3].

### What Remains Unverified
* **Authorship:** Who authored `wiki/concepts/ironledger-architecture.md` or `IronLedger/README.md` is completely unverified in this source [1-3].
* **Raw upstream text and fact registry:** The pack lists `FACT_REGISTRY_COUNT: 0` and includes only the synthesized wiki file [1]—the raw `IronLedger/README.md` file itself (along with `ledger/`, `config/safe-mode.json`, and the superseded draft files) is not included in the pack for direct verification [1-3].
* **Underlying record dates:** Aside from the pack compilation timestamp and the wiki file's `last_updated` date [1], there are no dates for when `IronLedger/README.md` was created or last modified, nor when the superseded drafts were written or retired [1-3].

🔍 If you'd like to cross-check these details against your other notebook sources (such as the Ecosystem Architecture Guide or your Daily Synthesis Logs), you can enable them in your source list and we can compare them.
