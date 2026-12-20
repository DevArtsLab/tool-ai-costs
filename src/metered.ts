// The wrapper every AI call goes through (LAB-ADR-0003 items 1, 2, 4).
// Flow: budget check -> response cache -> execute -> extract usage ->
// compute cost -> record -> return.

import { openLedger, type Ledger } from "./ledger.ts";
import { createBudgets, type Budgets, type AlertEvent } from "./budget.ts";
import { createResponseCache, cacheKey, type ResponseCache } from "./cache.ts";
import { extractUsage, type Usage } from "./usage.ts";
import { computeCost } from "./pricing.ts";

export class BudgetExceededError extends Error {
  readonly feature: string;
  readonly spent: number;
  readonly limit: number;
  constructor(feature: string, spent: number, limit: number) {
    super(`AI budget exceeded for feature "${feature}": $${spent.toFixed(4)} of $${limit}`);
    this.name = "BudgetExceededError";
    this.feature = feature;
    this.spent = spent;
    this.limit = limit;
  }
}

export interface CallOptions<T> {
  feature: string;
  customer?: string | null;
  provider: string;
  model: string;
  requestBody?: unknown; // for response-cache key; pass the params sent to the API
  cacheable?: boolean;
  execute: () => Promise<T>;
  usageFn?: (response: T) => Usage | null;
}

export interface CallResult<T> {
  result: T;
  cached: boolean;
  usage: Usage | null;
  costUsd: number | null;
}

export interface MeterOptions {
  dbPath?: string;
  limits?: Record<string, number>;
  alertAt?: number;
  onAlert?: (event: AlertEvent) => void;
  cacheTtlSeconds?: number;
}

export interface Meter {
  readonly ledger: Ledger;
  readonly budgets: Budgets;
  readonly responseCache: ResponseCache;
  call<T>(opts: CallOptions<T>): Promise<CallResult<T>>;
  close(): void;
}

export function createMeter({
  dbPath = "ai-costs.sqlite",
  limits = {},
  alertAt = 0.8,
  onAlert,
  cacheTtlSeconds = 86400,
}: MeterOptions = {}): Meter {
  const ledger = openLedger(dbPath);
  const budgets = createBudgets(ledger, { limits, alertAt, onAlert });
  const responseCache = createResponseCache(ledger.db, { ttlSeconds: cacheTtlSeconds });

  return {
    ledger,
    budgets,
    responseCache,

    async call<T>({
      feature,
      customer,
      provider,
      model,
      requestBody,
      cacheable = true,
      execute,
      usageFn,
    }: CallOptions<T>): Promise<CallResult<T>> {
      const gate = budgets.check(feature);
      if (!gate.allowed) throw new BudgetExceededError(feature, gate.spent!, gate.limit!);

      const key =
        cacheable && requestBody != null ? cacheKey(provider, model, requestBody) : null;
      if (key) {
        const hit = responseCache.get(key);
        if (hit !== undefined) {
          ledger.record({
            feature,
            customer,
            provider,
            model,
            cacheHit: true,
            inputTokens: 0,
            outputTokens: 0,
            costUsd: 0,
          });
          return { result: hit as T, cached: true, usage: null, costUsd: 0 };
        }
      }

      const started = Date.now();
      try {
        const response = await execute();
        const usage = usageFn ? usageFn(response) : extractUsage(provider, response);
        const costUsd = usage ? computeCost(model, usage) : null;
        ledger.record({
          feature,
          customer,
          provider,
          model,
          ...(usage ?? {}),
          costUsd,
          latencyMs: Date.now() - started,
        });
        if (key) responseCache.set(key, { feature, provider, model, body: response });
        return { result: response, cached: false, usage, costUsd };
      } catch (err) {
        ledger.record({
          feature,
          customer,
          provider,
          model,
          status: "error",
          error: String(err instanceof Error ? err.message : err).slice(0, 500),
          latencyMs: Date.now() - started,
        });
        throw err;
      }
    },

    close() {
      ledger.close();
    },
  };
}
