# StudioNet verification

- [Deployed contract](https://explorer-studio.genlayer.com/address/0xB16D0F52E6fBC7A4F75E543F0521B70f9DdA1453)
- [Deployed source](https://github.com/mahdiaqal/cohort-overlap-bounds/blob/bf591b3c12c04d18beb3707f27de96346805507f/contracts/CohortOverlapBounds.py)
- [Receipt data, source reports and witness tables](PROOFS.json)

StudioNet finalized the deployment and both accepted reports with validator majority agreement. The deployed code matched the published source. The verification script checked each witness table against the source population, the three cohort totals, the three inclusive pair counts and the claimed endpoint.

| Operation | Receipt |
| --- | --- |
| Deployment | [StudioNet transaction](https://explorer-studio.genlayer.com/transactions/0x8c13ec4bca0229044f1960910d16160b9dcd8012d16d556189ffcaa755c3692f) |
| Baseline report | [StudioNet transaction](https://explorer-studio.genlayer.com/transactions/0x82d615281431c2a70f42304cb646b433dc6d8fe6740f870b1fb41a6c059f0418) |
| Clarified revised report | [StudioNet transaction](https://explorer-studio.genlayer.com/transactions/0x3d4e948583914c1937cd9a56cb65b1e0db2ac7d0bee08fd6d96e6d35f56e4a4e) |

| Report | In all three cohorts | In at least one cohort |
| --- | ---: | ---: |
| Baseline | 0–3 | 15–18 |
| Clarified revised | 3–5 | 14–16 |

The original revised fixture returned an acquisition or interpretation error. The clarified fixture presents the same counts in explicitly labeled final and archived paragraphs. The existing deployment accepted the clarified version. [Original revised-report receipt](https://explorer-studio.genlayer.com/transactions/0x3c7cb2fa1bc5fff300a3fea4152b0293068036e525496b18a168b0100a80b2a4)

Run `npm ci` and `node scripts/live.mjs --verify-only` to recheck the accepted receipts and onchain results.
