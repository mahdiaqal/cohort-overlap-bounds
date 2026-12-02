import hashlib
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[1]
PREFIX = "mahdiaqal/cohort-overlap-bounds/" + "a" * 40 + "/fixtures/"
BASELINE = {"A": 10, "B": 9, "C": 8, "AB": 5, "AC": 4, "BC": 3}
REVISED = {**BASELINE, "AC": 6, "BC": 5}
COHORTS = (4, 2, 1, 6, 5, 3)


@pytest.fixture
def index(direct_deploy):
    instance = direct_deploy(str(ROOT / "contracts/CohortOverlapBounds.py"))
    return instance, sys.modules[type(instance._instance).__module__]


def mock(vm, name, counts, tampered=False):
    body = (ROOT / "fixtures" / (name + ".json")).read_bytes()
    path = PREFIX + name + ".json"
    vm.clear_mocks()
    vm.mock_web(re.escape("https://raw.githubusercontent.com/" + path) + "$", {
        "method": "GET", "response": {"status": 200, "headers": {}, "body": body + (b" " if tampered else b"")},
    })
    vm.mock_llm(r".*COHORT OVERLAP EXTRACTION.*", json.dumps({"counts": counts}))
    return path, hashlib.sha256(body).hexdigest()


def margins(cells):
    return tuple(sum(cells[i] for i in range(8) if i & bits == bits) for bits in COHORTS)


@pytest.mark.parametrize(("name", "counts", "triple", "union"), [
    ("baseline", BASELINE, (0, 3), (15, 18)),
    ("revised", REVISED, (3, 5), (14, 16)),
])
def test_current_counts_control_bounds(index, direct_vm, name, counts, triple, union):
    contract, module = index
    args = mock(direct_vm, name, counts)
    key = contract.index_report(*args)
    assert key == args[1]
    assert direct_vm.run_validator()
    assert contract.get_report(key)["counts"] == counts
    for mask, expected in ((128, triple), (254, union)):
        result = contract.query(key, mask)
        assert (result["minimum"], result["maximum"]) == expected
        for label in ("minimum", "maximum"):
            cells = result[label + "_cells"]
            assert min(cells) >= 0 and sum(cells) == 20
            assert margins(cells) == tuple(counts[field] for field in module.METRICS)
            assert sum(cells[i] for i in range(8) if mask & (1 << i)) == result[label]


def test_validator_checks_margins_and_full_bytes(index, direct_vm):
    contract, _ = index
    args = mock(direct_vm, "baseline", BASELINE)
    contract.index_report(*args)
    mock(direct_vm, "baseline", REVISED)
    assert not direct_vm.run_validator()
    mock(direct_vm, "baseline", BASELINE, tampered=True)
    assert not direct_vm.run_validator()
    assert contract.index_report(*args) == args[1]


def test_unknown_and_inconsistent_reports_provide_no_bounds(index, direct_vm):
    contract, _ = index
    unknown = contract.index_report(*mock(direct_vm, "baseline", None))
    inconsistent = contract.index_report(*mock(direct_vm, "revised", {**BASELINE, "AB": 11}))
    assert contract.query(unknown, 128) == {"status": "UNKNOWN"}
    assert contract.query(inconsistent, 128) == {"status": "INCONSISTENT"}


def compositions(total, size):
    if size == 1:
        yield (total,)
        return
    for first in range(total + 1):
        for tail in compositions(total - first, size - 1):
            yield (first, *tail)


def test_every_query_mask_against_enumerated_four_person_populations(index):
    _, module = index
    groups = defaultdict(list)
    for cells in compositions(4, 8):
        groups[margins(cells)].append(cells)
    assert sum(map(len, groups.values())) == 330
    for headcounts, possibilities in groups.items():
        model = module.compile_cells(4, dict(zip(module.METRICS, headcounts)))
        for mask in range(256):
            selected = [i for i in range(8) if mask & (1 << i)]
            actual = module.bounds(model, mask)
            totals = [sum(cells[i] for i in selected) for cells in possibilities]
            assert actual["minimum"] == min(totals)
            assert actual["maximum"] == max(totals)
            assert tuple(actual["minimum_cells"]) in possibilities
            assert tuple(actual["maximum_cells"]) in possibilities
