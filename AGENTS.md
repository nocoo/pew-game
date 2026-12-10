# Pew Game

Pixel shooter + persistent leaderboard on Workers Static Assets & D1 (`pew.hexly.ai`, `nocoo/pew-game`).
Docs: [README](README.md) · [EN](docs/README.en.md) · [Game](docs/02-game-contract.md) · [Logo](docs/01-logo-usage.md) · [Toolchain](docs/03-typescript-toolchain.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- `bun run dev` (`pew-game.dev.hexly.ai` -> `:7050`) builds `out/` + `.cloudflare/output` once and runs `vite --mode local` via `scripts/local-worker.ts`; rebuild edits explicitly (`bun run start` serves existing `out/`).
- Local keys auto-generate in `.dev.vars.*`; run `bun run types` (`cf workers types`) for `.cloudflare/types/index.d.ts` (never hand-write).
- Build & deploy via Cloudflare CLI (`cf@1.0.0`, `cloudflare.config.ts`, `vite.config.mts`): `bun run build` (`next build && vite build` -> `.cloudflare/output`), `bun run deploy:check` (`cf deploy --prebuilt --dry-run`), `bun run deploy` (`cf d1 migrations apply 45af91ca-2d7d-4fdd-9370-50931d1c88be --dir migrations && cf deploy --prebuilt`).
- `bun run test:e2e` invokes Worker handlers directly on temp Miniflare D1 (not HTTP); `bun run test:e2e:bdd` needs Playwright Chromium.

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
| Dev | `:7050` (`:8050`), `.cloudflare/dev` | Local D1 (`00000000-0000-4000-8000-000000000001`), `.dev.vars.local` |
| L4 | `:27050` (`:28050`), `.cloudflare/browser` | Test D1 (`00000000-0000-4000-8000-000000000002`), `.dev.vars.test`; reset/run |
| Prod | `https://pew.hexly.ai` | Permanent rankings (`45af91ca-2d7d-4fdd-9370-50931d1c88be`); read-only unless authorized |

- Keep Caddy, `scripts/local-worker.ts`, and `playwright.config.ts` ports aligned.
