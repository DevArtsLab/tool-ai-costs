# REPO_INDEX.md - tool-ai-costs

> Single source of truth for what lives in this repository.
> Regenerate when files or folders are added, removed, or substantially rewritten.
>
> **Last updated:** 2026-12-20

## Top-level

| Path                  | What it is                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `README.md`           | Entry point                                                                                                  |
| `REPO_INDEX.md`       | This index                                                                                                   |
| `AGENTS.md`           | Agent-facing conventions; foundation adoption                                                                |
| `.gitignore`          | Ignore rules                                                                                                 |
| `LICENSE`             | MIT, DevArts Lab                                                                                             |
| `SECURITY.md`         | Disclosure contact, supported versions                                                                       |
| `Makefile`            | `make check`: TS typecheck + tests                                                                           |
| `project.json`        | Workspace registry entry (slug, secrets)                                                                     |
| `.copier-answers.yml` | Blueprint render state                                                                                       |
| `.dev.vars.example`   | Local config template; never real secrets                                                                    |
| `.env.example`        | Optional env defaults (`AI_COSTS_DB`, `AI_COSTS_ROUTING`, `AI_COSTS_SINK_URL`, `AI_COSTS_SOURCE`)              |
| `.github/`            | Dependabot config (npm ecosystem)                                                                            |
| `scripts/`            | `bootstrap.sh` env-store link                                                                                |
| `package.json`        | `@devartslab/ai-costs` package manifest, engine pin                                                          |
| `pnpm-lock.yaml`      | Dependency lockfile                                                                                          |
| `tsconfig.json`       | Strict TS config (LAB-ADR-0004)                                                                              |
| `src/`                | TypeScript port: ledger (sqlite), meter wrapper, budgets, response cache, usage extractors, pricing, routing |
| `bin/`                | `ai-costs` CLI shim -> `dist/cli.js` (`report`, `today`)                                                     |
| `test/`               | `node --test` suite: unit + conformance vectors                                                              |
| `conformance/`        | Golden vectors (cache keys, usage, cost) every port must pass; contract per foundation reference             |
| `python/`             | Python port `ai-costs` (hatchling, strict pyright): same schema + cache-key contract                         |
| `python/tests/`       | pytest suite: unit + conformance vectors                                                                     |
| `dist/`               | Build output (gitignored)                                                                                    |
