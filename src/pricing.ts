// USD per 1M tokens. Decaying fact: verify against provider pricing pages
// before relying on computed costs (foundation reference/research-policy).
// Last verified: 2026-11-23. Override or extend with registerPricing().

import type { Usage } from "./usage.ts";

export interface ModelPricing {
  input: number;
  output: number;
  cacheWrite?: number;
  cacheRead?: number;
}

const TABLE: Record<string, ModelPricing> = {
  "claude-opus-4-5": { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.5 },
  "claude-sonnet-4-5": { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 },
  "gpt-4o": { input: 2.5, output: 10, cacheRead: 1.25 },
  "gpt-4o-mini": { input: 0.15, output: 0.6, cacheRead: 0.075 },
};

const custom = new Map<string, ModelPricing>();

export function registerPricing(entries: Record<string, ModelPricing>): void {
  for (const [model, rates] of Object.entries(entries)) custom.set(model, rates);
}

export function pricingFor(model: string): ModelPricing | null {
  if (custom.has(model)) return custom.get(model)!;
  const direct = TABLE[model];
  if (direct) return direct;
  // Prefix match so dated variants (claude-opus-4-5-20251101) resolve.
  const key = Object.keys(TABLE).find((k) => model.startsWith(k));
  return key ? TABLE[key]! : null;
}

export function computeCost(model: string, usage: Usage): number | null {
  const rates = pricingFor(model);
  if (!rates) return null; // unknown model: record tokens, cost stays null
  const per = 1e6;
  return (
    (usage.inputTokens * rates.input +
      usage.outputTokens * rates.output +
      usage.cacheWriteTokens * (rates.cacheWrite ?? rates.input) +
      usage.cacheReadTokens * (rates.cacheRead ?? rates.input)) /
    per
  );
}
