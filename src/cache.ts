// Response cache for identical requests, stored in the ledger db.
// Key: sha256(provider | model | stable request body).
// stable = JSON with sorted keys and no whitespace; ports must produce
// identical output for identical data (shared contract, LAB-ADR-0004).

import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export function cacheKey(
  provider: string,
  model: string,
  requestBody: unknown,
): string {
  const stable =
    typeof requestBody === "string" ? requestBody : stableStringify(requestBody);
  return createHash("sha256").update(`${provider}|${model}|${stable}`).digest("hex");
}

function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const obj = v as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

export interface CacheSetEntry {
  feature: string;
  provider: string;
  model: string;
  body: unknown;
}

export interface ResponseCache {
  get(key: string): unknown;
  set(key: string, entry: CacheSetEntry): void;
}

export function createResponseCache(
  db: DatabaseSync,
  { ttlSeconds = 86400 }: { ttlSeconds?: number } = {},
): ResponseCache {
  const get = db.prepare(
    `SELECT body FROM response_cache
     WHERE key = ? AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
  );
  const set = db.prepare(
    `INSERT OR REPLACE INTO response_cache
       (key, feature, provider, model, body, expires_at)
     VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now','+' || ? || ' seconds'))`,
  );
  const purge = db.prepare(
    `DELETE FROM response_cache
     WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
  );
  return {
    get(key) {
      const row = get.get(key) as { body: string } | undefined;
      return row ? (JSON.parse(row.body) as unknown) : undefined;
    },
    set(key, { feature, provider, model, body }) {
      purge.run();
      set.run(
        key,
        feature,
        provider,
        model,
        JSON.stringify(body) ?? "null",
        ttlSeconds,
      );
    },
  };
}

export interface AnthropicTextBlock {
  type: "text";
  text: string;
  cache_control: { type: "ephemeral" };
}

// Anthropic prompt caching: mark repeated instruction blocks cacheable.
export function cacheableSystem(text: string): AnthropicTextBlock[] {
  return [{ type: "text", text, cache_control: { type: "ephemeral" } }];
}
