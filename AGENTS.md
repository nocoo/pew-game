# Pew Game

Pixel shooter + persistent leaderboard on Workers Static Assets & D1 (`pew.hexly.ai`, `nocoo/pew-game`).
Docs: [README](README.md) · [EN](docs/README.en.md) · [Game](docs/02-game-contract.md) · [Logo](docs/01-logo-usage.md) · [Toolchain](docs/03-typescript-toolchain.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- `bun run dev` (`pew-game.dev.hexly.ai` -> `:7050`) builds `out/` once; rebuild edits explicitly (`bun run start` serves `out/`).
- Local keys auto-generate in `.dev.vars.*`; run `bun run types` for `.wrangler/types.d.ts` (never hand-write).
- `bun run test:e2e` invokes Worker handlers directly on temp D1 (not HTTP); `bun run test:e2e:bdd` needs Playwright Chromium.

## Invariants

- Distinct from `nocoo/pew` (`pew.md`): Worker/D1 are `pew-game`; never share `hexly-status` resources or retention.
- Static Next.js export (`out/`) + `worker/index.ts` (`/api/{token,scores,live}`); no app server, container, or native SQLite dep.
- D1 rankings persist indefinitely (no cleanup cron); never import `pew.db`, create remote `-test` resources, or seed prod.
- Enforce plausibility limits, bounded work, and `ANTICHEAT_SECRET` HMAC before retries; never add fallback/logged secrets or leak tokens/sessions.
- Atomic D1 writes + `session_id UNIQUE`: identical retries return original score (201), conflicts 403, failed saves keep retry state.
- APIs return `Cache-Control: no-store`; `/api/live` checks `package.json` version, `scores`, signing config -> 200/503 without private errors.
- Keep 320×320 coords, 640×640 canvas, walnut/brass style, save/practice rules ([Game](docs/02-game-contract.md)); sync README & screenshot.
- Releases bump patch, sync `package.json`, await `quality / Z1: Gate` via `pipeline.yml` or `bun run deploy` with stable `ANTICHEAT_SECRET`.

## Quality Exceptions

Follows `system1-quality` ([quality-slots.yml](.github/workflows/quality-slots.yml)).

- `L2 Runtime`: `N/A` (covered by `L3`/`L4`); `L1` enforces 95%×4 on `src/game/`, `src/lib/`, `worker/index.ts`; docs/screenshot sync is `manual`.

## Resources & Isolation

| Lane | State | Boundary |
| --- | --- | --- |
| Dev | `:7050` (`:8050`), `.wrangler/dev` | Local D1 (`...0001`), `.dev.vars.local` |
| L4 | `:27050` (`:28050`), `.wrangler/browser` | Test D1 (`...0002`), `.dev.vars.test`; reset/run |
| Prod | `https://pew.hexly.ai` | Permanent rankings; read-only unless authorized |

- Keep Caddy, `scripts/local-worker.ts`, and `playwright.config.ts` ports aligned.
