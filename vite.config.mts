import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

const persistStatePath = process.env.PEW_GAME_PERSIST_PATH;
const inspectorPort = process.env.PEW_GAME_INSPECTOR_PORT
  ? Number(process.env.PEW_GAME_INSPECTOR_PORT)
  : undefined;

export default defineConfig({
  publicDir: "out",
  plugins: [
    cloudflare({
      ...(persistStatePath ? { persistState: { path: persistStatePath } } : {}),
      ...(inspectorPort ? { inspectorPort } : {}),
    }),
  ],
});
