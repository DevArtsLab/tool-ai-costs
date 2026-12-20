"""Golden-vector contract tests (foundation reference/ai-cost-telemetry-contract.md).
Every port must pass these vectors; a port change that alters output
requires a SCHEMA_VERSION bump, not an edited vector.
"""

import json
from pathlib import Path
from typing import Any

import pytest

from ai_costs import SCHEMA_VERSION, Usage, cache_key, compute_cost, extract_usage

VECTORS = Path(__file__).resolve().parents[2] / "conformance"


def _load(name: str) -> list[dict[str, Any]]:
    result: Any = json.loads((VECTORS / name).read_text())
    return result


@pytest.mark.parametrize("v", _load("cache-keys.json"), ids=lambda v: v["name"])
def test_cache_key_digests(v: dict[str, Any]) -> None:
    assert cache_key(v["provider"], v["model"], v["request_body"]) == v["sha256"]


@pytest.mark.parametrize("v", _load("usage.json"), ids=lambda v: v["name"])
def test_usage_extraction(v: dict[str, Any]) -> None:
    got = extract_usage(v["provider"], v["response"])
    if v["expected"] is None:
        assert got is None
        return
    e = v["expected"]
    assert got == Usage(
        input_tokens=e["input_tokens"],
        output_tokens=e["output_tokens"],
        cache_write_tokens=e["cache_write_tokens"],
        cache_read_tokens=e["cache_read_tokens"],
    )


@pytest.mark.parametrize("v", _load("costs.json"), ids=lambda v: v["name"])
def test_cost_computation(v: dict[str, Any]) -> None:
    u = v["usage"]
    got = compute_cost(v["model"], Usage(
        input_tokens=u["input_tokens"],
        output_tokens=u["output_tokens"],
        cache_write_tokens=u["cache_write_tokens"],
        cache_read_tokens=u["cache_read_tokens"],
    ))
    if v["expected_cost_usd"] is None:
        assert got is None
    else:
        assert got == pytest.approx(v["expected_cost_usd"], abs=1e-9)


def test_schema_version_positive_int() -> None:
    assert isinstance(SCHEMA_VERSION, int) and SCHEMA_VERSION >= 1
