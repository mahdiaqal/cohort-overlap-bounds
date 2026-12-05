# CohortOverlapBounds — Sharp Bounds from Published Headcounts

**Contribution type** Builder → Intelligent Contracts

CohortOverlapBounds computes exact lower and upper headcounts for any combination of membership in three overlapping cohorts. It returns a feasible population table that attains each endpoint. Readers can verify both tables against the published marginal and pairwise totals.

The leader and validators independently fetch the complete commit-pinned report, verify its SHA-256, and use an LLM to extract the six current headcounts. Consensus compares the complete evidence and all six counts exactly. The contract derives a feasible interval for triple membership and uses its endpoints to answer queries.

The fictional fixtures have the same population and cohort totals. Different pairwise counts change the triple-overlap bounds from 0–3 to 3–5. The bounds for membership in at least one cohort change from 15–18 to 14–16. Missing or contradictory counts leave the report unresolved or inconsistent.

StudioNet finalized both accepted reports with validator majority agreement. The live checks verified all four bounds, all eight endpoint tables and the deployed source. Five direct tests passed. The original revised fixture returned an acquisition or interpretation error. A clarified revision with the same counts passed on the existing deployment, and the proof records both receipts.

- [Repository](https://github.com/mahdiaqal/cohort-overlap-bounds)
- [StudioNet contract](https://explorer-studio.genlayer.com/address/0xB16D0F52E6fBC7A4F75E543F0521B70f9DdA1453)
- [Live proof and receipts](LIVE_PROOFS.md)
