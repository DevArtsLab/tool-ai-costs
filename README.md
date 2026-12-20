# tool-ai-costs

> Per-call AI cost telemetry: logging ledger, model routing, response caching, per-feature daily budgets.

DevArts Lab project. Agent conventions: [AGENTS.md](AGENTS.md).
Implements foundation `decisions/LAB-ADR-0003-ai-cost-telemetry.md`.
Two ports share one contract (sqlite schema + cache-key digest), per
`decisions/LAB-ADR-0004-language-and-type-safety.md`:

- TypeScript (`node:sqlite`): `src/`, consumed as `@devartslab/ai-costs`
  (engine pin in `package.json`). Build: `pnpm build` -> `dist/`.
- Python (stdlib `sqlite3`): `python/`, package `ai-costs` (runtime floor
  and strict typechecking declared in `python/pyproject.toml`).
  Test: `cd python && uv run --with pytest pytest`.
- `conformance/`: golden vectors both ports must pass. The contract
  itself lives in `foundation/reference/ai-cost-telemetry-contract.md`,
  enforced via sqlite `PRAGMA user_version`.

## What it does

- `createMeter({ dbPath, limits, onAlert })` wraps every AI call: budget
  check, response cache, usage extraction (Anthropic + OpenAI shapes),
  computed USD cost, one sqlite row per call in a lab-owned db.
- `ledger.report({ days })` ranks features by cost; `ai-costs report`
  CLI prints it.
- `cacheableSystem(text)` marks repeated instructions for Anthropic
  prompt caching.
- `modelFor(feature)` resolves feature -> model from a JSON routing table
  (`ai-costs.routing.json` or `AI_COSTS_ROUTING`), per ADR-0003 item 3:
  call sites never hardcode models.
- Budgets: per-feature daily USD limit; alert once per day at 80%,
  `BudgetExceededError` at 100%.

## Usage

```js
import { createMeter } from "@devartslab/ai-costs";

const meter = createMeter({
  dbPath: "ai-costs.sqlite",
  limits: { "genui-spec": 5 }, // USD per day per feature
  onAlert: (a) => console.error("AI budget 80%:", a),
});

const { result, cached, usage, costUsd } = await meter.call({
  feature: "genui-spec",
  customer: sessionId,
  provider: "openrouter",
  model: "openrouter/free",
  requestBody: params, // enables identical-request cache
  execute: () => client.chat.completions.create(params),
});
```

Zero runtime dependencies in both ports.

## Pilot

`voice-quote/backend` consumes via `file:../../tool-ai-costs`.
Deployment of a `file:` dep needs publish or vendor; open per ADR.

## Setup

- bash scripts/bootstrap.sh

## Contents

- [Support](#support)
- [License](#license)
- [Credits](#credits)

## Support

[Open an issue](https://github.com/DevArtsLab/tool-ai-costs/issues).

## License

MIT. See [LICENSE](LICENSE).

## Credits

Built by [DevArts Lab](https://github.com/DevArtsLab).
