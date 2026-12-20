# REPO_INDEX.md - tool-ai-costs

> Single source of truth for what lives in this repository.
> Regenerate when files or folders are added, removed, or substantially rewritten.
>
> **Last updated:** 2026-11-23

## Top-level

| Path                | What it is                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| `README.md`         | Entry point                                                                                         |
| `REPO_INDEX.md`     | This index                                                                                          |
| `AGENTS.md`         | Agent-facing conventions; foundation adoption                                                       |
| `.gitignore`        | Ignore rules                                                                                        |
| `LICENSE`           | MIT, DevArts Lab                                                                                    |
| `SECURITY.md`       | Disclosure contact, supported versions                                                              |
| `.dev.vars.example` | Local config template; never real secrets                                                           |
| `.agents/`          | Project-scope ai-config: config, skills (project-only)                                              |
| `scripts/`          | `bootstrap.sh` env-store link + project scripts                                                     |
| `package.json`      | `@devartslab/ai-costs` package manifest                                                             |
| `tsconfig.json`     | Strict TS config (LAB-ADR-0004)                                                                     |
| `src/`              | TypeScript port: ledger (sqlite), meter wrapper, budgets, response cache, usage extractors, pricing |
| `bin/`              | `ai-costs` CLI shim -> `dist/cli.js` (`report`, `today`)                                            |
| `test/`             | `node --test` suite: unit + conformance vectors                                                     |
| `conformance/`      | Golden vectors (cache keys, usage, cost) every port must pass; contract per foundation reference    |
| `python/`           | Python port `ai-costs` (hatchling, pyright strict): same schema + cache-key contract                |
| `dist/`             | Build output (gitignored)                                                                           |
