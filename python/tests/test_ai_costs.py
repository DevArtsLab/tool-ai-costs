import pytest

from ai_costs import (
    BudgetExceededError,
    cache_key,
    compute_cost,
    create_meter,
    extract_usage,
)


def test_usage_extraction_anthropic_and_openai() -> None:
    assert extract_usage("anthropic", {
        "usage": {"input_tokens": 100, "output_tokens": 40, "cache_read_input_tokens": 500},
    }) == extract_usage("openai", {
        "usage": {
            "prompt_tokens": 600,
            "completion_tokens": 40,
            "prompt_tokens_details": {"cached_tokens": 500},
        },
    })
    u = extract_usage("anthropic", {"usage": {"input_tokens": 100, "output_tokens": 40,
                                            "cache_read_input_tokens": 500}})
    assert u is not None
    assert (u.input_tokens, u.output_tokens, u.cache_read_tokens) == (100, 40, 500)


def test_cost_prefix_matched_and_unknown() -> None:
    from ai_costs import Usage
    cost = compute_cost("claude-haiku-4-5", Usage(input_tokens=1_000_000, output_tokens=1_000_000))
    assert cost == pytest.approx(6.0)
    assert compute_cost("unknown-model", Usage(input_tokens=1_000_000)) is None


def test_meter_records_tokens_and_cost(tmp_path) -> None:
    meter = create_meter(db_path=str(tmp_path / "m1.sqlite"))
    out = meter.call(
        feature="genui-spec",
        provider="anthropic",
        model="claude-haiku-4-5",
        execute=lambda: {"usage": {"input_tokens": 1000, "output_tokens": 200}},
    )
    assert out.usage is not None and out.usage.input_tokens == 1000
    assert out.cost_usd is not None and out.cost_usd > 0
    rows = meter.ledger.report(days=1)
    assert rows[0].feature == "genui-spec"
    assert rows[0].calls == 1
    meter.close()


def test_response_cache_skips_second_execute(tmp_path) -> None:
    meter = create_meter(db_path=str(tmp_path / "m2.sqlite"))
    executions = {"n": 0}

    def execute() -> dict[str, object]:
        executions["n"] += 1
        return {"usage": {"prompt_tokens": 10, "completion_tokens": 5}, "echo": "ok"}

    args = {
        "feature": "f",
        "provider": "openai",
        "model": "gpt-4o-mini",
        "request_body": {"messages": [{"role": "user", "content": "hi"}]},
        "execute": execute,
    }
    a = meter.call(**args)  # type: ignore[arg-type]
    b = meter.call(**args)  # type: ignore[arg-type]
    assert executions["n"] == 1
    assert b.cached is True
    assert a.result["echo"] == b.result["echo"]
    meter.close()


def test_cache_key_stable_across_ordering() -> None:
    assert cache_key("p", "m", {"a": 1, "b": [2, 3]}) == cache_key("p", "m", {"b": [2, 3], "a": 1})


def test_budget_alert_at_80_block_at_100(tmp_path) -> None:
    alerts = []
    meter = create_meter(
        db_path=str(tmp_path / "m3.sqlite"),
        limits={"expensive": 0.001},
        on_alert=alerts.append,
    )

    def call() -> None:
        meter.call(
            feature="expensive",
            provider="anthropic",
            model="claude-opus-4-5",
            execute=lambda: {"usage": {"input_tokens": 100, "output_tokens": 0}},
        )

    call()  # 100 * $15/1M = $0.0015 -> spent over limit
    with pytest.raises(BudgetExceededError):
        call()  # next check alerts + blocks
    assert len(alerts) == 1
    assert alerts[0].feature == "expensive"
    meter.close()


def test_usage_fallback_picks_matching_shape() -> None:
    from ai_costs import Usage
    got = extract_usage("openrouter", {"usage": {"input_tokens": 100, "output_tokens": 40}})
    assert got == Usage(input_tokens=100, output_tokens=40)
    assert extract_usage("openrouter", {"usage": {}}) is None


def test_cache_hit_same_day_expiry(tmp_path) -> None:
    meter = create_meter(db_path=str(tmp_path / "m5.sqlite"), cache_ttl_seconds=3600)
    executions = {"n": 0}

    def execute() -> dict[str, object]:
        executions["n"] += 1
        return {"usage": {"prompt_tokens": 10, "completion_tokens": 5}, "echo": "ok"}

    args = {
        "feature": "f",
        "provider": "openrouter",
        "model": "openrouter/free",
        "request_body": {"messages": [{"role": "user", "content": "hi"}]},
        "execute": execute,
    }
    meter.call(**args)  # type: ignore[arg-type]
    b = meter.call(**args)  # type: ignore[arg-type]
    assert executions["n"] == 1
    assert b.cached is True
    meter.close()


def test_cached_null_body_is_a_hit(tmp_path) -> None:
    meter = create_meter(db_path=str(tmp_path / "m6.sqlite"))
    args = {
        "feature": "f",
        "provider": "p",
        "model": "m",
        "request_body": {"q": 1},
        "execute": lambda: None,
    }
    a = meter.call(**args)  # type: ignore[arg-type]
    b = meter.call(**args)  # type: ignore[arg-type]
    assert a.result is None and b.result is None
    assert b.cached is True
    meter.close()


def test_routing_model_for(tmp_path) -> None:
    import json
    from ai_costs import model_for
    table = tmp_path / "routing.json"
    table.write_text(json.dumps({"genui-spec": "openrouter/free"}))
    assert model_for("genui-spec", path=str(table)) == "openrouter/free"
    assert model_for("other", fallback="fb", path=str(table)) == "fb"
    assert model_for("other", path=str(tmp_path / "missing.json")) is None


def test_errors_recorded_not_swallowed(tmp_path) -> None:
    meter = create_meter(db_path=str(tmp_path / "m4.sqlite"))

    def boom() -> None:
        raise RuntimeError("provider down")

    with pytest.raises(RuntimeError):
        meter.call(feature="f", provider="openai", model="gpt-4o", execute=boom)
    row = meter.ledger.db.execute(
        "SELECT status, error FROM ai_calls ORDER BY id DESC LIMIT 1"
    ).fetchone()
    assert row[0] == "error"
    assert "provider down" in row[1]
    meter.close()


def test_cross_port_stable_json() -> None:
    """The stable string must match the TS port byte-for-byte, including
    raw (unescaped) non-ASCII."""
    from ai_costs.cache import stable_json
    body = {"b": "héllo", "a": [1, {"x": None, "y": True}]}
    assert stable_json(body) == '{"a":[1,{"x":null,"y":true}],"b":"héllo"}'
