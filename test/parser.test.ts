import { describe, expect, it } from "vitest";
import { parser } from "../mod.ts";
import releaseCreator from "./fixture/CustomRelease.ts";
import getSettingsForURL from "../src/settings.ts";
import { readFileSync } from "node:fs";

const file = new URL("./changelog.custom.type.md", import.meta.url).pathname;
const fileGitlab = new URL("./changelog.gitlab.md", import.meta.url).pathname;
const fileAzdo = new URL("./changelog.azdo.md", import.meta.url).pathname;
const fileSort = new URL("./changelog.sort.md", import.meta.url).pathname;
const fileBitbucket = new URL("./changelog.bitbucket.md", import.meta.url).pathname;
const changelogContent = readFileSync(file, "utf-8");
const changelogContentGitlab = readFileSync(fileGitlab, "utf-8");
const changelogContentAzdo = readFileSync(fileAzdo, "utf-8");
const changelogContentSort = readFileSync(fileSort, "utf-8");
const changelogContentBitbucket = readFileSync(fileBitbucket, "utf-8");

describe("Parser", () => {
  it("parser testing", () => {
    // is unable to parse changelog with unknown types
    expect(() => parser(changelogContent)).toThrow();

    // parses a changelog with custom types using a custom releaseCreator
    const changelog = parser(changelogContent, { releaseCreator });
    expect(changelog.toString().trim()).toBe(changelogContent.trim());
  });

  it("parser testing auto sorting", () => {
    const changelog = parser(changelogContentSort);

    expect(changelog.releases[0].version).toBe("2.0.0");
  });

  it("parser testing manual sorting", () => {
    const changelog = parser(changelogContentSort, { autoSortReleases: false });

    changelog.sortReleases();

    expect(changelog.releases[0].version).toBe("2.0.0");
  });

  it("parser testing disabled auto sorting", () => {
    const changelog = parser(changelogContentSort, { autoSortReleases: false });

    expect(changelog.releases[0].version).toBe("1.0.1");
  });

  it("parser testing gitlab", () => {
    // parses a changelog with gitlab links
    const changelog = parser(changelogContentGitlab);

    // get settings from url
    expect(changelog.url).toBeTruthy();

    if (changelog.url) {
      const settings = getSettingsForURL(changelog.url);
      expect(settings).toBeTruthy();

      if (settings) {
        changelog.head = settings.head;
        changelog.tagLinkBuilder = settings.tagLink;
      }
    }

    expect(changelog.toString().trim()).toBe(changelogContentGitlab.trim());
  });

  it("parser testing Azure DevOps", () => {
    // parses a changelog with Azure DevOps links
    const changelog = parser(changelogContentAzdo);

    // get settings from url
    expect(changelog.url).toBeTruthy();

    if (changelog.url) {
      const settings = getSettingsForURL(changelog.url);
      expect(settings).toBeTruthy();

      if (settings) {
        changelog.head = settings.head;
        changelog.tagLinkBuilder = settings.tagLink;
      }
    }

    expect(changelog.toString().trim()).toBe(changelogContentAzdo.trim());
  });

  it("parser testing BitBucket", () => {
    // parses a changelog with Azure BitBucket links
    const changelog = parser(changelogContentBitbucket);

    // get settings from url
    expect(changelog.url).toBeTruthy();

    if (changelog.url) {
      const settings = getSettingsForURL(changelog.url);
      expect(settings).toBeTruthy();

      if (settings) {
        changelog.head = settings.head;
        changelog.tagLinkBuilder = settings.tagLink;
      }
    }

    expect(changelog.toString().trim()).toBe(changelogContentBitbucket.trim());
  });

  it("parser testing bold and italic text", () => {
    const changelogContent = `# Changelog
**Note:** dates are in UTC.

## 1.0.0 - 2026-01-02
**Breaking release**, read the guide first.
*Thanks* to everyone who helped.

### Added
- **Search** in all pages.
`;
    const changelog = parser(changelogContent);

    expect(changelog.description).toBe("**Note:** dates are in UTC.");
    expect(changelog.releases[0].description).toBe(
      "**Breaking release**, read the guide first.\n*Thanks* to everyone who helped.",
    );
    expect(changelog.toString().trim()).toBe(changelogContent.trim());
  });

  it("parser testing asterisk bullets", () => {
    const changelog = parser(`# Changelog
## 1.0.0 - 2026-01-02
### Added
* **Search** in all pages.
* *Dark* mode.
`);

    expect(changelog.releases[0].changes.get("added")!.map((change) => change.title)).toEqual([
      "**Search** in all pages.",
      "*Dark* mode.",
    ]);
  });

  it.each(["-", "*", "+"] as const)("parser testing round trip with %s bullets", (bulletStyle) => {
    const changelogContent = `# Changelog
All the changes.

## 1.0.0 - 2026-01-02
### Added
${bulletStyle} New page
  + with search
${bulletStyle} Dark mode

### Fixed
${bulletStyle} Broken links
`;
    const changelog = parser(changelogContent);
    changelog.bulletStyle = bulletStyle;

    expect(changelog.releases[0].changes.get("added")!.map((change) => change.title)).toEqual([
      "New page\n+ with search",
      "Dark mode",
    ]);
    expect(changelog.toString()).toBe(changelogContent);
  });

  it("parser testing plus signs outside bullets", () => {
    const changelogContent = `# Changelog
All the changes.

## 1.1.0 - 2026-02-01
~~~diff
- old
+ new
~~~

### Added
+ New page

## 1.0.0 - 2026-01-02
+ First version
`;
    const changelog = parser(changelogContent);
    changelog.bulletStyle = "+";

    expect(changelog.toString()).toBe(changelogContent);
  });

  it("parser testing Windows line endings", () => {
    const changelogContent = `# Changelog
First line.
Second line.

## [1.1.0] - 2026-02-01
### Added
- New page [#1]
  with search

## [1.0.0] - 2026-01-02
### Added
- First version

[#1]: https://github.com/oscarotero/keep-a-changelog/issues/1

[1.1.0]: https://github.com/oscarotero/keep-a-changelog/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/oscarotero/keep-a-changelog/releases/tag/v1.0.0
`;
    const changelog = parser(changelogContent.replaceAll("\n", "\r\n"));

    expect(changelog.url).toBe("https://github.com/oscarotero/keep-a-changelog");
    expect(changelog.toString()).toBe(changelogContent);
  });
});
