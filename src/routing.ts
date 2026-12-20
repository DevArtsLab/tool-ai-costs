// Feature -> model routing table (LAB-ADR-0003 item 3). Lives in a JSON
// file, not at call sites: highest-cost features get tested against a
// cheaper model by editing the table, not the code.
// Path: AI_COSTS_ROUTING env, default ./ai-costs.routing.json.

import { readFileSync } from "node:fs";

export function routingPath(): string {
  return process.env.AI_COSTS_ROUTING ?? "ai-costs.routing.json";
}

export function loadRouting(path: string = routingPath()): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
      return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

export function modelFor(
  feature: string,
  fallback?: string,
  path: string = routingPath(),
): string | null {
  return loadRouting(path)[feature] ?? fallback ?? null;
}
