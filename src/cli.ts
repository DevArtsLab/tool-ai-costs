// ai-costs report [--db path] [--days N]
// ai-costs today [--db path]
import { openLedger } from "./ledger.ts";

export function main(argv: string[] = process.argv.slice(2)): void {
  const [cmd, ...rest] = argv;
  const arg = (name: string, dflt: string): string => {
    const i = rest.indexOf(`--${name}`);
    const v = i === -1 ? undefined : rest[i + 1];
    return v ?? dflt;
  };
  const db = arg("db", process.env.AI_COSTS_DB ?? "ai-costs.sqlite");
  const ledger = openLedger(db);

  try {
    if (cmd === "report") {
      const days = Number(arg("days", "7"));
      const rows = ledger.report({ days });
      console.log(
        `feature | calls | input_tok | output_tok | cost_usd | cache_hits  (last ${days}d)`,
      );
      for (const r of rows) {
        console.log(
          `${r.feature} | ${r.calls} | ${r.input_tokens ?? 0} | ${r.output_tokens ?? 0} | $${(r.cost_usd ?? 0).toFixed(4)} | ${r.cache_hits}`,
        );
      }
    } else if (cmd === "today") {
      for (const r of ledger.report({ days: 1 })) {
        console.log(
          `${r.feature}: $${(r.cost_usd ?? 0).toFixed(4)} across ${r.calls} calls`,
        );
      }
    } else {
      console.error("usage: ai-costs report [--db p] [--days N] | today [--db p]");
      process.exit(1);
    }
  } finally {
    ledger.close();
  }
}
