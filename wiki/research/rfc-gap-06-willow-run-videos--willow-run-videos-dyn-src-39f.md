---
title: "RFC: GAP-06 - Willow Run Videos (dyn-src-39fed548 - Aircraft model: )"
gap_id: "GAP-06"
category: "research"
status: "resolved"
resolved_at: "2026-12-22T07:51:03.002Z"
resolved_by: "trm-gap-resolver (claude)"
---

# RFC: GAP-06 - Willow Run Videos (dyn-src-39fed548 - Aircraft model: )

## 1. Gap Excerpt
**B-24 Liberator** (8,685 total) vs. a single-sourced claim of **6,791 B-17s and 1,894 B-24s** [1, 2].

## Automated Resolution (2026-12-22)

VERDICT: RESOLVED

- **Claim is already reconciled locally.** `modules/wiki/daily_status.json:8835-8841` holds the Willow Run Videos contradiction "1. B-24 Liberator vs. B-17 Flying Fortress [RECONCILED: VERIFIED B-24 EXCLUSIVE]", dated 2026-10-12 with status `RESOLVED`. It says Willow Run "strictly manufactured Consolidated B-24 Liberators (8,685 airframes built)" and calls the B-17 references corruption in third-party video scripts.
- **The 6,791 B-17 / 1,894 B-24 split comes from one video-transcript source.** It appears only in the `modules/wiki/daily_status.json` open-contradiction entries (lines 8890, 8932, 8974, 9090) and the `modules/wiki/trm_history/2026-09-19.json` and `2026-09-20.json` snapshots. Each entry is labelled "One highly detailed documentary script/video transcript asserts…". I found no independent local source for those numbers.
- **The wiki records B-17s as struck and the B-24 total as corroborated.** `wiki/concepts/historical-docket-dispositions.md:26-27` (HIST-05, "Corrected") strikes "B-17s at Willow Run". It cites WPB and Ford plant records for 8,685 B-24s (6,792 complete + 1,893 knock-down kits) and zero B-17s. `wiki/research/rfc-gap-04-willow-run-videos--willow-run-videos-open-contra.md:13-24` repeats this. `wiki/conversations/2026-12-22/reddit-archive.md:41` cites the Monthly Labor Review (Dec 1945) for "exactly 8,685". The single-sourced 6,791 + 1,894 sums to the same 8,685, so it looks like the B-24 total relabelled as B-17/B-24.
- **Caveats.** The exact total is only soft-corroborated: other local notes record competing totals of 8,645 and 8,800 ("My Forty Years with Ford") in `assembly-line.md:40` and `post-war.md:129`. The B-24-versus-B-17 question itself is not affected by that. The reconciliation also cites `wiki/research/willow-run-b24-tooling.md`, which does not exist in this tree, so that citation can't be checked locally. I didn't open the Monthly Labor Review or the WPB/Ford ledgers, so those are the wiki's citations, not archival sources I checked.
