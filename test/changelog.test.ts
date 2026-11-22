import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Change, Changelog, parser, Release } from "../mod.ts";
import customRelease from "./fixture/CustomRelease.ts";

describe("Changelog", () => {
  const changelogFile = new URL("./changelog.md", import.meta.url).pathname;
  const expectedFile = new URL("./changelog.expected.md", import.meta.url).pathname;
  const expectedFileLinted = new URL("./changelog.expected.linted.md", import.meta.url).pathname;
  const emptyExpectedFile = new URL("./empty.expected.md", import.meta.url).pathname;

  const changelog = parser(readFileSync(changelogFile, "utf-8"));
  const expected = readFileSync(expectedFile, "utf-8");
  const expectedLinted = readFileSync(expectedFileLinted, "utf-8");
  const emptyExpected = readFileSync(emptyExpectedFile, "utf-8");

  it("Changelog testing", () => {
    // should generate an empty changelog
    expect(new Changelog("Changelog").toString()).toBe(emptyExpected);

    // should match the generated changelog with the expected
    changelog.format = "compact";
    expect(changelog.toString().trim()).toBe(expected.trim());

    // should match the generated changelog with the expected
    changelog.format = "markdownlint";
    expect(changelog.toString().trim()).toBe(expectedLinted.trim());
  });

  it("should find an Unreleased release if no argument is passed in", () => {
    const changelog = new Changelog("Changelog");
    const unreleased = new Release();
    const versioned = new Release("1.2.3");
    changelog.addRelease(unreleased).addRelease(versioned);
    expect(changelog.findRelease()).toBe(unreleased);
  });

  it("should find an Unreleased release if null is passed in", () => {
    const changelog = new Changelog("Changelog");
    const unreleased = new Release();
    const versioned = new Release("1.2.3");
    changelog.addRelease(unreleased).addRelease(versioned);
    expect(changelog.findRelease(undefined)).toBe(unreleased);
  });

  it("should return undefined when there is no Unreleased release", () => {
    const changelog = new Changelog("Changelog");
    const versioned = new Release("1.2.3");
    changelog.addRelease(versioned);
    expect(changelog.findRelease(undefined)).toBeUndefined();
  });

  it("should find the given release", () => {
    const changelog = new Changelog("Changelog");
    const unreleased = new Release();
    const versioned = new Release("1.2.3");
    changelog.addRelease(unreleased).addRelease(versioned);
    expect(changelog.findRelease("1.2.3")).toBe(versioned);
  });

  it("should return undefined for a non-existent release", () => {
    const changelog = new Changelog("Changelog");
    const unreleased = new Release();
    const versioned = new Release("1.2.3");
    changelog.addRelease(unreleased).addRelease(versioned);
    expect(changelog.findRelease("1.0.0")).toBeUndefined();
  });

  it("Release testing", () => {
    //should be true for a new release with no description
    expect(new Release().isEmpty()).toBeTruthy();
    expect(new Release("1.2.3").isEmpty()).toBeTruthy();
    expect(new Release("1.2.3", new Date()).isEmpty()).toBeTruthy();
    expect(new Release("1.2.3", new Date(), "     ").isEmpty()).toBeTruthy();

    // should be false if a description is set
    expect(new Release(undefined, undefined, "description").isEmpty()).toBeFalsy();
    expect(new Release("1.2.3", undefined, "description").isEmpty()).toBeFalsy();
    expect(new Release("1.2.3", new Date(), "description").isEmpty()).toBeFalsy();

    // should be false if changes are added
    expect(new Release().added("added").isEmpty()).toBeFalsy();
    expect(new Release().changed("changed").isEmpty()).toBeFalsy();
    expect(new Release().deprecated("deprecated").isEmpty()).toBeFalsy();
    expect(new Release().removed("removed").isEmpty()).toBeFalsy();
    expect(new Release().fixed("fixed").isEmpty()).toBeFalsy();
    expect(new Release().security("security").isEmpty()).toBeFalsy();
  });

  it("should update the version of a null-version release", () => {
    const release = new Release();
    expect(release.version).toBeUndefined();
    release.setVersion("1.2.3");
    expect(release.version).toBe("1.2.3");
  });

  it("should update the version of a versioned release", () => {
    const release = new Release("1.2.2");
    expect(release.version).toBe("1.2.2");
    release.setVersion("1.2.3");
    expect(release.version).toBe("1.2.3");
  });

  it("should sort the parent changelog's releases", () => {
    const release = new Release("1.2.2");
    release.changelog = new Changelog("Changelog");
    let sortCalled = false;
    release.changelog.sortReleases = () => (sortCalled = true);
    expect(sortCalled).toBeFalsy();
    release.setVersion("1.2.3");
    expect(sortCalled).toBeTruthy();
  });

  it("should update the date of a null-date release", () => {
    const release = new Release();
    expect(release.version).toBeUndefined();
    release.setDate("2019-02-02");
    expect(release.date).toBeInstanceOf(Date);
    expect(release.date?.getUTCFullYear()).toBe(2019);
    expect(release.date?.getUTCMonth()).toBe(1);
    expect(release.date?.getUTCDate()).toBe(2);
  });

  it("should update the date of a dated release", () => {
    const release = new Release("1.2.3", "2018-05-05");
    expect(release.date).toBeInstanceOf(Date);
    expect(release.date?.getUTCFullYear()).toBe(2018);
    expect(release.date?.getUTCMonth()).toBe(4);
    expect(release.date?.getUTCDate()).toBe(5);
    release.setDate("2019-02-02");
    expect(release.date).toBeInstanceOf(Date);
    expect(release.date?.getUTCFullYear()).toBe(2019);
    expect(release.date?.getUTCMonth()).toBe(1);
    expect(release.date?.getUTCDate()).toBe(2);
  });

  it("should combine changes with other release", () => {
    const releaseA = new Release();
    releaseA.addChange("added", "foo");
    const releaseB = new Release();
    releaseB.addChange("added", "bar");

    const expectedResult = new Map<string, Change[]>();
    expectedResult.set("added", [new Change("foo"), new Change("bar")]);
    expectedResult.set("changed", []);
    expectedResult.set("deprecated", []);
    expectedResult.set("removed", []);
    expectedResult.set("fixed", []);
    expectedResult.set("security", []);

    releaseA.combineChanges(releaseB.changes);

    expect(releaseA.changes.get("added")).toEqual(expectedResult.get("added"));
    expect(releaseA.changes.get("changed")).toEqual(expectedResult.get("changed"));
    expect(releaseA.changes.get("deprecated")).toEqual(expectedResult.get("deprecated"));
    expect(releaseA.changes.get("removed")).toEqual(expectedResult.get("removed"));
    expect(releaseA.changes.get("fixed")).toEqual(expectedResult.get("fixed"));
    expect(releaseA.changes.get("security")).toEqual(expectedResult.get("security"));
  });

  it("adds a change with a new method maintenance()", () => {
    expect(customRelease().maintenance("maintenance").isEmpty()).toBeFalsy();
  });
  it("creates release entry with Maintanace subsection", () => {
    const release = customRelease().maintenance("upgrade").maintenance("fix vulnerabilities");
    const expectedResult = [
      "## Unreleased",
      "### Maintenance",
      "- upgrade",
      "- fix vulnerabilities",
    ].join("\n");

    expect(release.toString()).toBe(expectedResult);
  });
});
