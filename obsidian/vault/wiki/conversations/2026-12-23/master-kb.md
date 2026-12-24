---
title: "Master Kb"
category: "wiki"
status: "active"
created_at: "2026-12-23"
tags:
  - auto-healed
  - wiki
---

# Daily Synthesis Log: CIC-KB — 2026-12-23

| Metadata | Value |
|---|---|
| **Notebook** | CIC-KB (`679b8bab-2d87-42cb-a726-6dc54c83acc2`) |
| **Slug** | `master-kb` |
| **Domain Section** | `historical` |
| **Date** | 2026-12-23 |
| **Turn Count** | 2 |
| **Status** | SYNTHESIZED |

## Executive summary
Executed automated chat injection battery for CIC-KB on 2026-12-23. Injected 2 domain-specific inquiries grounded in active registry requirements and primary entity targets.

## Grounded inquiries and model responses

### Turn 1: source-corroboration-4710b85e-e39d-436f-9e8c-a21ececb36aa
**Question:** In CIC-KB, which claims in the source "CIC-KB (Master Historical Pack Only) Pack" are corroborated or contradicted by the other sources here? Cite each.

**Response excerpt:**
Among the 19 other selected sources in this notebook, several **corroborate** and **contradict** (or conflict with) specific technical and operational claims in **CIC-KB (Master Historical Pack Only) Pack**.

---

### Corroborated Claims

1. **Sigil Federated Addressing (`<local-part>@<domain>`, `local` Sentinel, and Case Sensitivity)**
   * **Claim in Pack:** The Sovereign TRM dossier states that the nightly miner is addressed as `ep_miner@local` per the Sigil specification to enforce local-part case sensitivity and prevent wrong-relay rejections [1], and that `wiki-validate-precommit-v2.sh` rejects bare Sigil IDs on domain-configured relays [2].
   * **Corroboration:** The Sigil federated addressing specification confirms the `<local-part>@<domain>` format [3], defines `local` as a reserved literal sentinel that skips DNS validation [4, 5], keeps the local-part case-sensitive [4, 6], and specifies that domain-configured relays reject bare (non-`@`) IDs (`MALFORMED_FEDERATED_ID`) and foreign-domain recipients (`RECIPIENT_NOT_LOCAL`) to prevent silent wrong-relay failures [3, 7, 8]. The Astryx CLI spec for Sigil likewise confirms `"identity_format": "<prefix>_<name>@<domain>"` with `--domain` defaulting to `"local"` [9].

2. **Sigil Cryptographic & Approval Invariants (RFC 8785 JCS, Ed25519, SQLite `local_approvals`, WebAuthn `/approve`)**
   * **Claim in Pack:** The pack states that Sigil/drift envelopes are canonicalized with RFC 8785 JCS, signed with Ed25519, persisted to SQLite `local_approvals` for human step-up review [10], and anchored by dual-tier identity separation (OIDC/WebAuthn human principal vs. Ed25519 agent execution identity) [11] with relay-assigned monotonic `room_seq` ordering [12].
   * **Corroboration:** *Adopting AG-UI Patterns for Sigil* confirms Ed25519 signatures over RFC 8785 JCS bytes, relay-assigned monotonic sequence numbers, out-of-band WebAuthn `/approve` countersigning, and the dual-identity invariant [13, 14]. *Astryx CLI Patterns for Sigil* confirms RFC 8785 JCS, Ed25519, `/approve` step-up authorization, and the dual-identity boundary [9, 15]. *Gemini Decisions API Integration* also confirms RFC 8785 JCS Sigil envelopes, Ed25519 signing, and SQLite `local_approvals` [16-18].

3. **OvisOCR2 (0.8B) Throughput Elbow and Prefill Bottleneck**
   * **Claim in Pack:** The Sovereign TRM dossier describes **OvisOCR2 (0.8B)** as an OCR model for dense archival scans whose concurrency elbow saturates at **32 concurrent streams**, reaching **590 pages/min** under **prefill-bound compute** [19, 20].
   * **Corroboration:** Wael Mansour's benchmark of OvisOCR2 (a 0.8B end-to-end VLM) [21] confirms the exact **590 pages/minute** peak throughput, explicitly identifies **"The elbow is concurrency 32"** [22], and confirms **"Saturated throughput is prefill-bound"** [23].

4. **Stale `gpt-4o` Pins (35 References) and Fail-Closed Local-Only Routing**
   * **Claim in Pack:** *RFC: Frontier lab pre-deployment verification standards and resignation signals* (October 24, 2026 repo scan) reports **35 references to `gpt-4o`** and **26 to `claude-3.5-sonnet`**, and states that `loadModelSelection` enforces `local-only` Ollama routing (`cloud_routing_enabled: false`) while `validateProviderEcho` fails closed on `PROVIDER_ECHO_MISMATCH` [24].
   * **Corroboration:** *GPT-6 Migration Warning* directly cites the October 2026 audit's **35 `gpt-4o` references** [25-27] and confirms that core local routing (`model-selection.js`) enforces `cloud_routing_enabled: false` (Ollama-only routing) and fails closed on `PROVIDER_ECHO_MISMATCH` [25].

---

### Contradicted or Conflicting Claims

1. **OvisOCR2 Hardware Attribution (24GB RTX 4090 VRAM Limit vs. RTX 5090 & "VRAM Is Irrelevant")**
   * **Claim in Pack:** The Sovereign TRM dossier places the **590 pages/min** at **concurrency 32** benchmark inside a table under a **24GB RTX 4090 VRAM Limit** alongside `llama3:8b-instruct-fp16`, attributing performance to 100% GPU memory residency on that 24GB card [20].
   * **Contradiction:** Wael Mansour's benchmark achieved **590 pages/minute** at concurrency 32 on a **single RTX 5090**, not an RTX 4090 [22, 28]. Moreover, the benchmark explicitly states **"VRAM is irrelevant"** for OvisOCR2—KV cache utilization never exceeded 11%, even a 16 GB card fits it comfortably, and the binding constraints are compute and memory bandwidth rather than VRAM capacity [23, 29].

2. **Bare Sigil Endpoint IDs and `.local` TLD in `rfc-sigil-rooms-phase1-review.md`**
   * **Claim in Pack:** The Sigil Rooms Phase 1 RFC uses bare, non-domain-qualified `endpoint_id`s (`ep_antigravity`, `ep_codex`, `ep_grok`, `ep_human_soren`) together with `"relay_id": "relay.sigil.local"` [30].
   * **Contradiction:** Under the Sigil federated addressing specification, bare (non-`@`) IDs are **never valid** on a domain-configured relay and are rejected with `MALFORMED_FEDERATED_ID` [3, 8] (a rule the pack's own Sovereign TRM dossier also cites for `wiki-validate-precommit-v2.sh` [2]). Additionally, the federated addressing spec defines `local` as a dotless reserved sentinel rather than a `.local` TLD [4].

3. **Google SAM Repository Title ("Google Sovereign Agent Mesh" vs. "The Open-Source Agent Mesh")**
   * **Claim in Pack:** `competitor-drift-google-sam.md` refers to `https://github.com/google/sam` as **"Google Sovereign Agent Mesh"** [31].
   * **Contradiction (Naming):** The `google/sam` repository itself is titled **"The Open-Source Agent Mesh"** ("SAM is a private network for AI agents"), not "Sovereign Agent Mesh" [32].

4. **Total Insulation via Local-Only Routing vs. External Cloud Model Exposure**
   * **Claim in Pack:** The frontier-lab verification RFC states that `loadModelSelection` rejects any non-`local-only` Ollama record and that **no multi-provider failover path exists** [24].
   * **Tension / Nuance:** While *GPT-6 Migration Warning* confirms core local routing (`cic-jev`, `helix`, `model-selection.js`) is insulated by `cloud_routing_enabled: false` [25], it warns that external integrations, OpenAI-compatible gateways/LiteLLM (`rewrite-mcp`, `hindsight`, `FluxRouter`), and host runtimes (Codex CLI, `fuigo`) **do** have active cloud exposure to retiring OpenAI models (`gpt-5`, `o3`, `gpt-4o`) [25].

---

*Note: The historical Cast Iron Charlie dossiers in `CIC-KB (Master Historical Pack Only) Pack` (covering Ford, Sorensen, Willow Run, and Cuban FCSC claims) have no overlapping coverage among the other 19 selected sources, so they are neither corroborated nor contradicted here.*

🔍 Want me to run a targeted check on any specific historical dossier or check whether `trm-devops-triage-pipeline.md`'s MCP server design aligns with the 2026-07-28 stateless MCP spec?

### Turn 2: source-corroboration-fcc64341-5f32-4ed6-b4a6-f2b277602c8b
**Question:** In CIC-KB, which claims in the source "Gemini Notebook's MASSIVE Update Is Here! 🤯 10 New AI Features You NEED to See (2026)" are corroborated or contradicted by the other sources here? Cite each.

**Response excerpt:**
In the selected **CIC-KB** sources, **two** major claims from **"Gemini Notebook's MASSIVE Update Is Here! 🤯 10 New AI Features You NEED to See (2026)"** are corroborated, **two** are contradicted or heavily qualified, and the remaining feature claims are neither corroborated nor contradicted.

---

### Corroborated Claims

* **Rebranding from NotebookLM to Gemini Notebook:** The video states that NotebookLM was *"rebranded and evolved into Gemini Notebook"* [1]. **Brandon Edward Velez on X** corroborates this, identifying himself in his profile as a TPM for `@Gemini_Notebook (NotebookLM)` at `@GoogleLabs` and linking to `notebook.google.com` under the title *"Gemini Notebook | Your research and thinking partner, grounded in the information you trust"* [2, 3]. **Drive Import Issues** also reflects this transition by referring to the platform as *"NotebookLM/Gemini Notebook"* [4].
* **Two-Way Mobile Voice Conversation:** The video claims users can have a *"two-way voice conversation"* with their AI notebook on mobile by putting on headphones and asking questions out loud [5, 6]. **Brandon Edward Velez on X** corroborates this workflow, instructing users to *"Open the course notebook in the @Gemini_Notebook mobile app, tap Live Chat, and ask anything out loud in 80+ languages"* [2].
* **Study-Focused Update (Partial Corroboration):** While no other selected source confirms the specific chapter-by-chapter course or quiz mechanics [7], a reply on **Brandon Edward Velez on X** notes that *"the recent update has me hooked on studying!"*—consistent with a study-oriented release, though the commenter also requests deeper math, science, and engineering reasoning beyond summarizing [2].

---

### Contradicted or Qualified Claims

* **"NotebookLM is officially dead":** The video declares that *"Notebook LM is officially dead"* following the rebrand [1]. While **Brandon Edward Velez on X** confirms the new **Gemini Notebook** name, his bio still explicitly pairs it with `(NotebookLM)` [3], and both **Drive Import Issues** and **CIC-KB (Master Historical Pack Only) Pack** continue to refer to *"NotebookLM"* in operational workflows [4, 8, 9].
* **Frictionless Google Drive Pulling ("Totally killed the manual labor"):** The video claims Google has *"totally killed the manual labor"* of scattered research because Gemini Notebook *"pulls sources from your connected Google Drive and organizes the whole shebang"* [1, 7]. **Drive Import Issues** directly undercuts this for real-world Drive folders:
  * **Batch & MIME Restrictions:** The Google Drive Picker caps single-batch selection at **25–50 files** and *"frequently hides or greys out non-Workspace binary media files"* unless uploaded from a local filesystem [4].
  * **No Folder Crawling:** Pasting a Drive folder URL into the Website/Link importer only scrapes the Google Drive sign-in screen because the importer cannot crawl folders or bypass authentication [4].
  * **Media Format & Source-Count Ceilings:** Raw `.MOV` video files from Drive are automatically ignored, certain `.HEIC` files fail ingestion [4], and notebooks remain bound by **50-source** (free/standard) or **300-source** (Plus/Pro) limits and **200 MB** per-PDF limits—requiring manual PowerShell/Python conversion and PDF batching workarounds [8, 10].

---

### Uncorroborated Claims (Not Mentioned Elsewhere in Selected Sources)

The following claims in the video have no corroborating or contradicting evidence in the other selected **CIC-KB** sources:
* Invoking `@gemini notebook` directly inside a standard Gemini chat to create and populate notebooks [1, 7].
* Automatic textbook breakdown into logical chapters and step-by-step lessons [7].
* Intelligent quizzes that explain wrong answers and support follow-up questions [7].
* Direct **Google Playbooks** library integration [5, 7].
* Mobile live lecture/meeting audio recording with automatic notes and summaries [5].
* **60-second** vertical, AI-narrated **Video Overviews** [6].
* One free year of **Google AI Pro** (US) or **Google AI Plus** (international) for eligible college students [6, 11].

🔍 Several of the excluded sources and notes in this notebook mention NotebookLM workflows and public API status checks—if you'd like to include them or research Google's official 2026 Gemini Notebook release notes on the web, I can cross-check those uncorroborated features next.
