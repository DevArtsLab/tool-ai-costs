// Lab-owned call ledger. One sqlite file per app (gitignored).
// Every provider call writes one row: feature, model, tokens, computed cost.
// The schema below is the shared contract across language ports (LAB-ADR-0004).

import { DatabaseSync } from "node:sqlite";

// Contract version per foundation reference/ai-cost-telemetry-contract.md.
export const SCHEMA_VERSION = 1;

export const SCHEMA = `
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
`;

export interface CallEntry {
  feature: string;
  customer?: string | null;
  provider: string;
  model: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cacheWriteTokens?: number;
  cacheReadTokens?: number;
  costUsd?: number | null;
  cacheHit?: boolean;
  latencyMs?: number | null;
  status?: "ok" | "error" | string;
  error?: string | null;
}

export interface ReportRow {
  feature: string;
  calls: number;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | null;
  cache_hits: number;
}

export interface Ledger {
  readonly db: DatabaseSync;
  record(e: CallEntry): void;
  spendToday(feature: string): number;
  report(opts?: { days?: number }): ReportRow[];
  close(): void;
}

export function openLedger(path = "ai-costs.sqlite"): Ledger {
  const db = new DatabaseSync(path);
  const { user_version: version } = db.prepare("PRAGMA user_version").get() as {
    user_version: number;
  };
  if (version > SCHEMA_VERSION) {
    db.close();
    throw new Error(
      `ai-costs ledger schema v${version} is newer than this port implements (v${SCHEMA_VERSION})`,
    );
  }
  db.exec(SCHEMA);
  if (version === 0) db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);

  const sink = process.env.AI_COSTS_SINK_URL;
  // Serialized best-effort POST queue: one socket in flight, aborted on close().
  let sendChain = Promise.resolve();
  let inFlight: AbortController | null = null;
  let closed = false;
  const enqueue = (body: unknown) => {
    sendChain = sendChain.then(async () => {
      if (closed) return;
      inFlight = new AbortController();
      const timer = setTimeout(() => inFlight!.abort(), 2000);
      timer.unref();
      try {
        await fetch(`${sink}/v1/calls`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: inFlight.signal,
        });
      } catch {
        // best effort: sink outages never block the ledger
      } finally {
        clearTimeout(timer);
        inFlight = null;
      }
    });
  };

  const insert = db.prepare(`
    INSERT INTO ai_calls
      (feature, customer, provider, model, input_tokens, output_tokens,
       cache_write_tokens, cache_read_tokens, cost_usd, cache_hit,
       latency_ms, status, error)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  return {
    db,
    record(e) {
      insert.run(
        e.feature,
        e.customer ?? null,
        e.provider,
        e.model,
        e.inputTokens ?? null,
        e.outputTokens ?? null,
        e.cacheWriteTokens ?? 0,
        e.cacheReadTokens ?? 0,
        e.costUsd ?? null,
        e.cacheHit ? 1 : 0,
        e.latencyMs ?? null,
        e.status ?? "ok",
        e.error ?? null,
      );
      // Wire format uses the contract's snake_case column names, not CallEntry.
      if (sink) {
        enqueue({
          source: process.env.AI_COSTS_SOURCE ?? "tool-ai-costs",
          feature: e.feature,
          customer: e.customer ?? null,
          provider: e.provider,
          model: e.model,
          input_tokens: e.inputTokens ?? null,
          output_tokens: e.outputTokens ?? null,
          cache_write_tokens: e.cacheWriteTokens ?? 0,
          cache_read_tokens: e.cacheReadTokens ?? 0,
          cost_usd: e.costUsd ?? null,
          cache_hit: e.cacheHit ? 1 : 0,
          latency_ms: e.latencyMs ?? null,
          status: e.status ?? "ok",
          error: e.error ?? null,
        });
      }
    },
    // USD spent by one feature since UTC midnight.
    spendToday(feature) {
      const row = db
        .prepare(
          `SELECT COALESCE(SUM(cost_usd),0) AS s FROM ai_calls
           WHERE feature = ? AND date(ts) = date('now')`,
        )
        .get(feature) as { s: number };
      return row.s;
    },
    // Rank features by cost over a window. The step-2 report.
    report({ days = 7 } = {}) {
      return db
        .prepare(
          `SELECT feature,
                  COUNT(*) AS calls,
                  SUM(input_tokens) AS input_tokens,
                  SUM(output_tokens) AS output_tokens,
                  SUM(cost_usd) AS cost_usd,
                  SUM(cache_hit) AS cache_hits
           FROM ai_calls
           WHERE ts >= datetime('now', '-' || ? || ' days')
           GROUP BY feature ORDER BY cost_usd DESC`,
        )
        .all(days) as unknown as ReportRow[];
    },
    close() {
      closed = true;
      inFlight?.abort();
      db.close();
    },
  };
}
