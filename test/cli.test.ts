import { describe, it, expect } from "vitest";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const bin = fileURLToPath(new URL("../bin.ts", import.meta.url));

const linkReference = /^\[[^\]]+\]:/m;

function run(...args: string[]): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [bin, ...args], { cwd: root, encoding: "utf8" });
}

describe("CLI --no-url", () => {
  it("generates no link references nor brackets around versions", () => {
    const { status, stdout } = run("--file=test/changelog.md", "--dry-run", "--no-url");

    expect(status).toBe(0);
    expect(stdout).toContain("## Unreleased [YANKED]");
    expect(stdout).toContain("## 1.0.0 - 2017-06-20");
    expect(stdout).not.toMatch(/^## \[/m);
    expect(stdout).not.toMatch(linkReference);
  });

  it("keeps the links when --url is given instead", () => {
    const { status, stdout } = run(
      "--file=test/changelog.md",
      "--dry-run",
      "--url=https://github.com/user/repo",
    );

    expect(status).toBe(0);
    expect(stdout).toContain("## [1.0.0] - 2017-06-20");
    expect(stdout).toContain("[1.0.0]: https://github.com/user/repo/compare/v0.3.0...v1.0.0");
    expect(stdout).toContain("[#1]: https://github.com/user/repo/issues/1");
  });

  it("applies to a new changelog created with --init", () => {
    const { status, stdout } = run("--init", "--dry-run", "--no-url", "--version=1.0.0");

    expect(status).toBe(0);
    expect(stdout).toMatch(/^## 1\.0\.0 - \d{4}-\d{2}-\d{2}$/m);
    expect(stdout).not.toMatch(linkReference);
  });

  it("cannot be combined with --url", () => {
    const { status, stdout, stderr } = run(
      "--file=test/changelog.md",
      "--dry-run",
      "--no-url",
      "--url=https://github.com/user/repo",
    );

    expect(status).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("The --url and --no-url options cannot be used together");
  });
});
