#!/usr/bin/env node

import { join } from "node:path";
import { parseArgs } from "node:util";
import { createInterface } from "node:readline";
import { cwd, exit, stderr, stdin } from "node:process";
import { readFileSync, writeFileSync } from "node:fs";
import { parse as parseIni } from "ini";
import { parse } from "semver";
import { Changelog, parser, Release } from "./mod.ts";
import getSettingsForURL from "./src/settings.ts";

const changeTypes = ["added", "changed", "deprecated", "removed", "fixed", "security"] as const;

type ChangeType = (typeof changeTypes)[number];
type Entry = [type: ChangeType, text: string];

const { values } = parseArgs({
  options: {
    help: {
      type: "boolean",
      short: "h",
    },
    file: {
      type: "string",
      default: "CHANGELOG.md",
    },
    format: {
      type: "string",
      default: "compact",
    },
    release: {
      type: "boolean",
    },
    version: {
      type: "string",
    },
    init: {
      type: "boolean",
    },
    create: {
      type: "string",
    },
    url: {
      type: "string",
    },
    "no-url": {
      type: "boolean",
    },
    https: {
      type: "boolean",
      default: true,
    },
    quiet: {
      type: "boolean",
    },
    head: {
      type: "string",
    },
    combine: {
      type: "boolean",
    },
    "bullet-style": {
      type: "string",
      default: "-",
    },
    "latest-release": {
      type: "boolean",
    },
    "latest-release-full": {
      type: "boolean",
    },
    "no-v-prefix": {
      type: "boolean",
    },
    "no-sort-releases": {
      type: "boolean",
    },
    "dry-run": {
      type: "boolean",
    },
    added: {
      type: "string",
      multiple: true,
    },
    changed: {
      type: "string",
      multiple: true,
    },
    deprecated: {
      type: "string",
      multiple: true,
    },
    removed: {
      type: "string",
      multiple: true,
    },
    fixed: {
      type: "string",
      multiple: true,
    },
    security: {
      type: "string",
      multiple: true,
    },
    interactive: {
      type: "boolean",
      short: "i",
    },
  },
});

const file = join(cwd(), values.file);

try {
  if (values.help) {
    showHelp();
    exit(0);
  }

  if (values.url !== undefined && values["no-url"]) {
    throw new Error("The --url and --no-url options cannot be used together");
  }

  if (values.init) {
    assertVersion(values.version);
    const changelog = new Changelog("Changelog");
    const version = isKeywordVersion(values.version)
      ? getResolvedVersion(values.version, changelog)
      : values.version || "0.1.0";
    const release = new Release(version, new Date(), "First version");

    changelog.addRelease(release);
    addEntries(release, await getEntries());

    changelog.format = values.format as "compact" | "markdownlint";
    changelog.bulletStyle = values["bullet-style"] as "-" | "*" | "+";

    save(file, changelog, values["dry-run"] ? "dry-run" : "new");
    exit(0);
  }

  const changelog = parser(readFileSync(file, { encoding: "utf8" }), {
    autoSortReleases: !values["no-sort-releases"],
  });
  changelog.format = values.format as "compact" | "markdownlint";
  changelog.bulletStyle = values["bullet-style"] as "-" | "*" | "+";
  if (values["no-v-prefix"]) {
    changelog.tagNameBuilder = (release) => String(release.version);
  }

  if (values["latest-release"]) {
    const release = changelog.releases.find((release) => release.date && release.version);

    if (release) {
      console.log(release.version?.toString());
    }

    exit(0);
  }

  if (values["latest-release-full"]) {
    const release = changelog.releases.find((release) => release.date && release.version);

    if (release) {
      console.log(release.toString());
    }

    exit(0);
  }

  const entries = await getEntries();

  if (values.release || entries.length) {
    assertVersion(values.version);
  }

  // The version to release, or the release that gets the entries
  const targetVersion =
    values.release && isKeywordVersion(values.version)
      ? getResolvedVersion(values.version, changelog, false)
      : values.version;

  // Added before releasing, so the release includes them and its version is calculated with them.
  // With --create, the entries go to the created release instead.
  if (entries.length && !values.create) {
    addEntries(getEntriesTarget(changelog, targetVersion), entries);
  }

  if (values.release) {
    let version = targetVersion;
    const release = findUnreleased(changelog, version);

    if (release) {
      release.date = new Date();

      if (!version) {
        version = release.version ?? getResolvedVersion(getNextVersion(release), changelog);
      }

      release.setVersion(version);
    } else {
      console.error("Not found any valid unreleased version");
      exit(1);
    }
  }

  if (values.combine) {
    const combinedReleases = changelog.releases.reduce(
      (acc, release) => {
        if (release.version) {
          if (acc[release.version]) {
            acc[release.version].combineChanges(release.changes);
          } else {
            acc[release.version] = release;
          }
        }
        return acc;
      },
      {} as Record<string, (typeof changelog.releases)[0]>,
    );

    changelog.releases = Object.values(combinedReleases);
  }

  if (values.create) {
    assertVersion(values.create);
    let version = values.create || undefined;

    if (isKeywordVersion(version)) {
      version = getResolvedVersion(version, changelog);
    }

    let release = changelog.releases.find((release) => release.version === version);

    if (release) {
      console.warn("Release already exists.");
    } else {
      release = new Release(version);
      changelog.addRelease(release);
    }

    addEntries(release, entries);
  }

  save(file, changelog, values["dry-run"] ? "dry-run" : "edit");
} catch (err) {
  console.error(red((err as Error).message));

  if (!values.quiet) {
    exit(1);
  }
}

type Mode = "new" | "edit" | "dry-run";

function save(file: string, changelog: Changelog, mode: Mode) {
  if (values["no-url"]) {
    // Without a URL the changelog has no link references and no brackets around versions
    changelog.url = undefined;
  } else {
    changelog.url = values.url || changelog.url || getRemoteUrl(values.https);

    if (!changelog.url) {
      console.error(
        red('Please, set the repository url with --url="https://github.com/username/repository"'),
      );
      changelog.url = "https://example.com";
    }
  }

  if (changelog.url) {
    const settings = getSettingsForURL(changelog.url);

    if (settings) {
      changelog.head = settings.head;
      changelog.tagLinkBuilder = settings.tagLink;
    }
  }

  if (values.head) {
    changelog.head = values.head;
  }

  if (mode === "dry-run") {
    console.log(changelog.toString());
  } else {
    writeFileSync(file, changelog.toString());

    if (mode === "new") {
      console.log(green("Generated new file"), file);
    } else {
      console.log(green("Updated file"), file);
    }
  }
}

function red(message: string) {
  return "\u001b[" + 31 + "m" + message + "\u001b[" + 39 + "m";
}

function green(message: string) {
  return "\u001b[" + 32 + "m" + message + "\u001b[" + 39 + "m";
}

function normalizeUrl(url: string, https: boolean) {
  // remove .git suffix
  url = url.replace(/\.git$/, "");

  // normalize git@host urls
  if (url.startsWith("git@")) {
    url = url.replace(/^git@([^:]+):(.*)$/, (https ? "https" : "http") + "://$1/$2");
  }

  // codeberg ssh urls
  if (url.startsWith("ssh://git@")) {
    url.replace("ssh://git@", "https://");
  }

  // remove trailing slashes
  url = url.replace(/\/+$/, "");
  return new URL(url);
}

function getRemoteUrl(https = true) {
  try {
    const file = join(cwd(), ".git", "config");
    const content = readFileSync(file, { encoding: "utf8" });
    const data = parseIni(content);
    const origin = data['remote "origin"'] as { url?: string };

    if (!origin?.url) {
      return;
    }

    return normalizeUrl(origin.url, https).href;
  } catch (err) {
    console.error(red((err as Error).message));
    // Ignore
  }
}

function assertVersion(version?: string) {
  if (version && version !== "none") {
    if (!isKeywordVersion(version)) {
      if (!parse(version)) {
        throw new Error(
          `Invalid version (${version}). Use a semver or the keywords "major", "minor", "patch" or "none"`,
        );
      }
    }
  }
}

function isKeywordVersion(version?: string): version is "major" | "minor" | "patch" {
  return version === "major" || version === "minor" || version === "patch";
}

function getResolvedVersion(
  version: "major" | "minor" | "patch",
  changelog: Changelog,
  allVersions = true,
) {
  const latestRelease = changelog.releases.find(
    (release) => (allVersions || release.date) && release.parsedVersion,
  );

  let major = 0,
    minor = 0,
    patch = 0;

  if (latestRelease?.parsedVersion) {
    major = latestRelease.parsedVersion.major;
    minor = latestRelease.parsedVersion.minor;
    patch = latestRelease.parsedVersion.patch;
  }

  if (version === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (version === "minor") {
    minor += 1;
    patch = 0;
  } else if (version === "patch") {
    patch += 1;
  }

  return `${major}.${minor}.${patch}`;
}

function getNextVersion(release: Release) {
  if (release.changes.get("removed")?.length || release.changes.get("changed")?.length) {
    return "major";
  }
  if (release.changes.get("added")?.length || release.changes.get("deprecated")?.length) {
    return "minor";
  }
  return "patch";
}

/** The oldest unreleased release, which is the one that --release releases */
function findUnreleased(changelog: Changelog, version?: string): Release | undefined {
  return [...changelog.releases].reverse().find((release) => {
    if (release.date) {
      if (release.version?.toString() === version) {
        console.error(`The version ${version} is already released`);
        exit(1);
      }
      return false;
    }

    if (version) {
      return !release.version || version === release.version.toString();
    }

    return true;
  });
}

/** The release that gets the entries when --create is not used */
function getEntriesTarget(changelog: Changelog, version?: string): Release {
  if (version && version !== "none" && !values.release) {
    if (isKeywordVersion(version)) {
      throw new Error(`Use --create ${version} to add the entries to a new ${version} version`);
    }

    const release = changelog.findRelease(version);

    if (!release) {
      throw new Error(`Release ${version} not found`);
    }

    return release;
  }

  let release = findUnreleased(changelog, version);

  if (!release) {
    release = new Release();
    changelog.addRelease(release);
  }

  return release;
}

function addEntries(release: Release, entries: Entry[]): void {
  for (const [type, text] of entries) {
    release.addChange(type, text);
  }
}

/** The entries given with the change type flags, followed by the ones typed with --interactive */
async function getEntries(): Promise<Entry[]> {
  const entries: Entry[] = [];

  for (const type of changeTypes) {
    for (const text of values[type] ?? []) {
      if (!text.trim()) {
        throw new Error(`The --${type} entry is empty`);
      }

      entries.push([type, text.trim()]);
    }
  }

  if (values.interactive) {
    entries.push(...(await askEntries()));
  }

  return entries;
}

/**
 * Asks for entries until an empty type is given.
 * Prompts are shown only in a terminal, and go to stderr to keep stdout for --dry-run.
 */
async function askEntries(): Promise<Entry[]> {
  const entries: Entry[] = [];
  const rl = createInterface({ input: stdin, output: stderr, terminal: stdin.isTTY });
  // The iterator queues the lines, so piped input is not lost between prompts
  const lines = rl[Symbol.asyncIterator]();

  async function ask(question: string): Promise<string | undefined> {
    if (stdin.isTTY) {
      rl.setPrompt(question);
      rl.prompt();
    }

    const { value, done } = await lines.next();

    return done ? undefined : String(value).trim();
  }

  try {
    while (true) {
      const type = (
        await ask(`Type (${changeTypes.join(", ")}), empty to finish: `)
      )?.toLowerCase();

      if (!type) {
        break;
      }

      if (!isChangeType(type)) {
        console.error(red(`Invalid type "${type}"`));
        continue;
      }

      const text = await ask("Entry: ");

      if (text === undefined) {
        break;
      }

      if (!text) {
        console.error(red("Empty entry, skipped"));
        continue;
      }

      entries.push([type, text]);
    }
  } finally {
    rl.close();
  }

  return entries;
}

function isChangeType(type: string): type is ChangeType {
  return (changeTypes as readonly string[]).includes(type);
}

function showHelp() {
  console.log(`keep-a-changelog

Usage: keep-a-changelog [options]

Options:
  --file, -f                Changelog file (default: CHANGELOG.md)
  --format                  Output format (default: compact)
  --bullet-style            Bullet point style (default: -)
  --url                     Repository URL
  --no-url                  Do not generate links nor brackets around versions (cannot be used with --url)

  --init                    Initialize a new changelog file
  --latest-release          Print the latest release version
  --latest-release-full     Print the latest release

  --release                 Set the date of the specified release
  --combine                 Combine changes from releases with the same version
  --create                  Create a new release. Optionally accepts a version number or 'patch', 'minor' or 'major'

  --added                   Add an entry of this type. The entries go to the unreleased release
  --changed                 (created if missing), to the release created with --create or to the
  --deprecated              version given with --version. All these flags can be repeated
  --removed
  --fixed
  --security
  --interactive, -i         Ask for the entries to add

  --dry-run                 Show the result without writing to the file
  --no-v-prefix             Do not add a "v" prefix to the version
  --no-sort-releases        Do not sort releases
  --head                    Set the HEAD link
  --quiet                   Do not print errors
  --help, -h                Show this help message
`);
}
