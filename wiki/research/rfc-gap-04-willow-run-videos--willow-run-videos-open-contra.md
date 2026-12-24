---
title: "RFC: GAP-04 - Willow Run Videos (open-contradictions - Aircraft Identity (B-24 Liberator vs. B-17 Flying Fortress): )"
gap_id: "GAP-04"
category: "research"
status: "resolved"
resolved_at: "2026-12-22T07:43:33.540Z"
resolved_by: "trm-gap-resolver (claude)"
---

# RFC: GAP-04 - Willow Run Videos (open-contradictions - Aircraft Identity (B-24 Liberator vs. B-17 Flying Fortress): )

## 1. Gap Excerpt
The vast majority of sources state Willow Run was built exclusively to mass-produce the Consolidated **B-24 Liberator**, delivering **8,685 aircraft** [1, 2].

## Automated Resolution (2026-12-22)

VERDICT: RESOLVED

- The B-24-only claim is already reconciled locally. `modules/wiki/daily_status.json:8835-8841` holds the Willow Run Videos contradiction "1. B-24 Liberator vs. B-17 Flying Fortress [RECONCILED: VERIFIED B-24 EXCLUSIVE]". It is dated 2026-10-12 with status `RESOLVED`, and it says Willow Run "strictly manufactured Consolidated B-24 Liberators (8,685 airframes built)". It treats the B-17 mentions in third-party video scripts as factual corruption.
- `wiki/concepts/historical-docket-dispositions.md:26-27` (HIST-05, "Corrected") strikes "B-17s at Willow Run" from factual assertions. It says WPB and Ford plant records confirm 8,685 B-24s (6,792 complete + 1,893 knock-down kits) and zero B-17s.
- Several notebook syntheses give 8,685, with sources named in the conversation logs:
  - `wiki/conversations/2026-12-22/assembly-line.md:40` cites "Planning the Home Front", "Willow Run - Images of Aviation" and "Tales From the Bomber Plant".
  - `wiki/conversations/2026-12-22/reddit-archive.md:41` cites the Monthly Labor Review (Dec 1945), "exactly 8,685", Jan 1942 to Jun 1945.
- Caveat on the number, not the aircraft type: the same files record competing totals of 8,645 and 8,800 ("My Forty Years with Ford") (`assembly-line.md:40`, `post-war.md:129`). The Source Audit also warns against locking 6,792 + 1,893 as the only split (`reddit-archive.md:49`). The B-24-vs-B-17 contradiction is settled, but the exact total is only soft-corroborated.
- The reconciliation entry points to `wiki/research/willow-run-b24-tooling.md` as grounding. That file does not exist locally, so I couldn't check the tooling manifests or BFRC production ledgers it names. The cited archival basis isn't checkable here, but the local dispositions still agree with each other.
