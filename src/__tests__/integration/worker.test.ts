import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare } from "miniflare";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "bun:test";
import cloudflareConfig from "../../../cloudflare.config";
import worker, { handleLive } from "../../../worker/index";
import type { ScoreSubmission } from "@/lib/anticheat";
import type { ScoreRow } from "@/lib/db";
import { APP_VERSION } from "@/lib/version";

const SECRET = "integration-test-only-secret-never-used-in-production";
const TEST_DB_ID = "00000000-0000-4000-8000-000000000002";
let directory: string;
let mf: Miniflare;
let emptyMf: Miniflare;
let db: D1Database;
let emptyDb: D1Database;
let env: Env;

function bindings(): Env {
  return {
    DB: db,
    ANTICHEAT_SECRET: SECRET,
    ASSETS: {
      fetch: async () => new Response("static asset"),
      connect: () => {
        throw new Error("No sockets in API tests");
      },
    },
  };
}

async function openDatabase(persist?: string) {
  const instance = new Miniflare({
    ...(persist ? { resourcePersistencePath: persist } : {}),
    workers: [
      {
        config: {
          name: "pew-game-test",
          compatibilityDate: "2026-09-11",
          env: {
            DB: { type: "d1", id: TEST_DB_ID },
          },
          manifest: {
            mainModule: "index.mjs",
            modules: {
              "index.mjs": {
                type: "esm",
                contents: "export default { fetch() { return new Response(); } };",
              },
            },
          },
        },
      },
    ],
  });
  const database = (await instance.getD1Database("DB")) as unknown as D1Database;
  return { instance, database };
}

async function call(path: string, init?: RequestInit, target = env) {
  const response = await worker.fetch(new Request(`https://game.test${path}`, init), target);
  if (path.startsWith("/api/")) expect(response.headers.get("Cache-Control")).toBe("no-store");
  return response;
}

function post(value: unknown, target = env) {
  return call(
    "/api/scores",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(value),
    },
    target,
  );
}

async function submission(overrides: Partial<ScoreSubmission> = {}): Promise<ScoreSubmission> {
  // Only the token's issuance clock is shifted; D1 continues using real timers.
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() - 30_000);
  try {
    const response = await call("/api/token");
    expect(response.status).toBe(200);
    return { ...(await response.json()), name: "ACE", score: 100, wave: 3, ...overrides };
  } finally {
    clock.mockRestore();
  }
}

describe("Worker APIs with real local Miniflare SQLite D1", () => {
  beforeAll(async () => {
    const prod = cloudflareConfig({ mode: undefined, isPreview: false }).worker;
    expect(prod.env.DB).toMatchObject({ type: "d1", name: "pew-game" });
    for (const mode of ["local", "test"]) {
      const target = cloudflareConfig({ mode, isPreview: false }).worker;
      expect(target.domains).toEqual([]);
      expect(target.env.DB).toMatchObject({
        type: "d1",
        dev: { remote: false },
      });
      const targetDb = target.env.DB;
      expect(targetDb.type === "d1" ? targetDb.id : "").toMatch(
        /^00000000-0000-4000-8000-00000000000[12]$/,
      );
    }
    directory = await mkdtemp(join(tmpdir(), "pew-game-d1-test-"));
    const opened = await openDatabase(directory);
    mf = opened.instance;
    db = opened.database;
    const migration = await readFile("migrations/0001_scores.sql", "utf8");
    await db.batch(
      migration
        .split(";")
        .filter((sql) => sql.trim())
        .map((sql) => db.prepare(sql)),
    );
    const emptyOpened = await openDatabase();
    emptyMf = emptyOpened.instance;
    emptyDb = emptyOpened.database;
  }, 30_000);

  afterAll(async () => {
    await mf?.dispose();
    await emptyMf?.dispose();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await db.prepare("DELETE FROM scores").run();
    env = bindings();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("reports D1 health via SELECT 1 AS ok with strict headers and handles DB failure", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const healthy = await call("/api/live");
    expect(healthy.status).toBe(200);
    expect(healthy.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(healthy.headers.get("cache-control")).toBe("no-store");
    expect(healthy.headers.get("x-robots-tag")).toBe("noindex");
    expect(healthy.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await healthy.json()).toEqual({
      status: "ok",
      version: APP_VERSION,
      database: { connected: true },
      checks: { db: "ok", config: "ok" },
    });
    expect(logSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();
    expect(await (await call("/api/scores")).json()).toEqual([]);

    const missingDb = { ...env };
    Reflect.deleteProperty(missingDb, "DB");
    const noBinding = await call("/api/live", undefined, missingDb);
    expect(noBinding.status).toBe(503);
    expect(await noBinding.json()).toEqual({
      status: "down",
      version: APP_VERSION,
      database: { connected: false },
      checks: { db: "error", config: "ok" },
    });

    const failingDb = {
      ...env,
      DB: {
        prepare: () => ({ first: () => Promise.reject(new Error("secret-d1-failure")) }),
      } as unknown as D1Database,
    };
    const unhealthy = await call("/api/live", undefined, failingDb);
    expect(unhealthy.status).toBe(503);
    const unhealthyText = await unhealthy.text();
    expect(unhealthyText).not.toContain("secret-d1-failure");
    expect(JSON.parse(unhealthyText)).toEqual({
      status: "down",
      version: APP_VERSION,
      database: { connected: false },
      checks: { db: "error", config: "ok" },
    });

    const unexpectedDb = {
      ...env,
      DB: {
        prepare: () => ({ first: async () => ({ ok: 0 }) }),
      } as unknown as D1Database,
    };
    expect((await call("/api/live", undefined, unexpectedDb)).status).toBe(503);

    const hangingDb = {
      ...env,
      DB: {
        prepare: () => ({ first: () => new Promise(() => {}) }),
      } as unknown as D1Database,
    };
    const timedOut = await handleLive(hangingDb, 15);
    expect(timedOut.status).toBe(503);
    expect(await timedOut.json()).toEqual({
      status: "down",
      version: APP_VERSION,
      database: { connected: false },
      checks: { db: "error", config: "ok" },
    });
    expect((await handleLive(env, 0)).status).toBe(503);

    const missingSchema = { ...env, DB: emptyDb };
    const scores = await call("/api/scores", undefined, missingSchema);
    expect(scores.status).toBe(503);
    expect(await scores.json()).toEqual({ error: "service unavailable" });
  });

  test("saves a validated score and only returns public leaderboard columns", async () => {
    const sub = await submission({ name: " aCe9 " });
    const response = await post(sub);
    expect(response.status).toBe(201);
    const data = (await response.json()) as { inserted: ScoreRow; scores: ScoreRow[] };
    expect(data.inserted).toMatchObject({ name: "ACE9", score: 100, wave: 3 });
    expect(data.inserted.duration).toBeGreaterThanOrEqual(30);
    expect(data.scores).toEqual([data.inserted]);
    expect(Object.keys(data.inserted).sort()).toEqual([
      "created",
      "duration",
      "id",
      "name",
      "score",
      "wave",
    ]);
    expect(JSON.stringify(data)).not.toContain(sub.sessionId);
    expect(await env.DB.prepare("SELECT session_id FROM scores").first("session_id")).toBe(
      sub.sessionId,
    );
    expect((await call("/api/live")).status).toBe(200);
  });

  test("ranks by score, then oldest submission, and returns only the top ten", async () => {
    const insert = env.DB.prepare(
      "INSERT INTO scores (name, score, wave, duration, session_id, created) VALUES (?, ?, 3, 30, ?, ?)",
    );
    await env.DB.batch([
      ...Array.from({ length: 12 }, (_, i) =>
        insert.bind(`P${i}`, i * 10, `fixture-${i}`, "2026-08-01 00:00:00"),
      ),
      insert.bind("NEW", 200, "fixture-new", "2026-08-03 00:00:00"),
      insert.bind("OLD", 200, "fixture-old", "2026-08-02 00:00:00"),
    ]);
    const data = (await (await call("/api/scores")).json()) as ScoreRow[];
    expect(data).toHaveLength(10);
    expect(data.slice(0, 3).map((row) => row.name)).toEqual(["OLD", "NEW", "P11"]);
    expect(data[9].score).toBe(40);
    expect(data.some((row) => "session_id" in row)).toBe(false);
  });

  test("returns the original score when the saved response is lost and retried later", async () => {
    const sub = await submission();
    // The database commits, but the client never reads the first response.
    await post(sub);
    const [original] = (await (await call("/api/scores")).json()) as ScoreRow[];
    expect(original).toMatchObject({ name: "ACE", score: 100, wave: 3 });
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 15_000);
    try {
      const retry = await post(sub);
      expect(retry.status).toBe(201);
      expect(await retry.json()).toEqual({ inserted: original, scores: [original] });
    } finally {
      clock.mockRestore();
    }
    expect(await env.DB.prepare("SELECT count(*) AS total FROM scores").first("total")).toBe(1);
  });

  test("accepts identical concurrent submissions while saving exactly one score", async () => {
    const sub = await submission();
    const results = await Promise.all(Array.from({ length: 6 }, () => post(sub)));
    const [original] = (await (await call("/api/scores")).json()) as ScoreRow[];
    for (const response of results) {
      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({ inserted: original, scores: [original] });
    }
    expect(await env.DB.prepare("SELECT count(*) AS total FROM scores").first("total")).toBe(1);
  });

  test("rejects conflicting session reuse alongside identical retries", async () => {
    const sub = await submission();
    const original = (await (await post(sub)).json()) as { inserted: ScoreRow; scores: ScoreRow[] };
    const [retry, ...conflicts] = await Promise.all([
      post({ ...sub, name: " aCe " }),
      post({ ...sub, name: "ACE2" }),
      post({ ...sub, score: 110 }),
      post({ ...sub, wave: 4 }),
    ]);
    expect(retry.status).toBe(201);
    expect(await retry.json()).toEqual(original);
    for (const response of conflicts) {
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "session already used" });
    }
    expect(await (await call("/api/scores")).json()).toEqual(original.scores);
    expect(await env.DB.prepare("SELECT count(*) AS total FROM scores").first("total")).toBe(1);
  });

  test("keeps rankings and idempotent saves across Worker/database-runtime restarts", async () => {
    const sub = await submission();
    const original = (await (await post(sub)).json()) as { inserted: ScoreRow; scores: ScoreRow[] };
    await mf.dispose();
    const reopened = await openDatabase(directory);
    mf = reopened.instance;
    db = reopened.database;
    env = bindings();
    const replay = await post(sub);
    expect(replay.status).toBe(201);
    expect(await replay.json()).toEqual(original);
    expect((await post({ ...sub, score: 110 })).status).toBe(403);
    expect(await env.DB.prepare("SELECT count(*) AS total FROM scores").first("total")).toBe(1);
  }, 30_000);

  test("does not consume a session on invalid input or a rolled-back database write", async () => {
    const sub = await submission();
    expect((await post({ ...sub, name: "<script>" })).status).toBe(403);
    await env.DB.prepare(
      "CREATE TRIGGER reject_test_write AFTER INSERT ON scores BEGIN SELECT RAISE(ABORT, 'private database details'); END",
    ).run();
    try {
      const failed = await post(sub);
      expect(failed.status).toBe(503);
      expect(await failed.json()).toEqual({ error: "service unavailable" });
      expect(await env.DB.prepare("SELECT count(*) AS total FROM scores").first("total")).toBe(0);
    } finally {
      await env.DB.prepare("DROP TRIGGER reject_test_write").run();
    }
    expect((await post(sub)).status).toBe(201);
  });

  test("enforces the original SQL data constraints with a strict table", async () => {
    for (const values of [
      ["", 100, 1, 10],
      ["ABCDEFG", 100, 1, 10],
      ["ACE", -1, 1, 10],
      ["ACE", 1.5, 1, 10],
      ["ACE", 100, 0, 10],
      ["ACE", 100, 1.5, 10],
      ["ACE", 100, 1, 0],
      ["ACE", 100, 1, -5],
    ]) {
      await expect(
        env.DB.prepare(
          "INSERT INTO scores (name, score, wave, duration, session_id) VALUES (?, ?, ?, ?, ?)",
        )
          .bind(...values, crypto.randomUUID())
          .run(),
      ).rejects.toThrow();
    }
    expect(await env.DB.prepare("SELECT count(*) AS total FROM scores").first("total")).toBe(0);
  });

  test("fails safely if the signing secret is missing, including health status", async () => {
    const target = { ...env };
    Reflect.deleteProperty(target, "ANTICHEAT_SECRET");
    const response = await call("/api/live", undefined, target);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: "down",
      version: APP_VERSION,
      database: { connected: true },
      checks: { db: "ok", config: "error" },
    });
    for (const path of ["/api/token", "/api/scores"]) {
      const response = await call(
        path,
        path === "/api/scores" ? { method: "POST", body: "{}" } : undefined,
        target,
      );
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "service unavailable" });
    }
  });

  test("rejects malformed JSON, absent bodies, and unexpected JSON types", async () => {
    for (const body of [undefined, "{", new Uint8Array([0xff])]) {
      const response = await call("/api/scores", { method: "POST", body });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "invalid JSON" });
    }
    expect((await post(null)).status).toBe(403);
    expect((await post({ name: false })).status).toBe(403);
  });

  test("bounds both declared and streamed request bodies", async () => {
    const declared = await call("/api/scores", {
      method: "POST",
      headers: { "Content-Length": "4097" },
      body: "{}",
    });
    expect(declared.status).toBe(413);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"name":"'));
        controller.enqueue(new Uint8Array(4096).fill(65));
        controller.close();
      },
    });
    const request = { method: "POST", body, duplex: "half" as const };
    const streamed = await call("/api/scores", request);
    expect(streamed.status).toBe(413);
    expect(await streamed.json()).toEqual({ error: "request too large" });
  });

  test("routes static requests separately and rejects unknown APIs and methods", async () => {
    expect(await (await call("/index.html")).text()).toBe("static asset");
    expect((await call("/api/missing")).status).toBe(404);
    for (const [path, allow] of [
      ["/api/live", "GET"],
      ["/api/token", "GET"],
      ["/api/scores", "GET, POST"],
    ]) {
      const response = await call(path, { method: "DELETE" });
      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe(allow);
    }
  });
});
