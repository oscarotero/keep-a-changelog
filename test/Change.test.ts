import { describe, expect, it } from "vitest";
import { Change } from "../mod.ts";

describe("Change class", () => {
  it("should extract issues from text", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - #777", issues);
    expect(text).toBe("some change - [#777]");
    expect(issues.includes("777")).toBeTruthy();
  });

  it("should extract multiple issues", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - #777, #778", issues);
    expect(text).toBe("some change - [#777], [#778]");
    expect(issues.includes("777")).toBeTruthy();
    expect(issues.includes("778")).toBeTruthy();
  });

  it("should extract issues with brackets", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - [#777]", issues);
    expect(text).toBe("some change - [#777]");
    expect(issues.includes("777")).toBeTruthy();
  });

  it("should not extract issues which are part of a link", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - [#777](https://example.com)", issues);
    expect(text).toBe("some change - [#777](https://example.com)");
    expect(issues).toHaveLength(0);
  });

  it("should extract issues with a period after them", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - #777. [#778].", issues);
    expect(text).toBe("some change - [#777]. [#778].");
    expect(issues.includes("777")).toBeTruthy();
    expect(issues.includes("778")).toBeTruthy();
  });

  it("should not extract issues which are escaped", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - \\#777, \\[#778], [\\#779]", issues);
    expect(text).toBe("some change - \\#777, \\[#778], [\\#779]");
    expect(issues).toHaveLength(0);
  });

  it("should not extract issues which are in code", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - `#777`", issues);
    expect(text).toBe("some change - `#777`");
    expect(issues).toHaveLength(0);
  });

  it("should not extract issues which are not preceded by whitespace or commas", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change#777", issues);
    expect(text).toBe("some change#777");
    expect(issues).toHaveLength(0);
  });

  it("should extract issues which are separated by a comma", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change #777,#778", issues);
    expect(text).toBe("some change [#777],[#778]");
    expect(issues.includes("777")).toBeTruthy();
    expect(issues.includes("778")).toBeTruthy();
  });

  it("should not extract issues which include non-numeric characters", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - #77a", issues);
    expect(text).toBe("some change - #77a");
    expect(issues).toHaveLength(0);
  });

  it("should not extract issues which are inside parentheses without brackets", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - (#777)", issues);
    expect(text).toBe("some change - (#777)");
    expect(issues).toHaveLength(0);
  });

  it("should extract issues which are inside parentheses with brackets", function () {
    const issues: string[] = [];
    const text = Change.extractIssues("some change - ([#777])", issues);
    expect(text).toBe("some change - ([#777])");
    expect(issues.includes("777")).toBeTruthy();
  });

  it("should use given bullet style", function () {
    const change = new Change("some change");
    const result = change.toString("*");
    expect(result).toBe("* some change");
  });
});
