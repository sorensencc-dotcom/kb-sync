---
title: Bare mobile action IDs need intent and source time
author: Chris
date: 2026-12-03
branch: fix/issue-187-act-id-collisions
id: l-6a87ebb8
scope: repo
status: active
src: agent
touches:
  - scripts/trm-ingest-drive.mjs
  - tests/trm-drive-mobile-inbox.test.mjs
---

## Decided
- Qualify bare sequential action IDs during mobile-drop materialization with intent and the source timestamp, then write the same identity to both `id` and `action_id` so downstream readers that prefer either field receive the unique card ID.
- Archive a bare sequential ID as rejected when neither `created` nor a timestamped filename supplies a stable source timestamp; retrying it with another generated timestamp would create another identity on each run.

## Tried and ruled out
- Passing `ACT-01` through unchanged: the mobile-outbox receipts show these IDs already collide, so downstream dispatch rejects them repeatedly.

## Watch out
- The mobile-gemini-gdoc producer and live Drive files are outside this repository. The repository confirms the materializer discarded the ID fields, but does not establish which external file keeps producing the repeated receipts.

In the code:
- `scripts/trm-ingest-drive.mjs` qualifies `ACT-01` through `ACT-09` from `intent` and `created` (or the timestamped filename) and writes the identity in the materialized frontmatter; unqualifiable bare IDs are archived under the rejected directory.
- `tests/trm-drive-mobile-inbox.test.mjs` checks the two reported intents across consecutive ingestion runs.
