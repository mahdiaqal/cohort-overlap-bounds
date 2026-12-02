# CohortOverlapBounds

CohortOverlapBounds computes sharp integer bounds for three overlapping groups when a report gives the group totals and pairwise intersections. It returns complete membership tables that attain both endpoints.

`index_report(coordinate, commitment)` accepts a full GitHub commit path and the SHA-256 of a JSON document with a population count and a prose report. The leader and validators independently fetch the full source, check its digest, and use an LLM to interpret the six current headcounts. Exact agreement covers all six counts and the complete evidence. Pair counts include people who also belong to the third group.

`get_report(commitment)` returns the agreed evidence and compiled model. Each of the eight exclusive membership cells is an affine function of the triple overlap. Requiring each cell to be nonnegative gives a closed integer interval. Every integer in that interval yields a feasible population, which makes the query bounds exact.

`query(commitment, mask)` selects cells using the mask's eight bits. Cell order is `000, 001, 010, 011, 100, 101, 110, 111` with A, B, C as the membership bits. Mask 128 selects membership in all three groups. Mask 254 selects membership in at least one. The query evaluates the two feasible endpoint tables and returns the lower and upper totals with witnesses. Unresolved and contradictory reports return their status without a bound.

The fictional fixtures hold the population and individual cohort totals fixed. Different published pairwise totals change the triple overlap bounds from 0–3 to 3–5. The contract analyzes the published headcounts.

Install `requirements-dev.txt`, then run `python -m pytest tests -q` and `genvm-lint check contracts/CohortOverlapBounds.py`.
