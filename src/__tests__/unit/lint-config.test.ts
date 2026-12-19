import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const lint = (input: string) => {
  const cwd = mkdtempSync(join(tmpdir(), "pew-lint-"));
  try {
    copyFileSync("bunfig.toml", join(cwd, "bunfig.toml"));
    writeFileSync(join(cwd, "package.json"), JSON.stringify({ dependencies: { react: "19.3.1" } }));
    mkdirSync(join(cwd, "src"));
    writeFileSync(join(cwd, "src", "lint-probe.tsx"), input);
    return execFileSync("bun", ["lint", "--no-script", "--max-warnings=0", "src"], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
};

describe("Bun lint quality gate", () => {
  test("accepts refresh triggers without dropping effect dependencies", () => {
    expect(() =>
      lint(
        'import { useEffect } from "react"; export function useRefresh(key: number) { useEffect(() => { document.title = "ready"; }, [key]); }',
      ),
    ).not.toThrow();
  });

  test("rejects invalid source snippets", () => {
    for (const input of [
      "export function unused() { const value = 1; return 0; }",
      'import { useEffect } from "react"; export function useTitle(title: string) { useEffect(() => { document.title = title; }, []); }',
      'import { test } from "bun:test"; test.only("focused", () => {});',
      'import { test } from "bun:test"; test.skip("skipped", () => {});',
    ]) {
      expect(() => lint(input)).toThrow();
    }
  });
});
