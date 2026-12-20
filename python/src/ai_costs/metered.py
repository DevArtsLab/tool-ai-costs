"""The wrapper every AI call goes through (LAB-ADR-0003 items 1, 2, 4).
Flow: budget check -> response cache -> execute -> extract usage ->
compute cost -> record -> return.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Generic, TypeVar

from .budget import AlertEvent, Budgets, create_budgets
from .cache import CACHE_MISS, ResponseCache, cache_key, create_response_cache
from .ledger import CallEntry, Ledger, open_ledger
from .pricing import compute_cost
from .usage import Usage, extract_usage

T = TypeVar("T")


class BudgetExceededError(Exception):
    def __init__(self, feature: str, spent: float, limit: float) -> None:
        super().__init__(
            f'AI budget exceeded for feature "{feature}": ${spent:.4f} of ${limit}'
        )
        self.feature = feature
        self.spent = spent
        self.limit = limit


@dataclass(frozen=True)
class CallResult(Generic[T]):
    result: T
    cached: bool
    usage: Usage | None
    cost_usd: float | None


class Meter:
    def __init__(
        self,
        ledger: Ledger,
        budgets: Budgets,
        response_cache: ResponseCache,
    ) -> None:
        self.ledger = ledger
        self.budgets = budgets
        self.response_cache = response_cache

    def call(
        self,
        *,
        feature: str,
        provider: str,
        model: str,
        execute: Callable[[], T],
        customer: str | None = None,
        request_body: Any = None,
        cacheable: bool = True,
        usage_fn: Callable[[T], Usage | None] | None = None,
    ) -> CallResult[T]:
        gate = self.budgets.check(feature)
        if not gate.allowed:
            assert gate.spent is not None and gate.limit is not None
            raise BudgetExceededError(feature, gate.spent, gate.limit)

        key = cache_key(provider, model, request_body) if cacheable and request_body is not None else None
        if key:
            hit = self.response_cache.get(key)
            if hit is not CACHE_MISS:
                self.ledger.record(
                    CallEntry(
                        feature=feature,
                        customer=customer,
                        provider=provider,
                        model=model,
                        cache_hit=True,
                        input_tokens=0,
                        output_tokens=0,
                        cost_usd=0.0,
                    )
                )
                return CallResult(result=hit, cached=True, usage=None, cost_usd=0.0)

        started = time.monotonic()
        try:
            response = execute()
        except Exception as err:
            self.ledger.record(
                CallEntry(
                    feature=feature,
                    customer=customer,
                    provider=provider,
                    model=model,
                    status="error",
                    error=str(err)[:500],
                    latency_ms=int((time.monotonic() - started) * 1000),
                )
            )
            raise

        usage = usage_fn(response) if usage_fn else extract_usage(provider, response)
        cost_usd = compute_cost(model, usage) if usage else None
        self.ledger.record(
            CallEntry(
                feature=feature,
                customer=customer,
                provider=provider,
                model=model,
                input_tokens=usage.input_tokens if usage else None,
                output_tokens=usage.output_tokens if usage else None,
                cache_write_tokens=usage.cache_write_tokens if usage else 0,
                cache_read_tokens=usage.cache_read_tokens if usage else 0,
                cost_usd=cost_usd,
                latency_ms=int((time.monotonic() - started) * 1000),
            )
        )
        if key:
            self.response_cache.set(key, feature=feature, provider=provider, model=model, body=response)
        return CallResult(result=response, cached=False, usage=usage, cost_usd=cost_usd)

    def close(self) -> None:
        self.ledger.close()


def create_meter(
    db_path: str = "ai-costs.sqlite",
    limits: dict[str, float] | None = None,
    alert_at: float = 0.8,
    on_alert: Callable[[AlertEvent], None] | None = None,
    cache_ttl_seconds: int = 86400,
) -> Meter:
    ledger = open_ledger(db_path)
    budgets = create_budgets(ledger, limits, alert_at, on_alert)
    response_cache = create_response_cache(ledger.db, cache_ttl_seconds)
    return Meter(ledger, budgets, response_cache)
