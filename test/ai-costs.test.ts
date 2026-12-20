import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createMeter,
  BudgetExceededError,
  extractUsage,
  computeCost,
  cacheKey,
  modelFor,
  type AlertEvent,
} from "../src/index.ts";

const dir = mkdtempSync(join(tmpdir(), "ai-costs-"));
const dbPath = join(dir, "test.sqlite");

test("usage extraction: anthropic and openai shapes", () => {
  assert.deepEqual(
    extractUsage("anthropic", {
      usage: { input_tokens: 100, output_tokens: 40, cache_read_input_tokens: 500 },
    }),
    { inputTokens: 100, outputTokens: 40, cacheWriteTokens: 0, cacheReadTokens: 500 },
  );

  assert.deepEqual(
    extractUsage("openai", {
      usage: {
        prompt_tokens: 600,
        completion_tokens: 40,
        prompt_tokens_details: { cached_tokens: 500 },
      },
    }),
    { inputTokens: 100, outputTokens: 40, cacheWriteTokens: 0, cacheReadTokens: 500 },
  );
});

test("cost: computed from pricing table, prefix-matched models", () => {
  const cost = computeCost("claude-haiku-4-5", {
    inputTokens: 1e6,
    outputTokens: 1e6,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
  });
  assert.equal(cost, 6); // $1 in + $5 out
  assert.equal(
    computeCost("unknown-model", {
      inputTokens: 1e6,
      outputTokens: 0,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
    }),
    null,
  );
});

test("meter: records every call with tokens and cost", async () => {
  const meter = createMeter({ dbPath: join(dir, "m1.sqlite") });
  const anthropicResponse = { usage: { input_tokens: 1000, output_tokens: 200 } };
  const { costUsd, usage } = await meter.call({
    feature: "genui-spec",
    provider: "anthropic",
    model: "claude-haiku-4-5",
    execute: async () => anthropicResponse,
  });
  assert.equal(usage?.inputTokens, 1000);
  assert.ok(costUsd !== null && costUsd > 0);
  const rows = meter.ledger.report({ days: 1 });
  assert.equal(rows[0]?.feature, "genui-spec");
  assert.equal(rows[0]?.calls, 1);
  meter.close();
});

test("response cache: identical request does not execute twice", async () => {
  const meter = createMeter({ dbPath: join(dir, "m2.sqlite") });
  let executions = 0;
  const args = {
    feature: "f",
    provider: "openai",
    model: "gpt-4o-mini",
    requestBody: { messages: [{ role: "user", content: "hi" }] },
    execute: async () => {
      executions++;
      return { usage: { prompt_tokens: 10, completion_tokens: 5 }, echo: "ok" };
    },
  };
  const a = await meter.call(args);
  const b = await meter.call(args);
  assert.equal(executions, 1);
  assert.equal(b.cached, true);
  assert.equal(a.result.echo, b.result.echo);
  meter.close();
});

test("cache key: stable across key ordering", () => {
  assert.equal(
    cacheKey("p", "m", { a: 1, b: [2, 3] }),
    cacheKey("p", "m", { b: [2, 3], a: 1 }),
  );
});

test("budget: alert at 80%, block at 100%", async () => {
  const alerts: AlertEvent[] = [];
  const meter = createMeter({
    dbPath: join(dir, "m3.sqlite"),
    limits: { expensive: 0.001 },
    onAlert: (a) => alerts.push(a),
  });
  const call = () =>
    meter.call({
      feature: "expensive",
      provider: "anthropic",
      model: "claude-opus-4-5",
      execute: async () => ({ usage: { input_tokens: 100, output_tokens: 0 } }),
    });
  await call(); // 100 * $15/1M = $0.0015 -> spent over limit
  await assert.rejects(call, BudgetExceededError); // next check alerts + blocks
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0]?.feature, "expensive");
  meter.close();
});

test("usage extraction: unknown provider falls through to matching shape", () => {
  assert.deepEqual(
    extractUsage("openrouter", {
      usage: { input_tokens: 100, output_tokens: 40 },
    }),
    { inputTokens: 100, outputTokens: 40, cacheWriteTokens: 0, cacheReadTokens: 0 },
  );
  assert.equal(extractUsage("openrouter", { usage: {} }), null);
});

test("response cache: same-day expiry still hits", async () => {
  const meter = createMeter({ dbPath: join(dir, "m5.sqlite"), cacheTtlSeconds: 3600 });
  let executions = 0;
  const args = {
    feature: "f",
    provider: "openrouter",
    model: "openrouter/free",
    requestBody: { messages: [{ role: "user", content: "hi" }] },
    execute: async () => {
      executions++;
      return { usage: { prompt_tokens: 10, completion_tokens: 5 }, echo: "ok" };
    },
  };
  await meter.call(args);
  const b = await meter.call(args);
  assert.equal(executions, 1);
  assert.equal(b.cached, true);
  meter.close();
});

test("routing: modelFor resolves feature -> model from the json table", () => {
  const p = join(dir, "routing.json");
  writeFileSync(p, JSON.stringify({ "genui-spec": "openrouter/free" }));
  assert.equal(modelFor("genui-spec", undefined, p), "openrouter/free");
  assert.equal(modelFor("other", "fallback-model", p), "fallback-model");
  assert.equal(modelFor("other", undefined, join(dir, "missing.json")), null);
});

test("errors are recorded, not swallowed", async () => {
  const meter = createMeter({ dbPath: join(dir, "m4.sqlite") });
  await assert.rejects(
    meter.call({
      feature: "f",
      provider: "openai",
      model: "gpt-4o",
      execute: async () => {
        throw new Error("provider down");
      },
    }),
  );
  const row = meter.ledger.db
    .prepare("SELECT status, error FROM ai_calls ORDER BY id DESC LIMIT 1")
    .get() as { status: string; error: string };
  assert.equal(row.status, "error");
  assert.match(row.error, /provider down/);
  meter.close();
});
