# Daily Synthesis Log: Rewrite Labs — 2026-12-22

| Metadata | Value |
|---|---|
| **Notebook** | Rewrite Labs (`140119ae-3496-45c9-bf0c-71c955136afc`) |
| **Slug** | `rewrite-labs` |
| **Domain Section** | `software_dev` |
| **Date** | 2026-12-22 |
| **Turn Count** | 2 |
| **Status** | SYNTHESIZED |

## Executive summary
Executed automated chat injection battery for Rewrite Labs on 2026-12-22. Injected 2 domain-specific inquiries grounded in active registry requirements and primary entity targets.

## Grounded inquiries and model responses

### Turn 1: rewrite-labs-ast-compaction
**Question:** What AST transformation pipelines and layout engines power Rewrite Labs multi-tenant SSG output?

**Response excerpt:**
The currently selected sources do **not** specify a **multi-tenant** SSG architecture, name a specific **layout engine**, or detail the internal implementation of Rewrite Labs' **AST transformation pipelines**.

Here is what the included sources do cover regarding SSG compilation, AST-based refactoring, and layout synthesis/QA:

*   **SSG Compiler & Target Frameworks:** `rewrite-mcp` operates a **pre-JS static SSG compiler** paired with `trm-audit-bridge-v2` P0 gating [1]. Roadmaps in the briefings specify enforcing **Next.js or Astro** static site generation with semantic HTML and JSON-LD schema by default [2-5].
*   **AST-Isolated Refactoring:** Rather than detailing a full AST transformation pipeline, the industry briefings propose an **AST-Isolated Component Refactor Loop** (P1) to parse codebases into ASTs and isolate component-level edits during bug-fix and styling passes [5, 6]. A separate action card for `rewrite-mcp` requires unit tests for low-, medium-, and high-complexity **AST refactoring tasks** across a multi-tier model router—using **Clef 2** for classification/gating, **Muse Ember 1.1** (or **nanoAstra-9B**) for routine HTML/Tailwind edits, and **GPT-6.3 Astra** for complex multi-file layout synthesis [7, 8].
*   **Post-Compilation Visual QA:** Instead of a layout engine, `rewrite-mcp` uses a blocking post-compilation QA gate that captures desktop and mobile renders with **Obscura** (a Rust-based headless CDP engine) and evaluates layout overflow, broken navigation, contrast, and Cumulative Layout Shift (CLS) using **Cloudflare Clef 2** [1, 9, 10].

🔍 Since *Ecosystem Architecture Guide (Current).md* and *TRM Research Gaps & Synthesis* are currently excluded from the query, re-enabling them may provide the exact AST pipeline and layout engine details you're looking for.

### Turn 2: rewrite-labs-ssg-redesign
**Question:** How does Rewrite Labs automate static site generation, asset compilation, and MCP tooling for redesign workflows?

**Response excerpt:**
Rewrite Labs automates its redesign workflows through a **pre-JS static site generation (SSG) compiler** paired with **`rewrite-mcp`**, which orchestrates multi-tier model routing and a blocking post-compilation visual QA gate [1-3].

### 1. Static Site Generation (SSG) Automation
* **Strict SSG Compilation:** Rather than outputting client-side single-page applications (SPAs) that struggle with search engine indexing, Rewrite Labs enforces **Next.js or Astro static site generation** by default [4, 5].
* **Automated SEO & Security Hardening:** The output compiler automatically injects **semantic HTML, meta-tags, JSON-LD schema markup, and sanitization hooks** while stripping exposed client-side environment variables [5, 6].
* **Decoupled "Plan & Verify" & Brand Compilation:** To avoid context degradation on larger builds, the pipeline separates planning (outlining file hierarchy and dependency changes) from frontend code compilation and modular AST component passes [4, 5]. It also applies custom typographic scales, fluid container shapes, dynamic brand palettes, and standardized **Tailwind tokens** to avoid generic AI templates [4, 7].
* **Pre-Preview Gating:** The pre-JS static SSG compiler works alongside **`trm-audit-bridge-v2` P0 gating** to validate builds before preview URLs are sent to clients [2].

### 2. MCP Tooling (`rewrite-mcp` & Open MCP Integration)
* **Multi-Tier Model Routing (`rewrite-mcp` + `torquequery-mcp`):** To prevent runaway token costs during automated redesign runs, `rewrite-mcp` pairs with the `torquequery-mcp` cost-routing gateway to enforce per-job token ceilings, reasoning-effort caps, and turn-level model routing [3, 8]:
  * **Clef 2** (\$0.24/\$0): Handles categorical routing, classification, and gating [3, 9].
  * **Muse Ember 1.1** (\$0.07/\$0.35) or self-hosted **nanoAstra-9B**: Handles routine component styling and Tailwind/HTML refactoring [3, 9].
  * **GPT-6.3 Astra** (\$8/\$40, capped at medium reasoning effort): Reserved for complex, multi-file layout synthesis [3, 9].
* **Blocking Visual & CLS QA Gate:** In `rewrite-mcp`'s post-compilation pipeline, **Obscura** (a lightweight Rust-based headless CDP browser with an 85ms load time and 30MB memory footprint) captures desktop (`1440x900`) and mobile (`390x844`) renders [1, 7, 10]. These image batches are passed to **Cloudflare Clef 2**—which evaluates up to 32 images and 64 typed JSON assertions in a ~100ms forward pass—to block builds with layout overflow, broken navigation, contrast violations, or Cumulative Layout Shift (CLS) regressions [1, 2, 11].
* **Open Rewrite Labs MCP Server (Roadmap):** A planned P1 integration exposes Rewrite Labs' scraping, code refactoring, automated site auditing, and SEO schema generation endpoints so external developer agents (such as **Cursor, Claude Code, and Antigravity CLI**) can invoke the engine directly from terminals [5, 7].

### 3. Asset Compilation (Not Covered in Selected Sources)
The selected sources do not detail a dedicated **asset compilation** pipeline (such as image optimization, font bundling, or media processing) for Rewrite Labs; they focus instead on **code and SSG compilation**, **Tailwind/HTML refactoring**, and **asymmetric asset rules** for layout aesthetics [2-4]. *(Note: Two third-party repositories in your notebook—**`reimagine-it`**, which generates standalone offline HTML with inline CSS/SVG/canvas and no external asset fetches [12-14], and **`doop`**, which includes an MCP `generate_image` tool returning asset URLs [15]—cover adjacent asset workflows, though they are separate from Rewrite Labs' own stack.)*

🔍 If you'd like to dig deeper into how Rewrite Labs handles media, font, or bundle compilation—or check whether any of the excluded architecture documents cover it—let me know if you want to include those sources or explore a specific part of the `rewrite-mcp` pipeline.
