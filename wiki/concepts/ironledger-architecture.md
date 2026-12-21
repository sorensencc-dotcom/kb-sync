---
title: IronLedger Architecture (Authoritative)
category: ironledger
status: active
sourceRepository: IronLedger
sourceFile: README.md
last_updated: 2026-12-21
authoritative: true
---

# IronLedger Architecture (Authoritative Reference)

> **Single authoritative architecture model.** Verified directly against `IronLedger/README.md` in `C:\dev\IronLedger`.

## Core Model

IronLedger is a **local-first, single-operator financial OS**:

- **Accounting Authority:** Plain-text **Beancount** ledger (`ledger/`).
- **Disposable Projection:** **SQLite** (`ironledger.db`, `projection.db`), rebuildable from Beancount via `python -m ironledger.cli project`.
- **Runtime:** Python 3.12+ or Docker Compose (`http://127.0.0.1:8000`, configurable via `IRONLEDGER_HOST_PORT`).
- **Safe Mode:** Mutators require `config/safe-mode.json` with `{"enabled": false}`; missing file defaults to safe mode on.
- **Operator Workbench:** Local-first React 19 web UI for visual staging review, rule drift monitoring, Beancount previews, dry-run simulation, and hash-chained meta-ledger auditing.
- **MCP Server:** Built-in zero-dependency read-only MCP server exposing `search`, `balances`, and `projection_status` over `stdio` or loopback Streamable HTTP with Bearer auth.

## Superseded / Conflicting Drafts (Do Not Route Into `pack_ironledger.txt`)

- **Google Cloud KMS + migrations 0012–0015:** Superseded draft; not the local-first Beancount/SQLite architecture in `IronLedger/README.md`.
- **Vult / PostgreSQL `vult mcp`:** Separate/superseded design; not the active `ironledger.cli mcp` server.
