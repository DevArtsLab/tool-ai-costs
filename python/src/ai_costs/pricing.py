"""USD per 1M tokens. Decaying fact: verify against provider pricing pages
before relying on computed costs (foundation reference/research-policy).
Last verified: 2026-11-23. Override or extend with register_pricing().
"""

from __future__ import annotations

from dataclasses import dataclass

from .usage import Usage


@dataclass(frozen=True)
class ModelPricing:
    input: float
    output: float
    cache_write: float | None = None
    cache_read: float | None = None


TABLE: dict[str, ModelPricing] = {
    "claude-opus-4-5": ModelPricing(input=15, output=75, cache_write=18.75, cache_read=1.5),
    "claude-sonnet-4-5": ModelPricing(input=3, output=15, cache_write=3.75, cache_read=0.3),
    "claude-haiku-4-5": ModelPricing(input=1, output=5, cache_write=1.25, cache_read=0.1),
    "gpt-4o": ModelPricing(input=2.5, output=10, cache_read=1.25),
    "gpt-4o-mini": ModelPricing(input=0.15, output=0.6, cache_read=0.075),
}


def register_pricing(entries: dict[str, ModelPricing]) -> None:
    TABLE.update(entries)


def pricing_for(model: str) -> ModelPricing | None:
    if model in TABLE:
        return TABLE[model]
    # Prefix match so dated variants (claude-opus-4-5-20251101) resolve.
    for key, rates in TABLE.items():
        if model.startswith(key):
            return rates
    return None


def compute_cost(model: str, usage: Usage) -> float | None:
    rates = pricing_for(model)
    if rates is None:
        return None  # unknown model: record tokens, cost stays null
    per = 1e6
    return (
        usage.input_tokens * rates.input
        + usage.output_tokens * rates.output
        + usage.cache_write_tokens * (rates.cache_write or rates.input)
        + usage.cache_read_tokens * (rates.cache_read or rates.input)
    ) / per
