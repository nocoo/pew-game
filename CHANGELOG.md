# Changelog

## v0.2.10 - 2026-12-29

- Harden `/api/live` per `system1-live` (B2): replace business-table `scores` query with `SELECT 1 AS ok`, add explicit `!env.DB` check and shared 2,000 ms `withDeadline` timeout, return HTTP `503` `status: "down"` with `checks: { db, config }` and `console.error`, and set `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `X-Content-Type-Options: nosniff`.
- Update `docs/02-game-contract.md`, Worker integration tests, and CD smoke verification to cover the hardened `/api/live` contract.
- Include recent dependency upgrades (`next` `16.5.3`, `vite` `8.4.6`, `@cloudflare/vite-plugin` `2.2.3`, `typescript` `7.1.2`, `@playwright/test` `1.66.1`, `nocoo/base-ci` `v2026.29`).

## v0.2.9 - 2026-12-19

- Migrate from Biome 2.6.11, Vitest 5.1.2 (`@vitest/coverage-v8`), and Husky 9.1.7 to the Bun 1.5.0 native toolchain (`bun fmt`, `bun lint`, `bun check`, `bun test`, `bunfig.toml`, and `.githooks/`).
- Add `@types/bun` 1.5.0 and pin `packageManager` to `bun@1.5.0`.
- Update `pipeline.yml` and `quality-slots.yml` to `nocoo/base-ci` `v2026.28` (`75d55d94f2e5`) using Bun `1.5.0` native check and lint actions.
- Update test suites, `src/lib/db.ts` formatting, `AGENTS.md`, and `docs/03-typescript-toolchain.md` for the Bun native toolchain.

## v0.2.8 - 2026-12-18

- Bump `nocoo/base-ci` to `v2026.27` (`a8a318475855`, Node.js `26.15.1`, CVE-2026-143945).

## v0.2.2 - 2026-10-01

- Upgrade to stable TypeScript 7.0.2 and replace ESLint with Biome 2.5.15, without a preview compiler or legacy compatibility workspace.
- Preserve strict lint, React/Next checks and four-metric 95% coverage gates; add lint rejection tests and improve control semantics.
- Remove the obsolete ESLint minimatch patch and its dependency-only tests.
- Include the previously deployed Next.js 16.3.8, Wrangler 4.145.0, Vitest 5.0.3 and Node.js types 26.6.3 updates, resolving undici and brace-expansion advisories.

## v0.2.1 - 2026-09-24

- Upgrade Next.js and its ESLint configuration to 16.3.6, Wrangler to 4.138.0, ESLint to 10.11.0, and Node.js types to 26.6.2.
- Keep the release workflow pinned to the installed Wrangler version.
- Enforce the documented 95% branch coverage threshold alongside the existing statements, functions, and lines thresholds.
- Preserve the original dependency and coverage commits from PR #227.
