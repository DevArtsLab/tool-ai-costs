"""Response cache for identical requests, stored in the ledger db.

Key: sha256(provider | model | stable request body).
stable = JSON, sorted keys, no whitespace, raw UTF-8 (ensure_ascii=False)
to produce identical digests as the TypeScript port (shared contract).
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
from typing import Any

_NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')"
CACHE_MISS: Any = object()
"""Sentinel returned by ResponseCache.get when no row exists; a stored JSON
null is a valid hit and must not read as a miss."""


def stable_json(body: Any) -> str:
    """Stable request form used in cache keys: sorted keys, compact
    separators, raw UTF-8. Must match the TS port byte-for-byte."""
    if isinstance(body, str):
        return body
    return json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def cache_key(provider: str, model: str, request_body: Any) -> str:
    return hashlib.sha256(
        f"{provider}|{model}|{stable_json(request_body)}".encode()
    ).hexdigest()


class ResponseCache:
    def __init__(self, db: sqlite3.Connection, ttl_seconds: int = 86400) -> None:
        self._db = db
        self._ttl = ttl_seconds

    def get(self, key: str) -> Any:
        row = self._db.execute(
            f"""
            SELECT body FROM response_cache
            WHERE key = ? AND expires_at > {_NOW}
            """,
            (key,),
        ).fetchone()
        return json.loads(row[0]) if row else CACHE_MISS

    def set(self, key: str, *, feature: str, provider: str, model: str, body: Any) -> None:
        self._db.execute(
            f"DELETE FROM response_cache WHERE expires_at <= {_NOW}"
        )
        self._db.execute(
            f"""
            INSERT OR REPLACE INTO response_cache
              (key, feature, provider, model, body, expires_at)
            VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now','+' || ? || ' seconds'))
            """,
            (key, feature, provider, model, json.dumps(body, ensure_ascii=False), self._ttl),
        )
        self._db.commit()


def create_response_cache(db: sqlite3.Connection, ttl_seconds: int = 86400) -> ResponseCache:
    return ResponseCache(db, ttl_seconds)


def cacheable_system(text: str) -> list[dict[str, Any]]:
    """Anthropic prompt caching: mark repeated instruction blocks cacheable."""
    return [{"type": "text", "text": text, "cache_control": {"type": "ephemeral"}}]
