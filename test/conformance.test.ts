// Golden-vector contract tests (foundation reference/ai-cost-telemetry-contract.md).
// Every port must pass these vectors; a port change that alters output
// requires a SCHEMA_VERSION bump, not an edited vector.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { cacheKey, computeCost, extractUsage, SCHEMA_VERSION } from "../src/index.ts";

const dir = dirname(fileURLToPath(import.meta.url));
const vectors = (name: string) =>
  JSON.parse(readFileSync(join(dir, "../conformance", name), "utf8")) as Array<
    Record<string, unknown>
  >;

test("conformance: cache-key digests", () => {
  for (const v of vectors("cache-keys.json")) {
    assert.equal(
      cacheKey(v.provider as string, v.model as string, v.request_body),
      v.sha256,
      `vector ${v.name}`,
    );
  }
});

test("conformance: usage extraction", () => {
  for (const v of vectors("usage.json")) {
    const got = extractUsage(v.provider as string, v.response);
    if (v.expected === null) {
      assert.equal(got, null, `vector ${v.name}`);
    } else {
      const e = v.expected as Record<string, number>;
      assert.deepEqual(
        got,
        {
          inputTokens: e.input_tokens,
          outputTokens: e.output_tokens,
          cacheWriteTokens: e.cache_write_tokens,
          cacheReadTokens: e.cache_read_tokens,
        },
        `vector ${v.name}`,
      );
    }
  }
});

test("conformance: cost computation", () => {
  for (const v of vectors("costs.json")) {
    const u = v.usage as Record<string, number>;
    const got = computeCost(v.model as string, {
      inputTokens: u.input_tokens!,
      outputTokens: u.output_tokens!,
      cacheWriteTokens: u.cache_write_tokens!,
      cacheReadTokens: u.cache_read_tokens!,
    });
    if (v.expected_cost_usd === null) {
      assert.equal(got, null, `vector ${v.name}`);
    } else {
      assert.ok(
        got !== null && Math.abs(got - (v.expected_cost_usd as number)) < 1e-9,
        `vector ${v.name}: got ${got}`,
      );
    }
  }
});

test("conformance: schema version is a positive integer", () => {
  assert.ok(Number.isInteger(SCHEMA_VERSION) && SCHEMA_VERSION >= 1);
});
