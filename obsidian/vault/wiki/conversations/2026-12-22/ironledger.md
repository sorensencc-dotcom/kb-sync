---
title: "Ironledger"
category: "wiki"
status: "active"
created_at: "2026-12-22"
tags:
  - auto-healed
  - wiki
---

# Daily Synthesis Log: IronLedger Architecture — 2026-12-22

| Metadata | Value |
|---|---|
| **Notebook** | IronLedger Architecture (`76e1932c-054a-4520-9e83-5e882dffc938`) |
| **Slug** | `ironledger` |
| **Domain Section** | `software_dev` |
| **Date** | 2026-12-22 |
| **Turn Count** | 1 |
| **Status** | SYNTHESIZED |

## Executive summary
Executed automated chat injection battery for IronLedger Architecture on 2026-12-22. Injected 1 domain-specific inquiries grounded in active registry requirements and primary entity targets.

## Grounded inquiries and model responses

### Turn 1: delta-2026-12-22
**Question:** As of 2026-12-22, what in IronLedger Architecture is new, changed, or newly contradicted since the previous review? Cite the sources.

**Response excerpt:**
As of **2026-12-21** (the most recent update in your sources), **pack_ironledger.txt** introduces a newly codified, authoritative architecture reference for IronLedger that resolves earlier research gaps and explicitly supersedes two prior designs [1-3].

### 1. What Is New (Authoritative Reference)
Compiled on **2026-12-21** and verified directly against `IronLedger/README.md` in `C:\dev\IronLedger`, **pack_ironledger.txt** establishes a **single authoritative architecture model** (`status: active`, `authoritative: true`) [1, 2]:
* **Local-First, Single-Operator Financial OS:** Uses a plain-text **Beancount** ledger (`ledger/`) as the sole accounting authority [2].
* **Disposable SQLite Projection:** Uses **SQLite** (`ironledger.db`, `projection.db`) as a rebuildable projection via `python -m ironledger.cli project` [2].
* **Runtime Options:** Runs on **Python 3.12+** or **Docker Compose** (`http://127.0.0.1:8000`, configurable via `IRONLEDGER_HOST_PORT`) [2].
* **Safe Mode:** Mutators require `config/safe-mode.json` with `{"enabled": false}`; if the file is missing, safe mode defaults to on [2].
* **Operator Workbench:** A local-first **React 19** web UI for visual staging review, rule drift monitoring, Beancount previews, dry-run simulation, and hash-chained meta-ledger auditing [2].
* **Built-In MCP Server:** A zero-dependency, **read-only** MCP server (`ironledger.cli mcp`) exposing `search`, `balances`, and `projection_status` over `stdio` or loopback Streamable HTTP with Bearer auth [2, 3].

---

### 2. What Changed Since the Previous Reviews
* **Resolution of Recent Research Gaps:** In **TRM Research Gaps & Synthesis**, a `2026-12-13` entry had already surfaced the Beancount/SQLite local-first model [4], while `2026-12-18` gap entries noted that the then-active sources (*Fidelity IPO Confirmation Window Details* and *GitHub - vult-ai/vult · GitHub*) did not cover IronLedger Architecture [5-7]. The `2026-12-21` pack formally locks in the Beancount/SQLite specification as the canonical IronLedger architecture [1, 2].

---

### 3. What Is Newly Contradicted / Superseded
**pack_ironledger.txt** explicitly flags two earlier architectural threads in your sources as **superseded or conflicting drafts** that must not be routed into the IronLedger knowledge pack [3]:

* **Google Cloud KMS & Migrations 0012–0015 (Contradicts `Ecosystem Architecture Guide (Current).md`):**
  * **Previous state:** The **Ecosystem Architecture Guide** (last synchronized `2026-10-02`) describes the `IronLedger Architecture` domain (`76e1932c-054a-4520-9e83-5e882dffc938`) as a double-entry engine using **KMS envelope encryption**, Prometheus metrics, and **migrations 0012–0015**, and routes KMS DEKs and migrations to IronLedger [8-11].
  * **New status:** **pack_ironledger.txt** explicitly rejects **Google Cloud KMS + migrations 0012–0015** as a superseded draft that does not reflect the local-first Beancount/SQLite architecture in `IronLedger/README.md` [3].

* **Vult / PostgreSQL / `vult mcp` (Contradicts `TRM Research Gaps & Synthesis`):**
  * **Previous state:** Multiple `2026-11-15` through `2026-11-28` entries in **TRM Research Gaps & Synthesis** detailed **Vult** (`vult-ai/vult` v0.5.1)—a **PostgreSQL**-backed local service running without Docker containerization, using OS-level permissions, local HTTPS, and a `vult mcp` interface where agents can post or queue journal entries and reversals [12-16].
  * **New status:** **pack_ironledger.txt** classifies **Vult / PostgreSQL `vult mcp`** as a **separate/superseded design**, distinct from the active, read-only `ironledger.cli mcp` server (and IronLedger's supported Docker Compose runtime) [2, 3].

🗺️ Would you like me to map out how the **Ecosystem Architecture Guide** routing rules and domain descriptions would need to be updated to align with the new `pack_ironledger.txt` spec?
