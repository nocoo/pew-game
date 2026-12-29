# Pew Game

Pixel shooter + persistent leaderboard on Workers Static Assets & D1 (`pew.hexly.ai`, `nocoo/pew-game`).
Docs: [README](README.md) · [EN](docs/README.en.md) · [Game](docs/02-game-contract.md) · [Logo](docs/01-logo-usage.md) · [Toolchain](docs/03-typescript-toolchain.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- `bun run dev` (`pew-game.dev.hexly.ai` -> `:7050`) builds `out/` + `.cloudflare/output` once and runs `vite --mode local` via `scripts/local-worker.ts`; rebuild edits explicitly (`bun run start` serves existing `out/`).
- Local keys auto-generate in `.dev.vars.*`; run `bun run types` (`cf workers types`) for `.cloudflare/types/index.d.ts` (never hand-write).
- Build & deploy via Cloudflare CLI (`cf@1.0.0`, `cloudflare.config.ts`, `vite.config.mts`): `bun run build` (`next build && vite build` -> `.cloudflare/output`), `bun run deploy:check` (`cf deploy --prebuilt --dry-run`), `bun run deploy` (`cf d1 migrations apply 45af91ca-2d7d-4fdd-9370-50931d1c88be --dir migrations && cf deploy --prebuilt`).
- `bun run check` runs `bun fmt --check --no-script`, `bun lint --no-script --max-warnings=0`, and `bun run typecheck` (`cf workers types`, `bun check --no-script`, `bun check --no-script -p tsconfig.worker.json`); `bun run format:write` / `bun run lint:fix` apply autofixes.
- `bun run test` / `bun run test:coverage` run `bun test` on `src`; `bun run test:e2e` invokes Worker handlers directly on temp Miniflare D1 (not HTTP); `bun run test:e2e:bdd` needs Playwright Chromium.
- `typescript@7.0.2` stays in `devDependencies` because Next.js 16.5.0 `next build` checks for the `typescript` package unconditionally (even with `ignoreBuildErrors: true`); local/CI typechecking runs via `bun check --no-script`.

## Invariants

- Distinct from `nocoo/pew` (`pew.md`): Worker/D1 are `pew-game`; never share `hexly-status` resources or retention.
- Static Next.js export (`out/`) + `worker/index.ts` (`/api/{token,scores,live}`); no app server, container, or native SQLite dep.
- D1 rankings persist indefinitely (no cleanup cron); never import `pew.db`, create remote `-test` resources, or seed prod.
- Enforce plausibility limits, bounded work, and `ANTICHEAT_SECRET` HMAC before retries; never add fallback/logged secrets or leak tokens/sessions.
- Atomic D1 writes + `session_id UNIQUE`: identical retries return original score (201), conflicts 403, failed saves keep retry state.
- APIs return `Cache-Control: no-store`; `/api/live` follows `system1-live` (B2: `SELECT 1 AS ok` with 2,000 ms deadline, signing config check, `package.json` version -> 200/503 `status: ok | down` without private errors).
- Keep 320×320 coords, 640×640 canvas, walnut/brass style, save/practice rules ([Game](docs/02-game-contract.md)); sync README & screenshot.
- Releases bump patch, sync `package.json`, await `quality / Z1: Gate` via `pipeline.yml` or `bun run deploy` with stable `ANTICHEAT_SECRET`.

## Quality Exceptions

Follows `system1-quality` ([quality-slots.yml](.github/workflows/quality-slots.yml)).

- `L2 Runtime`: `N/A` (covered by `L3`/`L4`); `L1` enforces aggregate LCOV >=90% lines/functions (`lcov_gate.ts`, no `BRF/BRH` branch records in Bun 1.5.0, `/* v8 ignore */` ignored) with `source-globs` covering `src/game/*.ts`, `src/lib/*.ts`, `worker/index.ts` (excluding `types.ts`, `version.ts`, `engine.ts`, `input.ts`, `sprites.ts`); docs/screenshot sync is `manual`.
- `bun lint` lacks Biome's `css/*`, `html/*`, `performance/noDelete`, and `security/noSecrets` rules (`noSecrets` is enforced by G1 `gitleaks` and `.githooks/pre-commit`); `bun fmt` ignores `assets/brand/**`, `src/app/globals.css`, Markdown, TOML, YAML, `bun.lock`, and `.github/workflows/**`.

## Resources & Isolation

| Lane | State | Boundary |
| --- | --- | --- |
| Dev | `:7050` (`:8050`), `.cloudflare/dev` | Local D1 (`00000000-0000-4000-8000-000000000001`), `.dev.vars.local` |
| L4 | `:27050` (`:28050`), `.cloudflare/browser` | Test D1 (`00000000-0000-4000-8000-000000000002`), `.dev.vars.test`; reset/run |
| Prod | `https://pew.hexly.ai` | Permanent rankings (`45af91ca-2d7d-4fdd-9370-50931d1c88be`); read-only unless authorized |

- Keep Caddy, `scripts/local-worker.ts`, and `playwright.config.ts` ports aligned.
