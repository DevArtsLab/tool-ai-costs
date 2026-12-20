// Per-feature daily USD budgets. Check before dispatch; alert at 80%,
// block at 100%. Alert fires once per feature per day.

import type { Ledger } from "./ledger.ts";

export interface AlertEvent {
  feature: string;
  spent: number;
  limit: number;
  pct: number;
}

export interface BudgetCheck {
  allowed: boolean;
  spent: number | null;
  limit: number | null;
  pct: number | null;
}

export interface Budgets {
  check(feature: string): BudgetCheck;
  setLimit(feature: string, usdPerDay: number): void;
}

export function createBudgets(
  ledger: Ledger,
  {
    limits = {},
    alertAt = 0.8,
    onAlert,
  }: {
    limits?: Record<string, number>;
    alertAt?: number;
    onAlert?: (event: AlertEvent) => void;
  } = {},
): Budgets {
  const alerted = new Set<string>(); // `${feature}|${date}`

  return {
    check(feature) {
      const limit = limits[feature];
      if (limit == null) return { allowed: true, spent: null, limit: null, pct: null };
      const spent = ledger.spendToday(feature);
      const pct = limit > 0 ? spent / limit : 1;
      const key = `${feature}|${new Date().toISOString().slice(0, 10)}`;
      if (pct >= alertAt && !alerted.has(key)) {
        alerted.add(key);
        onAlert?.({ feature, spent, limit, pct });
      }
      return { allowed: spent < limit, spent, limit, pct };
    },
    setLimit(feature, usdPerDay) {
      limits[feature] = usdPerDay;
    },
  };
}
