# Daily Synthesis Log: KB - Skills — 2026-12-22

| Metadata | Value |
|---|---|
| **Notebook** | KB - Skills (`3ac216cc-3379-4c9f-8393-ab28a248cecc`) |
| **Slug** | `kb-skills` |
| **Domain Section** | `software_dev` |
| **Date** | 2026-12-22 |
| **Turn Count** | 2 |
| **Status** | SYNTHESIZED |

## Executive summary
Executed automated chat injection battery for KB - Skills on 2026-12-22. Injected 2 domain-specific inquiries grounded in active registry requirements and primary entity targets.

## Grounded inquiries and model responses

### Turn 1: source-provenance-6aa245c7-7fdf-402f-82fe-f9041b2023ea
**Question:** For KB - Skills, what dates, authors, and primary records does the source "Skunzu on X: "THIS IS ACTUAL F*CKING GOLD Anthropic just dropped one of the best tricks for Claude Code. The idea: run Sonnet, Haiku and Opus 5.5 together, each one doing only the job it's best at. Better output and way fewer tokens, because every task lands on the right model. You just launch… / X" rest on, and which remain unverified?

**Response excerpt:**
### Authors
* **Skunzu (`@skunzu`)** is the author of the main X post, with a profile bio stating they cover *"ai models, tools, and the money behind them. facts and figures, plain english"* [1, 2].
* **Anthropic** is credited by Skunzu as having *"just dropped one of the best tricks for Claude Code,"* though Anthropic is not the direct poster [1, 3].
* **Movez (`@0xMovez`)** is the author of an embedded/referenced X post about building a motion design studio with Opus 5.5 [1].
* **Reply authors** captured in the thread are **kevlar (`@kevlarpx`)**, **Rohit Gandhe (`@karry_trade`)**, and **John Rood (`@johnroodepic`)** [1].

### Dates
* **Oct 12, 2026 (7:27 PM)** is the timestamp on Skunzu's X post [1].
* **Sep 27** (year not explicitly printed on the embed) appears on the referenced `@0xMovez` post [1].
* **Relative timestamps** (`20h`, `18h`) appear on the replies, alongside a `© 2026 X Corp.` footer [1, 2].
* No publication or release dates are provided for the linked Claude Code documentation or for JEV engineering [1, 3].

### Primary Records
* **The X post itself** (`https://x.com/skunzu/status/2109727705709084960`, showing 119.2K views) [1, 2].
* **Claude Code Advisor documentation link**: `code.claude.com/docs/en/advisor` (also shown as `https://t.co/vOifNVjYxB`) [1, 3].
* **CLI invocation**: `claude --model sonnet --advisor opus` [1, 3].
* **Configuration prompt**: A copy-paste prompt instructing Claude Code to run Sonnet 5 with Opus 5.5 as advisor, create three read-only Haiku 5.5 subagents (`search`, `grep`, `docs`), add a rule to `CLAUDE.md` for when to consult the advisor, and route deterministic forks through JEV [1, 3].

### What Remains Unverified
* **Contents of `code.claude.com/docs/en/advisor`**: The source only includes the URL; the actual text of Anthropic's documentation—and whether it officially prescribes the exact Sonnet 5 / Haiku 5.5 / Opus 5.5 split or the `CLAUDE.md` prompt—is not present in the source [1, 3].
* **Performance and token-savings claims**: Assertions such as *"Better output and way fewer tokens,"* stopping *"burning Opus context,"* and JEV routing micro-forks *"in milliseconds"* are stated without benchmarks, token counts, or empirical data [1, 3].
* **JEV engineering**: No primary documentation, repository link, or specification for "JEV" or "JEV engineering" is provided in the source [1, 3].
* **Execution of the setup prompt and reply advice**: There are no test logs, diffs, or verification showing that the pasted `CLAUDE.md` prompt—or reply claims such as scoping read-only access at the tool layer—behaves as described in practice [1, 3].

🔍 I can check the `code.claude.com/docs/en/advisor` documentation on the web if you'd like to verify what Anthropic officially specifies against Skunzu's claims.

### Turn 2: source-provenance-445f2209-7713-4a7d-bd2a-7203ea91de17
**Question:** For KB - Skills, what dates, authors, and primary records does the source "The Complete Guide to pstack Pt. 2 | lauren (@poteto) on X" rest on, and which remain unverified?

**Response excerpt:**
**The Complete Guide to pstack Pt. 2** rests on the following author attribution, dates, and primary records, with several underlying claims and linked materials remaining unverified within the source text itself.

### Authors
* **lauren (`@poteto`)** is credited as the author of both **The Complete Guide to pstack Pt. 2** and the referenced **Part 1** article [1].

### Dates
* **Sep 9** (year omitted in header): Listed as the publication date of Part 2 (`14 min read`) [1].
* **Aug 31** (year omitted): Listed as the publication date of **The Complete Guide to pstack Pt. 1** (`x.com/poteto/status/2094457600259842065`) [1].
* **August** (year omitted): Cited as the month the author ended with **2,462 PRs in production** [2].
* **2024**: Referenced as a historical baseline (*"Back in the old days of 2024"*) for pre-agentic codebase comprehension [2].
* **Relative timeframes**: The post references working on Cursor virtualization bugs *"a few months ago"* [3] and uses *"the past 7 days"* in an example `/recall` prompt [4].

### Primary Records
* **Social & Article Links**:
  * **Part 1 post and article**: *The Complete Guide to pstack Pt. 1* (`x.com/poteto/status/2094457600259842065` / `twitter.com/i/article/2094457600259842065`) [1, 5].
  * **Part 2 reply/post identifier**: Linked in the header (`twitter.com/compose/post?in_reply_to=2097732320606507506`) [1].
* **GitHub Repository (`cursor/plugins` — `pstack` v0.15.0)**:
  * `pstack/README.md#why-are-there-no-planning-skills` [6]
  * `pstack/skills/recall/SKILL.md` (`/recall`) [3]
  * `pstack/skills/unslop/SKILL.md` (`/unslop`) [4]
  * `pstack/skills/architect/SKILL.md` (`/architect`) [7]
  * `pstack/skills/poteto-mode/playbooks/prototype.md` (noted as part of **23 playbooks as of 0.15.0**) [8]
  * `pstack/skills/poteto-mode/playbooks/multi-phase-plan.md` [9, 10]
* **External Documentation & Frameworks**:
  * **Claude Prompt Engineering Docs**: `platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-1#writing-density` (cited regarding *"mannered prose"*) [11].
  * **Diátaxis Framework**: `diataxis.fr` (used by `/technical-writing` to structure tutorials, how-to guides, reference, and explanation) [11].
* **Operational Evidence Sources Referenced in Workflows**:
  * **Historical engineering records** queried by `/why`: Git history, PR review comments, Linear tickets, Notion design docs, Slack conversations, Datadog monitors, Sentry errors, code lineage, and analytics warehouse events [12].
  * **Chat transcripts** queried by `/recall` [3].

### What Remains Unverified
* **Exact Years for Post & Metric Dates**: The source text only provides month and day (**Sep 9**, **Aug 31**, **August**) without stating the calendar year [1, 2].
* **Author Identity & Formal Affiliation**: No full name, job title, or explicit employer is stated beyond the `@poteto` handle [1], references to fixing virtualization/performance issues in Cursor [3], and hosting `pstack` in `github.com/cursor/plugins` [3, 6].
* **Production PR Volume & Quality Claims**: The figures of **2,000 PRs a month** [1], **thousands of PRs a month** [2], and **2,462 PRs in production in August** with *"extraordinarily high"* code quality [2] are self-reported with no linked audit log, repository metrics, or dataset.
* **Contents of Linked External Records**: While URLs are provided for **Part 1** [1], the **`cursor/plugins/pstack`** skill/playbook files [3, 4, 6-9], the **Claude docs** [11], and **Diátaxis** [11], their actual contents are not captured in this source and cannot be verified from it.
* **Internal Operational Records & Illustrative Examples**: None of the cited internal records (Git history, Slack threads, Linear, Notion, Datadog, Sentry, analytics warehouse, or chat transcripts) [3, 12] nor the illustrative walkthroughs (such as the StyleX migration or background worker timeouts) [13, 14] include verifiable primary artifacts in the source.
* **Part 3**: Referenced only as forthcoming (*"stay tuned for Part 3!"*) [10].

🔍 I can run a web search to inspect the linked `cursor/plugins/pstack` files or the Part 1 post if you want to verify those primary records and add them to your notebook.
