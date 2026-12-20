"""Per-feature daily USD budgets. Check before dispatch; alert at 80%,
block at 100%. Alert fires once per feature per day.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timezone

from .ledger import Ledger


@dataclass(frozen=True)
class AlertEvent:
    feature: str
    spent: float
    limit: float
    pct: float


@dataclass(frozen=True)
class BudgetCheck:
    allowed: bool
    spent: float | None
    limit: float | None
    pct: float | None


class Budgets:
    def __init__(
        self,
        ledger: Ledger,
        limits: dict[str, float],
        alert_at: float = 0.8,
        on_alert: Callable[[AlertEvent], None] | None = None,
    ) -> None:
        self._ledger = ledger
        self._limits = limits
        self._alert_at = alert_at
        self._on_alert = on_alert
        self._alerted: set[tuple[str, date]] = set()

    def check(self, feature: str) -> BudgetCheck:
        limit = self._limits.get(feature)
        if limit is None:
            return BudgetCheck(allowed=True, spent=None, limit=None, pct=None)
        spent = self._ledger.spend_today(feature)
        pct = spent / limit if limit > 0 else 1.0
        # UTC day key, matching the ledger's UTC ts.
        key = (feature, datetime.now(timezone.utc).date())
        if pct >= self._alert_at and key not in self._alerted:
            self._alerted.add(key)
            if self._on_alert:
                self._on_alert(AlertEvent(feature=feature, spent=spent, limit=limit, pct=pct))
        return BudgetCheck(allowed=spent < limit, spent=spent, limit=limit, pct=pct)

    def set_limit(self, feature: str, usd_per_day: float) -> None:
        self._limits[feature] = usd_per_day


def create_budgets(
    ledger: Ledger,
    limits: dict[str, float] | None = None,
    alert_at: float = 0.8,
    on_alert: Callable[[AlertEvent], None] | None = None,
) -> Budgets:
    return Budgets(ledger, limits or {}, alert_at, on_alert)
