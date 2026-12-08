import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin.ts", import.meta.url));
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

interface Result {
  status: number | null;
  stderr: string;
  changelog: string;
}

/** Runs the CLI in a temporary directory with the given CHANGELOG.md content */
function run(content: string | undefined, args: string[], input?: string): Result {
  const dir = mkdtempSync(join(tmpdir(), "keep-a-changelog-"));
  const file = join(dir, "CHANGELOG.md");
  dirs.push(dir);

  if (content !== undefined) {
    writeFileSync(file, content);
  }

  const { status, stderr } = spawnSync(
    process.execPath,
    [bin, "--url=https://github.com/user/repo", ...args],
    { cwd: dir, input, encoding: "utf8" },
  );

  return { status, stderr, changelog: existsSync(file) ? readFileSync(file, "utf8") : "" };
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("CLI entries", () => {
  it("adds an entry to the unreleased release, with the issue links", () => {
    const { status, changelog } = run(unreleased, ["--fixed", "Crash on empty file #12"]);

    expect(status).toBe(0);
    expect(changelog).toContain(
      "## [Unreleased]\n### Added\n- Existing entry\n\n### Fixed\n- Crash on empty file [#12]\n",
    );
    expect(changelog).toContain("[#12]: https://github.com/user/repo/issues/12");
  });

  it("adds several entries of several types in their order", () => {
    const { status, changelog } = run(unreleased, [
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
    const { status, changelog } = run(released, ["--fixed", "Bug"]);

    expect(status).toBe(0);
    expect(changelog).toContain("## [Unreleased]\n### Fixed\n- Bug\n\n## [0.1.0] - 2026-01-01");
  });

  it("adds the entries to the release created with --create", () => {
    const { status, changelog } = run(released, ["--create", "patch", "--fixed", "Bug"]);

    expect(status).toBe(0);
    expect(changelog).toContain(
      "## [0.1.1] - Unreleased\n### Fixed\n- Bug\n\n## [0.1.0] - 2026-01-01",
    );
    expect(changelog).not.toContain("## [Unreleased]");
  });

  it("releases the entries, calculating the version from their types", () => {
    const fixed = run(released, ["--fixed", "Bug", "--release"]);
    const added = run(released, ["--added", "Feature", "--release"]);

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
    const { status, changelog } = run(content, [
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
    const { status, changelog } = run(unreleased, [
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
    const { status, changelog } = run(released, ["--version", "0.1.0", "--fixed", "Bug"]);

    expect(status).toBe(0);
    expect(changelog).toContain(
      "## [0.1.0] - 2026-01-01\n### Added\n- First version\n\n### Fixed\n- Bug\n",
    );
    expect(changelog).not.toContain("Unreleased");
  });

  it("fails when the version given with --version does not exist", () => {
    const { status, stderr, changelog } = run(released, ["--version", "9.9.9", "--fixed", "Bug"]);

    expect(status).toBe(1);
    expect(stderr).toContain("Release 9.9.9 not found");
    expect(changelog).toBe(released);
  });

  it("fails when --version is a keyword without --release", () => {
    const { status, stderr, changelog } = run(released, ["--version", "patch", "--fixed", "Bug"]);

    expect(status).toBe(1);
    expect(stderr).toContain("Use --create patch");
    expect(changelog).toBe(released);
  });

  it("fails with an empty entry", () => {
    const { status, stderr, changelog } = run(released, ["--fixed="]);

    expect(status).toBe(1);
    expect(stderr).toContain("The --fixed entry is empty");
    expect(changelog).toBe(released);
  });

  it("adds the entries to the first version with --init", () => {
    const { status, changelog } = run(undefined, ["--init", "--added", "Feature"]);

    expect(status).toBe(0);
    expect(changelog).toContain(`## [0.1.0] - ${today}\nFirst version\n\n### Added\n- Feature\n`);
  });

  it("asks for the entries with --interactive", () => {
    const { status, stderr, changelog } = run(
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
    const { status, changelog } = run(released, ["-i"], "fixed\nCrash");

    expect(status).toBe(0);
    expect(changelog).toContain("## [Unreleased]\n### Fixed\n- Crash\n");
  });
});
