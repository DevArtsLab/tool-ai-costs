"""Normalize token usage from provider response shapes into one record.

cache_write/cache_read are separate counts (not included in input_tokens).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, cast


@dataclass(frozen=True)
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    cache_write_tokens: int = 0
    cache_read_tokens: int = 0


def _as_dict(u: Any) -> dict[str, Any] | None:
    """Coerce a provider usage object (dict or SDK object) to a typed dict."""
    if isinstance(u, dict):
        return cast(dict[str, Any], u)
    if u is None:
        return None
    model_dump = getattr(u, "model_dump", None)
    if callable(model_dump):
        dumped: Any = model_dump()
        return cast(dict[str, Any], dumped) if isinstance(dumped, dict) else None
    if hasattr(u, "__dict__"):
        return cast(dict[str, Any], vars(u))
    return None


def _from_anthropic(u: Any) -> Usage | None:
    d = _as_dict(u)
    if d is None:
        return None
    keys = ("input_tokens", "output_tokens", "cache_creation_input_tokens",
            "cache_read_input_tokens")
    if all(d.get(k) is None for k in keys):
        return None
    return Usage(
        input_tokens=int(d.get("input_tokens") or 0),
        output_tokens=int(d.get("output_tokens") or 0),
        cache_write_tokens=int(d.get("cache_creation_input_tokens") or 0),
        cache_read_tokens=int(d.get("cache_read_input_tokens") or 0),
    )


def _from_openai(u: Any) -> Usage | None:
    d = _as_dict(u)
    if d is None:
        return None
    keys = ("prompt_tokens", "completion_tokens", "prompt_tokens_details")
    if all(d.get(k) is None for k in keys):
        return None
    details = _as_dict(d.get("prompt_tokens_details")) or {}
    cached = int(details.get("cached_tokens") or 0)
    return Usage(
        input_tokens=int(d.get("prompt_tokens") or 0) - cached,
        output_tokens=int(d.get("completion_tokens") or 0),
        cache_write_tokens=0,
        cache_read_tokens=cached,
    )


def extract_usage(provider: str, response: Any) -> Usage | None:
    """Pull a Usage record out of an Anthropic or OpenAI-shaped response
    (dict or SDK object with a ``usage`` attribute)."""
    rd = _as_dict(response)
    if rd is None:
        return None
    u = rd.get("usage")
    if provider == "anthropic":
        return _from_anthropic(u)
    if provider == "openai":
        return _from_openai(u)
    return _from_openai(u) or _from_anthropic(u)
