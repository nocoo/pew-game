# TypeScript & Bun 1.5 Toolchain

Local and CI quality checks run on Bun 1.5.0 native tooling (`bunfig.toml`) and
`nocoo/base-ci` `v2026.28` thin actions (`bun-check`, `bun-lint-fmt`,
`bun-test`). `typescript@7.0.2` remains in `devDependencies` solely because
Next.js 16.5.0 checks for the `typescript` package unconditionally during
`next build` (even with `typescript.ignoreBuildErrors: true`).

## Checking, Linting, and Formatting

- `bun run typecheck` generates `.cloudflare/types/index.d.ts` via
  `cf workers types`, then runs `bun check --no-script` and
  `bun check --no-script -p tsconfig.worker.json` (preserving `"types": []`
  isolation for the Worker).
- `bun run lint` runs `bun lint --no-script --max-warnings=0`. `bunfig.toml`
  enforces `bun:test/no-focused-tests`, `bun:test/no-disabled-tests`,
  `eslint/no-unused-vars`, `react-hooks/exhaustive-deps`, and
  `react-hooks/rules-of-hooks` as errors. `lint-config.test.ts` probes valid
  effect refresh triggers plus unused variables, missing hook dependencies, and
  focused/skipped `bun:test` tests.
- `bun run format` runs `bun fmt --check --no-script` matching the previous
  2-space, double-quote, semicolon, 100-column style, ignoring Markdown, TOML,
  YAML, `bun.lock`, `.github/workflows/**`, `assets/brand/**`, and
  `src/app/globals.css`.
- Known gaps vs Biome: `bun lint` has no `css/*`, `html/*`,
  `performance/noDelete`, or `security/noSecrets` rules. Secrets scanning is
  enforced by G1 `gitleaks` in CI and `.githooks/pre-commit`.

## Testing and Coverage

- `bun run test` / `bun run test:coverage` run `bun test` scoped to `src` so
  Playwright specs under `e2e/bdd/` are never picked up.
- `bun test --coverage` emits text and `coverage/lcov.info` without `BRF/BRH`
  branch metrics and ignores `/* v8 ignore */` comments. CI (`L1: Unit`) gates
  aggregate `>= 90%` lines and `>= 90%` functions via `lcov_gate.ts` with
  `source-globs` covering `src/game/*.ts`, `src/lib/*.ts`, and
  `worker/index.ts` (excluding `src/game/types.ts`, `src/lib/version.ts`,
  `src/game/engine.ts`, `src/game/input.ts`, and `src/game/sprites.ts`).
- `bun run test:e2e` runs Worker/Miniflare D1 integration and game-loop tests;
  `bun run test:e2e:bdd` runs Playwright against the built Worker.

## Hooks

Zero-dependency `.githooks/pre-commit` (`git config core.hooksPath .githooks`)
runs `bun fmt --staged --no-script`, `bun lint --staged --no-script --max-warnings=0`,
`gitleaks git --staged --no-banner --redact`, and snapshot `bun run types`,
`bun check`, `bun check -p tsconfig.worker.json`, and `bun run test:coverage`.
`.githooks/pre-push` runs build, unit tests, format, lint, `test:e2e`, and
`osv-scanner`.

Run `bun run check`, `bun run test:coverage`, `bun run test:e2e`,
`bun run test:e2e:bdd`, and `bun run deploy:check` before release.
