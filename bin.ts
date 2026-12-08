#!/usr/bin/env node

import { join } from "node:path";
import { parseArgs } from "node:util";
import { cwd, exit } from "node:process";
import { readFileSync, writeFileSync } from "node:fs";
import { parse as parseIni } from "ini";
import { parse } from "semver";
import { Changelog, parser, Release } from "./mod.ts";
import getSettingsForURL from "./src/settings.ts";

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

    changelog.addRelease(new Release(version, new Date(), "First version"));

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

  if (values.release) {
    assertVersion(values.version);
    let version = isKeywordVersion(values.version)
      ? getResolvedVersion(values.version, changelog, false)
      : values.version;

    const release = [...changelog.releases].reverse().find((release) => {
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

    const release = changelog.releases.find((release) => release.version === version);

    if (release) {
      console.warn("Release already exists.");
    } else {
      changelog.addRelease(new Release(version));
    }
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

  --dry-run                 Show the result without writing to the file
  --no-v-prefix             Do not add a "v" prefix to the version
  --no-sort-releases        Do not sort releases
  --head                    Set the HEAD link
  --quiet                   Do not print errors
  --help, -h                Show this help message
`);
}
