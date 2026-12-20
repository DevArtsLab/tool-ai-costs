"""ai-costs report [--db path] [--days N] | today [--db path]"""

from __future__ import annotations

import argparse
import os
import sys

from .ledger import open_ledger


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="ai-costs")
    parser.add_argument("command", choices=["report", "today"])
    parser.add_argument("--db", default=os.environ.get("AI_COSTS_DB", "ai-costs.sqlite"))
    parser.add_argument("--days", type=int, default=7)
    args = parser.parse_args(argv)

    ledger = open_ledger(args.db)
    try:
        if args.command == "report":
            print("feature | calls | input_tok | output_tok | cost_usd | cache_hits  (last %dd)" % args.days)
            for r in ledger.report(days=args.days):
                print(
                    f"{r.feature} | {r.calls} | {r.input_tokens or 0} | "
                    f"{r.output_tokens or 0} | ${(r.cost_usd or 0):.4f} | {r.cache_hits}"
                )
        else:
            for r in ledger.report(days=1):
                print(f"{r.feature}: ${(r.cost_usd or 0):.4f} across {r.calls} calls")
    finally:
        ledger.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
