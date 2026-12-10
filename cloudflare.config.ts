import { bindings, defineConfig } from "cf/config";

export default defineConfig((ctx) => {
  const base = {
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-09-11",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      runWorkerFirst: ["/api/*"],
    },
    workersDev: false,
    previewUrls: false,
    observability: {
      enabled: true,
      headSamplingRate: 1,
    },
  };

  switch (ctx.mode) {
    case "local":
      return {
        accountId: "d51a8fde361e4be31db17d8c56737c1f",
        worker: {
          ...base,
          name: "pew-game-local",
          domains: [],
          env: {
            ASSETS: bindings.assets(),
            ANTICHEAT_SECRET: bindings.secret(),
            DB: bindings.d1({
              name: "pew-game-local",
              id: "00000000-0000-4000-8000-000000000001",
              dev: { remote: false },
            }),
          },
        },
      };
    case "test":
      return {
        accountId: "d51a8fde361e4be31db17d8c56737c1f",
        worker: {
          ...base,
          name: "pew-game-test",
          domains: [],
          env: {
            ASSETS: bindings.assets(),
            ANTICHEAT_SECRET: bindings.secret(),
            DB: bindings.d1({
              name: "pew-game-test",
              id: "00000000-0000-4000-8000-000000000002",
              dev: { remote: false },
            }),
          },
        },
      };
    default:
      return {
        accountId: "d51a8fde361e4be31db17d8c56737c1f",
        worker: {
          ...base,
          name: "pew-game",
          domains: ["pew.hexly.ai"],
          env: {
            ASSETS: bindings.assets(),
            ANTICHEAT_SECRET: bindings.secret(),
            DB: bindings.d1({
              name: "pew-game",
              id: "45af91ca-2d7d-4fdd-9370-50931d1c88be",
            }),
          },
        },
      };
  }
});
