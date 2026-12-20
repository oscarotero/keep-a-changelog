import { afterEach, describe, expect, it } from "vitest";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

const today = new Date().toISOString().slice(0, 10);

const released = `# Changelog

## [0.1.0] - 2026-01-01
### Added
- First version
`;

const unreleased = `# Changelog

## [Unreleased]
### Added
- Existing entry

## [0.1.0] - 2026-01-01
### Added
- First version
`;

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

interface Result {
  status: number | null;
  stdout: string;
  stderr: string;
  changelog: string;
}

/** Runs the CLI in a temporary directory with the given CHANGELOG.md content */
function runOnFile(content: string | undefined, args: string[], input?: string): Result {
  const dir = mkdtempSync(join(tmpdir(), "keep-a-changelog-"));
  const file = join(dir, "CHANGELOG.md");
  dirs.push(dir);

  if (content !== undefined) {
    writeFileSync(file, content);
  }

  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [bin, "--url=https://github.com/user/repo", ...args],
    { cwd: dir, input, encoding: "utf8" },
  );

  return { status, stdout, stderr, changelog: existsSync(file) ? readFileSync(file, "utf8") : "" };
}

describe("CLI latest release", () => {
  const body = `Release summary.

### Added
- Latest feature
- Another feature

### Fixed
- Latest correction
`;

  const datedReleases = `# Changelog

## [Unreleased]
### Added
- Future feature

## [2.0.0] - 2026-04-05

${body}
## [1.0.0] - 2026-04-04
### Added
- Older feature
`;

  it.each([
    ["--latest-release", "2.0.0\n"],
    ["--latest-release-full", `## 2.0.0 - 2026-04-05\n${body}`],
    ["--latest-release-body", body],
  ])("prints the expected output for %s", (flag, stdout) => {
    expect(runOnFile(datedReleases, [flag], "")).toEqual({
      status: 0,
      stdout,
      stderr: "",
      changelog: datedReleases,
    });
  });

  it("prints nothing when no release has a date", () => {
    const onlyUndated = `# Changelog

## [Unreleased]
### Added
- Future feature

## [2.0.0] - Unreleased
### Fixed
- Undated fix
`;

    expect(runOnFile(onlyUndated, ["--latest-release-body"], "")).toEqual({
      status: 0,
      stdout: "",
      stderr: "",
      changelog: onlyUndated,
    });
  });
});

describe("CLI entries", () => {
  it("adds an entry to the unreleased release, with the issue links", () => {
    const { status, changelog } = runOnFile(unreleased, ["--fixed", "Crash on empty file #12"]);

    expect(status).toBe(0);
    expect(changelog).toContain(
      "## [Unreleased]\n### Added\n- Existing entry\n\n### Fixed\n- Crash on empty file [#12]\n",
    );
    expect(changelog).toContain("[#12]: https://github.com/user/repo/issues/12");
  });

  it("adds several entries of several types in their order", () => {
    const { status, changelog } = runOnFile(unreleased, [
      "--added",
      "Feature A",
      "--fixed",
      "Bug",
      "--added",
      "Feature B",
    ]);

    expect(status).toBe(0);
    expect(changelog).toContain(
      "### Added\n- Existing entry\n- Feature A\n- Feature B\n\n### Fixed\n- Bug\n",
    );
  });

  it("creates the unreleased release when there is none", () => {
    const { status, changelog } = runOnFile(released, ["--fixed", "Bug"]);

    expect(status).toBe(0);
    expect(changelog).toContain("## [Unreleased]\n### Fixed\n- Bug\n\n## [0.1.0] - 2026-01-01");
  });

  it("adds the entries to the release created with --create", () => {
    const { status, changelog } = runOnFile(released, ["--create", "patch", "--fixed", "Bug"]);

    expect(status).toBe(0);
    expect(changelog).toContain(
      "## [0.1.1] - Unreleased\n### Fixed\n- Bug\n\n## [0.1.0] - 2026-01-01",
    );
    expect(changelog).not.toContain("## [Unreleased]");
  });

  it("releases the entries, calculating the version from their types", () => {
    const fixed = runOnFile(released, ["--fixed", "Bug", "--release"]);
    const added = runOnFile(released, ["--added", "Feature", "--release"]);

    expect(fixed.status).toBe(0);
    expect(fixed.changelog).toContain(`## [0.1.1] - ${today}\n### Fixed\n- Bug\n`);
    expect(added.status).toBe(0);
    expect(added.changelog).toContain(`## [0.2.0] - ${today}\n### Added\n- Feature\n`);
  });

  it("releases a patch version with a single changed entry", () => {
    const content = `# CHANGELOG
The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## 1.17.0 - 2026-11-13
### Changed
- [@dev]: Switched the runtime to Node 26.

## 1.16.0 - 2026-08-06
### Removed
- [@dev] Removed a dependency.
`;
    const { status, changelog } = runOnFile(content, [
      "--changed",
      "[@dependabot] Bump foo from 1.2.3 to 1.2.4",
      "--release",
      "--version",
      "patch",
    ]);

    expect(status).toBe(0);
    expect(changelog).toContain(
      `## [1.17.1] - ${today}
### Changed
- [@dependabot] Bump foo from 1.2.3 to 1.2.4

## [1.17.0] - 2026-11-13
### Changed
- [@dev]: Switched the runtime to Node 26.

## [1.16.0] - 2026-08-06
### Removed
- [@dev] Removed a dependency.
`,
    );
    expect(changelog.match(/^## /gm)).toHaveLength(3);
  });

  it("releases the unreleased changes and adds the entries to a new unreleased release", () => {
    const { status, changelog } = runOnFile(unreleased, [
      "--create",
      "none",
      "--release",
      "--added",
      "Next feature",
    ]);

    expect(status).toBe(0);
    expect(changelog).toContain(
      `## [Unreleased]\n### Added\n- Next feature\n\n## [0.2.0] - ${today}\n### Added\n- Existing entry\n`,
    );
  });

  it("adds the entries to the version given with --version", () => {
    const { status, changelog } = runOnFile(released, ["--version", "0.1.0", "--fixed", "Bug"]);

    expect(status).toBe(0);
    expect(changelog).toContain(
      "## [0.1.0] - 2026-01-01\n### Added\n- First version\n\n### Fixed\n- Bug\n",
    );
    expect(changelog).not.toContain("Unreleased");
  });

  it("fails when the version given with --version does not exist", () => {
    const { status, stderr, changelog } = runOnFile(released, [
      "--version",
      "9.9.9",
      "--fixed",
      "Bug",
    ]);

    expect(status).toBe(1);
    expect(stderr).toContain("Release 9.9.9 not found");
    expect(changelog).toBe(released);
  });

  it("fails when --version is a keyword without --release", () => {
    const { status, stderr, changelog } = runOnFile(released, [
      "--version",
      "patch",
      "--fixed",
      "Bug",
    ]);

    expect(status).toBe(1);
    expect(stderr).toContain("Use --create patch");
    expect(changelog).toBe(released);
  });

  it("fails with an empty entry", () => {
    const { status, stderr, changelog } = runOnFile(released, ["--fixed="]);

    expect(status).toBe(1);
    expect(stderr).toContain("The --fixed entry is empty");
    expect(changelog).toBe(released);
  });

  it("adds the entries to the first version with --init", () => {
    const { status, changelog } = runOnFile(undefined, ["--init", "--added", "Feature"]);

    expect(status).toBe(0);
    expect(changelog).toContain(`## [0.1.0] - ${today}\nFirst version\n\n### Added\n- Feature\n`);
  });

  it("asks for the entries with --interactive", () => {
    const { status, stderr, changelog } = runOnFile(
      released,
      ["--security", "Flag entry", "--interactive"],
      "fixed\nCrash\nunknown\nAdded\nFeature\n\n",
    );

    expect(status).toBe(0);
    expect(stderr).toContain('Invalid type "unknown"');
    expect(changelog).toContain(
      "## [Unreleased]\n### Added\n- Feature\n\n### Fixed\n- Crash\n\n### Security\n- Flag entry\n",
    );
  });

  it("stops asking at the end of the input with --interactive", () => {
    const { status, changelog } = runOnFile(released, ["-i"], "fixed\nCrash");

    expect(status).toBe(0);
    expect(changelog).toContain("## [Unreleased]\n### Fixed\n- Crash\n");
  });
});
