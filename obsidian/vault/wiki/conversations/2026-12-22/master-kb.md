---
title: "Master Kb"
category: "wiki"
status: "active"
created_at: "2026-12-22"
tags:
  - auto-healed
  - wiki
---

# Daily Synthesis Log: CIC-KB — 2026-12-22

| Metadata | Value |
|---|---|
| **Notebook** | CIC-KB (`679b8bab-2d87-42cb-a726-6dc54c83acc2`) |
| **Slug** | `master-kb` |
| **Domain Section** | `historical` |
| **Date** | 2026-12-22 |
| **Turn Count** | 2 |
| **Status** | SYNTHESIZED |

## Executive summary
Executed automated chat injection battery for CIC-KB on 2026-12-22. Injected 2 domain-specific inquiries grounded in active registry requirements and primary entity targets.

## Grounded inquiries and model responses

### Turn 1: source-corroboration-3ddbc479-9129-4031-a931-9499d4f241d2
**Question:** In CIC-KB, which claims in the source "CIC-KB (Master Historical Pack Only) Pack" are corroborated or contradicted by the other sources here? Cite each.

**Response excerpt:**
Across the 19 other selected sources in this notebook, the overlapping claims in **CIC-KB (Master Historical Pack Only) Pack** fall into two groups: **technical/protocol claims** (which are directly corroborated or partially contradicted) and **historical Ford/Sorensen/Cuban claims** (which are not addressed by any of the other selected sources).

---

### 1. Corroborated Claims

* **Sigil Cryptographic & Governance Invariants:** The Pack's claims that Sigil uses **RFC 8785 JSON Canonicalization Scheme (JCS)**, **Ed25519** signatures, **human step-up review** via WebAuthn (`/approve`), and a **dual-identity separation** between agent endpoints and human principals are corroborated by *Adopting AG-UI Patterns for Sigil* and *Astryx CLI Patterns for Sigil* [1-4].
* **Sigil Rooms & Multi-Agent Participants:** The Pack's description of **Sigil Rooms** (extending point-to-point `sigil/1` messaging to multi-party rooms with relay-assigned monotonic sequence numbers and participants including Antigravity, Codex, and Grok) is corroborated by *Adopting AG-UI Patterns for Sigil* and *Astryx CLI Patterns for Sigil* [1, 5-7].
* **Sigil Federated Addressing Syntax & Case-Sensitivity:** The Pack's use of `ep_miner@local` with **local-part case-sensitivity** and the **rejection of bare Sigil IDs on domain-configured relays** aligns with *2026-08-24-sigil-federated-addressing.md*, which defines `<local-part>@<domain>`, treats `local` as a reserved default sentinel, keeps local-parts case-sensitive (`ep_Foo@x.com` vs. `ep_foo@x.com`), and rejects bare IDs on domain-configured relays with `MALFORMED_FEDERATED_ID` [8-14].
* **OvisOCR2 (0.8B) Throughput & Bottleneck Profile:** The Pack's claims that **OvisOCR2 (0.8B)** achieves **590 pages/min** at a **concurrency elbow of 32** with **prefill-bound compute** and runs on a single consumer GPU are corroborated by Wael Mansour's benchmark [15-18].
* **Active Use of Google Antigravity:** The Pack's references to **Antigravity** (`ep_antigravity` / `synthesized_by: "antigravity"`) as an active agent in local multi-agent workflows are corroborated by the *Antigravity Feature Guide* [7, 19].
* **NotebookLM Source Constraints:** The Pack's motivation for compacting markdown into master packs (`pack_master_kb.txt`) to stay within NotebookLM limits is consistent with *Drive Import Issues*, which notes NotebookLM's source-count limits and 200 MB / 500k-word file ceilings [20].

---

### 2. Contradicted or Conflicting Claims

* **OvisOCR2 GPU Hardware Attribution (RTX 4090 vs. RTX 5090):** The Pack pairs the **590 pages/min** (32-stream) figure with a **24GB RTX 4090** running `llama3:8b-instruct-fp16` and `OvisOCR2:0.8B` simultaneously [18]. In Wael Mansour's benchmark, however, the **590 pages/min** throughput at concurrency 32 was measured on a **single RTX 5090** running OvisOCR2 alone with vLLM 0.22.1—not on an RTX 4090 or alongside an 8B FP16 model [15, 16].
* **Purpose of `@local` in Sigil Federated Addressing:** The Pack states that `ep_miner@local` is used to *"prevent wrong-relay rejections"* [13]. *2026-08-24-sigil-federated-addressing.md* frames the mechanism differently: domain-qualified addressing was introduced specifically to **cause** loud, immediate wrong-relay rejections (`RECIPIENT_NOT_LOCAL`) rather than silent acceptance, and `local` is a non-routable sentinel that bypasses DNS for local/dev relays [9, 11, 21-23]. Additionally, while the spec enforces bare-ID rejection at **relay envelope-accept time** (`POST /v1/envelopes`), it states that bare IDs remain valid forever on unconfigured local relays—whereas the Pack assigns bare-ID rejection to a `wiki-validate-precommit-v2.sh` git hook [8, 11, 14, 23].
* **Google SAM Naming & Topology:** The Pack's `competitor-drift-google-sam.md` file refers to `https://github.com/google/sam` as **"Google Sovereign Agent Mesh"** and `sam-p2p-repository`. *GitHub - google/sam* shows the project is actually titled **"The Open-Source Agent Mesh"** (a private network for AI agents) and is **not purely P2P**: while nodes connect directly when possible, the architecture relies on a central **`sam-control-plane`** (for enrollment, credential issuance, and policy) and **`sam-router`** peers (for relaying and hosting the discovery table) [24, 25].

---

### 3. Uncovered Claims

None of the other 19 selected sources address the Pack's **historical claims** (e.g., Charles Sorensen, Willow Run, Cesor Farms / GAP-02, Cork operations, Cuban FCSC seizures / GAP-03, Harry Bennett / GAP-05, B-24 KD logistics / GAP-06, or Sperry M-7 / GAP-13), nor its internal **TRM DevOps / `trm-devops prune` remote source deletion** claims, so those remain neither corroborated nor contradicted by this source set.

---

🔍 Would you like me to check any of the currently excluded sources in the notebook (such as *The Sovereign Agent Mesh: Comparative Analysis and Strategic Roadmap* or *Ecosystem Architecture Guide*) to see if they resolve the RTX 4090 vs. 5090 or `wiki-validate-precommit-v2.sh` discrepancies?

### Turn 2: source-corroboration-c5c35fde-9a6a-44f9-9b63-16010cb60d6a
**Question:** In CIC-KB, which claims in the source "Gemini Decisions API Integration" are corroborated or contradicted by the other sources here? Cite each.

**Response excerpt:**
Several claims in **"Gemini Decisions API Integration"** are directly **corroborated** by other selected sources in CIC-KB, while its **cloud-API and probabilistic-gating assumptions** are **contradicted or in tension** with the ecosystem's local-only and deterministic-gate rules.

---

### Corroborated Claims

* **Zero-output-token probability scoring as a fast pre-flight aid alongside frontier LLMs:**
  * *"Gemini Decisions API Integration"* claims `gemini-decision-1` emits zero output tokens, returns calibrated probabilities/confidence scores in a single pass, and acts as an inexpensive pre-flight filter (for scope/injection checks, triage, and routing) to avoid frontier LLM latency and token burn [1-3].
  * **"7 Jev Repos That 10x Claude Code (Free)"** corroborates this exact architectural pattern: Jev is a non-speaking model that assigns probabilities 40–200× faster than typical LLMs [4], costs 155× less per decision than Opus [5], and plugs into Claude Code via MCP (`verify`, `screen`, `find`, `decide`) in 150–500 ms as an aid alongside frontier planning models rather than a replacement [6-8].

* **Regexes only catch syntax; semantic checks require deeper evaluation:**
  * *"Gemini Decisions API Integration"* states that deterministic regexes in `cic-ingestion` and `kb-sync` only catch syntax violations, whereas semantic drift or contract contradictions require semantic evaluation [2].
  * **"Evaluating Microsoft SkillOpt Framework"** corroborates that naive regex/string scoring produces false positives (e.g., invalid Three.js parameters passing naive validation) [9].

* **Sigil RFC 8785 JCS envelopes and SQLite `local_approvals` step-up gating:**
  * *"Gemini Decisions API Integration"* states that `trm-ingress-watcher.mjs` and `watch-competitors-v2.mjs` mint RFC 8785 Sigil envelopes and persist human-review items into SQLite `local_approvals` [1, 2].
  * **"CIC-KB (Master Historical Pack Only) Pack"** confirms that `watch-competitors-v2.mjs` canonicalizes drift payloads using RFC 8785 JCS, signs them with Ed25519, and persists them to SQLite `local_approvals` with status `pending` for human step-up review [10].
  * **"Adopting AG-UI Patterns for Sigil"** and **"Astryx CLI Patterns for Sigil"** likewise confirm Sigil's RFC 8785 JCS envelope requirement and `/approve` WebAuthn human-authorization boundary [11, 12].

* **Risk-graded, multi-tier execution ladders with fail-closed escalation:**
  * *"Gemini Decisions API Integration"* routes tasks across a 3-tier ladder (`tier_1_judgment`, `tier_2_muscle`, `tier_3_iron`) and fails closed to human review or Tier 1 when safety or confidence falls below thresholds [1-3, 13].
  * **"GitHub - FerroxLabs/ferrox-factory"** and **"Evaluating Microsoft SkillOpt Framework"** corroborate this tiered, fail-closed model—specifically the risk-graded Fast vs. Full paths and the "gated climb" that starts with low-cost models and escalates up the ladder only when gates fail [9, 14-16].

---

### Contradicted or Tensioned Claims

* **Cloud API routing (`gemini-decision-1`) vs. Sovereign Local-Only / Air-Gapped invariants:**
  * *"Gemini Decisions API Integration"* proposes using `gemini-decision-1` (a Google `v1beta` cloud endpoint requiring `GEMINI_API_KEY`) as a pre-flight router, turn classifier, and even a cloud System One fallback when local Ollama (`cic-jev`) is saturated or offline [3, 13, 17, 18].
  * **"GPT-6 Migration Warning"** directly contradicts cloud routing for core local engines, stating that `cic-jev`, `helix`, and `model-selection.js` enforce **`cloud_routing_enabled: false` (Ollama-only routing)** and fail closed on `PROVIDER_ECHO_MISMATCH` [19] (a constraint *"Gemini Decisions API Integration"* itself acknowledges in `_integration/model_selection.json` [20]).
  * **"CIC-KB (Master Historical Pack Only) Pack"** reinforces this tension, defining the Sovereign TRM stack as a **fail-closed local automation stack** designed to buffer against external API volatility and network egress degradation [21].

* **Cloud multimodal OCR triage vs. local end-to-end 0.8B OCR (`OvisOCR2`):**
  * *"Gemini Decisions API Integration"* proposes sending scanned PDFs and images (up to 18 MB inline) to `gemini-decision-1` to score `ocr_legibility` and decide `needs_ocr` before running OCR [1, 13, 18].
  * **"A 0.8B OCR model beat our production pipeline on 827 scanned medical letters"** undercuts both the economics and privacy of cloud pre-flight OCR gating: a local 0.8B end-to-end model (`OvisOCR2`, also deployed in the local TRM stack [22, 23]) processes **590 pages/minute** at **~\$0.01–\$0.03 per 1,000 pages** without sending sensitive documents to a third-party API [24-27].

* **Probabilistic model-based gating vs. deterministic machine-checked gates:**
  * *"Gemini Decisions API Integration"* uses `gemini-decision-1` (probabilistic `noul` and `score` outputs) to gate scope safety and architectural drift [2, 13, 28].
  * **"GitHub - FerroxLabs/ferrox-factory"** explicitly rejects model-based trust for gating, defining a machine-checked gate as a **deterministic script** ("passes or it fails, no opinion involved") [16, 29]. **"Evaluating Microsoft SkillOpt Framework"** similarly warns that unless evaluation is wired to **deterministic execution sandboxes** (such as unit test suites), model-based evaluators can be exploited [9].

---

🔍 Want me to map out how `cic-jev` (local Ollama) and `gemini-decision-1` could be cleanly separated behind a strict opt-in boundary so `cloud_routing_enabled: false` stays intact by default?
