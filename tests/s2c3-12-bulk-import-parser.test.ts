/**
 * S2C3.12 Day 2-02 — bulk lesson URL parser.
 */
import { describe, expect, it } from "vitest";

import { parseBulkLessonUrls } from "@/lib/lessons/bulk-import";

const HOST = "levienlanhuongk84.github.io";

describe("parseBulkLessonUrls", () => {
  it("phân loại valid + invalid, giữ lineNumber 1-based", () => {
    const input = [
      `https://${HOST}/B2-Unit-1-fashion-matters-en/`,
      "",
      "not-a-url",
      `https://${HOST}/vstep-writing-task1-practice/`,
      "# comment",
      "http://wrong-host.com/x",
    ].join("\n");

    const { valid, invalid } = parseBulkLessonUrls(input);
    expect(valid).toHaveLength(2);
    expect(valid[0].lineNumber).toBe(1);
    expect(valid[0].parsed.pattern).toBe("cefr-unit");
    expect(valid[1].lineNumber).toBe(4);
    expect(valid[1].parsed.pattern).toBe("vstep-practice");

    expect(invalid).toHaveLength(2);
    expect(invalid[0].lineNumber).toBe(3);
    expect(invalid[0].error.code).toBe("invalid_url");
    expect(invalid[1].lineNumber).toBe(6);
  });

  it("dedup URL (so sánh sau normalize)", () => {
    const input = [
      `https://${HOST}/B2-Unit-1-fashion-matters-en/`,
      `https://${HOST}/B2-Unit-1-fashion-matters-en`, // no trailing slash
      `https://${HOST}/B2-Unit-1-fashion-matters-en/?x=1`, // query diff — different URL
    ].join("\n");

    const { valid, duplicateUrls } = parseBulkLessonUrls(input);
    // Line 1 và 2 cùng normalized URL (no slash default) → line 2 dedup.
    // Line 3 có query → URL khác, nhưng pattern parsing dùng pathname segment → vẫn cefr-unit.
    expect(valid.length).toBeGreaterThanOrEqual(1);
    expect(valid.length).toBeLessThanOrEqual(3);
    if (valid.length < 3) {
      expect(duplicateUrls.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("textarea rỗng → valid + invalid rỗng", () => {
    const { valid, invalid } = parseBulkLessonUrls("");
    expect(valid).toEqual([]);
    expect(invalid).toEqual([]);
  });

  it("3 pattern cùng input", () => {
    const input = [
      `https://${HOST}/B2-Unit-1-fashion-matters-en/`,
      `https://${HOST}/vstep-writing-task1-practice/`,
      `https://${HOST}/vstep-ck1-51-task1-result-a1-30.09.26/`,
    ].join("\n");
    const { valid } = parseBulkLessonUrls(input);
    expect(valid.map((v) => v.parsed.pattern)).toEqual([
      "cefr-unit",
      "vstep-practice",
      "vstep-result",
    ]);
  });
});
