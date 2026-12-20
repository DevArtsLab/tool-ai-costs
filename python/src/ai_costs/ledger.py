"""Lab-owned call ledger. One sqlite file per app (gitignored).
Every provider call writes one row: feature, model, tokens, computed cost.
The schema below is the shared contract across language ports (LAB-ADR-0004).
"""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass

# Contract version per foundation reference/ai-cost-telemetry-contract.md.
SCHEMA_VERSION = 1

SCHEMA = """
CREATE TABLE IF NOT EXISTS ai_calls (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  feature TEXT NOT NULL,
  customer TEXT,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cache_write_tokens INTEGER DEFAULT 0,
  cache_read_tokens INTEGER DEFAULT 0,
  cost_usd REAL,
  cache_hit INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER,
  status TEXT NOT NULL DEFAULT 'ok',
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_calls_feature_ts ON ai_calls(feature, ts);

CREATE TABLE IF NOT EXISTS response_cache (
  key TEXT PRIMARY KEY,
  feature TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL
);
"""


@dataclass(frozen=True)
class CallEntry:
    feature: str
    provider: str
    model: str
    customer: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    cache_write_tokens: int = 0
    cache_read_tokens: int = 0
    cost_usd: float | None = None
    cache_hit: bool = False
    latency_ms: int | None = None
    status: str = "ok"
    error: str | None = None


@dataclass(frozen=True)
class ReportRow:
    feature: str
    calls: int
    input_tokens: int | None
    output_tokens: int | None
    cost_usd: float | None
    cache_hits: int


class Ledger:
    def __init__(self, db: sqlite3.Connection) -> None:
        self.db = db

    def record(self, e: CallEntry) -> None:
        self.db.execute(
            """
            INSERT INTO ai_calls
              (feature, customer, provider, model, input_tokens, output_tokens,
               cache_write_tokens, cache_read_tokens, cost_usd, cache_hit,
               latency_ms, status, error)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                e.feature,
                e.customer,
                e.provider,
                e.model,
                e.input_tokens,
                e.output_tokens,
                e.cache_write_tokens,
                e.cache_read_tokens,
                e.cost_usd,
                1 if e.cache_hit else 0,
                e.latency_ms,
                e.status,
                e.error,
            ),
        )
        self.db.commit()

    def spend_today(self, feature: str) -> float:
        """USD spent by one feature since UTC midnight."""
        row = self.db.execute(
            """
            SELECT COALESCE(SUM(cost_usd),0) FROM ai_calls
            WHERE feature = ? AND date(ts) = date('now')
            """,
            (feature,),
        ).fetchone()
        return float(row[0])

    def report(self, days: int = 7) -> list[ReportRow]:
        """Rank features by cost over a window. The step-2 report."""
        rows = self.db.execute(
            """
            SELECT feature, COUNT(*), SUM(input_tokens), SUM(output_tokens),
                   SUM(cost_usd), SUM(cache_hit)
            FROM ai_calls
            WHERE ts >= datetime('now', '-' || ? || ' days')
            GROUP BY feature ORDER BY cost_usd DESC
            """,
            (days,),
        ).fetchall()
        return [
            ReportRow(
                feature=str(r[0]),
                calls=int(r[1]),
                input_tokens=r[2],
                output_tokens=r[3],
                cost_usd=r[4],
                cache_hits=int(r[5]),
            )
            for r in rows
        ]

    def close(self) -> None:
        self.db.close()


def open_ledger(path: str = "ai-costs.sqlite") -> Ledger:
    db = sqlite3.connect(path)
    version = int(db.execute("PRAGMA user_version").fetchone()[0])
    if version > SCHEMA_VERSION:
        db.close()
        raise RuntimeError(
            f"ai-costs ledger schema v{version} is newer than this port implements "
            f"(v{SCHEMA_VERSION})"
        )
    db.executescript(SCHEMA)
    if version == 0:
        db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    return Ledger(db)
