import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import cloudflareConfig from "../cloudflare.config";

const profile = process.argv[2] ?? "dev";
if (!["dev", "test"].includes(profile)) throw new Error("Expected dev or test");
const environment = profile === "dev" ? "local" : "test";
const directory = profile === "dev" ? ".cloudflare/dev" : ".cloudflare/browser";
const port = profile === "dev" ? 7050 : 27050;
const resolved = cloudflareConfig({ mode: environment, isPreview: false });
const { worker } = resolved;
const db = worker.env.DB;
if (
  worker.domains.length > 0 ||
  db.type !== "d1" ||
  db.dev?.remote !== false ||
  !db.id ||
  !/^00000000-0000-4000-8000-00000000000[12]$/.test(db.id)
) {
  throw new Error("Local development requires isolated fake D1 bindings");
}

// Local-only keys are generated once and never printed or stored in config.
try {
  await writeFile(
    `.dev.vars.${environment}`,
    `ANTICHEAT_SECRET=${randomBytes(32).toString("hex")}\n`,
    {
      flag: "wx",
      mode: 0o600,
    },
  );
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
}
if (profile === "test") await rm(directory, { recursive: true, force: true });

const migration = spawnSync(
  "node_modules/.bin/cf",
  [
    "d1",
    "migrations",
    "apply",
    db.id,
    "--mode",
    environment,
    "--local",
    "--persist-to",
    directory,
    "--dir",
    "migrations",
  ],
  { stdio: "inherit", env: { ...process.env, CI: "true" } },
);
if (migration.error) throw migration.error;
if (migration.status !== 0) process.exit(migration.status ?? 1);

console.info(`Local SQLite D1: ${directory}; no production rankings are read or changed.`);
const child = spawn(
  "node_modules/.bin/vite",
  ["--mode", environment, "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      PEW_GAME_PERSIST_PATH: directory,
      PEW_GAME_INSPECTOR_PORT: String(port + 1000),
    },
  },
);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("error", (error) => {
  console.error(error);
  process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 0));
