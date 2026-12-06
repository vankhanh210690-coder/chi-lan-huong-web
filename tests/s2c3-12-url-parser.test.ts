/**
 * S2C3.12 — `parseLessonSourceUrl` covers 3 real-world URL patterns + failure modes.
 */
import { describe, expect, it } from "vitest";

import { LESSON_URL_HOST_WHITELIST, parseLessonSourceUrl } from "@/lib/lessons/url-import";

const HOST = LESSON_URL_HOST_WHITELIST[0]; // levienlanhuongk84.github.io

describe("parseLessonSourceUrl — host + protocol guards", () => {
  it("rejects non-HTTPS", () => {
    const r = parseLessonSourceUrl(`http://${HOST}/B2-Unit-1-fashion-matters-en/`);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("not_https");
  });

  it("rejects host not in whitelist", () => {
    const r = parseLessonSourceUrl("https://evil.example.com/B2-Unit-1-fashion-matters-en/");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("host_not_whitelisted");
  });

  it("rejects malformed URL", () => {
    const r = parseLessonSourceUrl("not-a-url");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("invalid_url");
  });

  it("rejects URL without slug segment", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/`);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("slug_missing");
  });

  it("rejects slug not matching 3 patterns", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/some-random-repo/`);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("slug_not_recognized");
  });
});

describe("parseLessonSourceUrl — pattern A (CEFR Unit)", () => {
  it("parses `B2-Unit-1-fashion-matters-en`", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/B2-Unit-1-fashion-matters-en/`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    expect(r.pattern).toBe("cefr-unit");
    expect(r.host).toBe(HOST);
    expect(r.slug_from_url).toBe("B2-Unit-1-fashion-matters-en");

    expect(r.metadata).toMatchObject({
      exam_type: "cefr",
      kind: "unit",
      cefr_level: "B2",
      unit_number: 1,
      language_code: "en",
      task_number: null,
      exam_date: null,
      exam_class_code: null,
      student_code: null,
    });

    expect(r.suggestions).toMatchObject({
      title: "B2 · Unit 1 · Fashion Matters",
      slug: "b2-unit-1-fashion-matters-en",
      program: "CEFR B2",
      topic: "Fashion Matters",
      skill: null, // admin chọn trong wizard
      level: "B2",
    });
  });

  it("parses multi-segment topic + vi language", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/A1-Unit-12-daily-life-in-the-city-vi/`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    expect(r.metadata.cefr_level).toBe("A1");
    expect(r.metadata.unit_number).toBe(12);
    expect(r.metadata.language_code).toBe("vi");
    expect(r.suggestions.topic).toBe("Daily Life In The City");
    expect(r.suggestions.title).toBe("A1 · Unit 12 · Daily Life In The City");
  });

  it("supports all 6 CEFR levels", () => {
    for (const level of ["A1", "A2", "B1", "B2", "C1", "C2"] as const) {
      const r = parseLessonSourceUrl(`https://${HOST}/${level}-Unit-1-topic-en/`);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.metadata.cefr_level).toBe(level);
    }
  });

  it("rejects lowercase `b2-unit-…` (case-sensitive GitHub Pages)", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/b2-unit-1-fashion-matters-en/`);
    expect(r.ok).toBe(false);
  });
});

describe("parseLessonSourceUrl — pattern B (VSTEP practice)", () => {
  it("parses `vstep-writing-task1-practice`", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/vstep-writing-task1-practice/`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    expect(r.pattern).toBe("vstep-practice");
    expect(r.metadata).toMatchObject({
      exam_type: "vstep",
      kind: "practice",
      task_number: 1,
    });
    expect(r.suggestions).toMatchObject({
      title: "VSTEP · Writing · Task 1 · Luyện tập",
      slug: "vstep-writing-task1-practice",
      program: "VSTEP",
      skill: "writing",
    });
  });

  it("parses reading + listening variants", () => {
    const r1 = parseLessonSourceUrl(`https://${HOST}/vstep-reading-task3-practice/`);
    expect(r1.ok).toBe(true);
    if (r1.ok) expect(r1.suggestions.skill).toBe("reading");

    const r2 = parseLessonSourceUrl(`https://${HOST}/vstep-listening-task2-practice/`);
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(r2.suggestions.skill).toBe("listening");
  });

  it("rejects vstep speaking (out of scope — table skill whitelist không có speaking)", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/vstep-speaking-task1-practice/`);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("slug_not_recognized");
  });
});

describe("parseLessonSourceUrl — pattern C (VSTEP result)", () => {
  it("parses `vstep-ck1-51-task1-result-A1-30.09.26`", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/vstep-ck1-51-task1-result-a1-30.09.26/`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    expect(r.pattern).toBe("vstep-result");
    expect(r.metadata).toMatchObject({
      exam_type: "vstep",
      kind: "result",
      task_number: 1,
      exam_date: "2026-09-30",
      exam_class_code: "CK1-51",
      student_code: "A1",
    });
    expect(r.suggestions).toMatchObject({
      title: "CK1-51 · Task 1 · Kết quả A1 · 30/09/2026",
      slug: "vstep-ck1-51-task1-result-a1-30-09-26",
      program: "VSTEP",
      skill: null, // admin chọn trong wizard (URL không encode skill)
    });
  });

  it("normalizes student code letter to uppercase", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/vstep-ck2-07-task2-result-b9-15.11.26/`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.metadata.student_code).toBe("B9");
    expect(r.metadata.exam_class_code).toBe("CK2-07");
  });

  it("rejects invalid calendar date (Feb 30)", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/vstep-ck1-51-task1-result-a1-30.02.26/`);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("slug_not_recognized");
  });
});

describe("parseLessonSourceUrl — pattern D (Life Pre-Int unit)", () => {
  it("parses `life-pre-u10cd-stuff-websites-en`", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/life-pre-u10cd-stuff-websites-en/`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pattern).toBe("life-pre-unit");
    expect(r.metadata).toMatchObject({
      exam_type: "cefr",
      kind: "unit",
      cefr_level: "B1",
      unit_number: 10,
      language_code: "en",
    });
    expect(r.suggestions).toMatchObject({
      title: "Life Pre-Int · Unit 10CD · Stuff Websites",
      slug: "life-pre-u10cd-stuff-websites-en",
      program: "Life Pre-Int",
      topic: "Stuff Websites",
      level: "B1",
    });
  });

  it("parses `life-pre-u3-daily-routine-en` (no suffix)", () => {
    const r = parseLessonSourceUrl(`https://${HOST}/life-pre-u3-daily-routine-en/`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.metadata.unit_number).toBe(3);
    expect(r.suggestions.title).toBe("Life Pre-Int · Unit 3 · Daily Routine");
  });
});

describe("parseLessonSourceUrl — slug ↔ lessons_slug_charset", () => {
  const LESSONS_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  it.each([
    "https://levienlanhuongk84.github.io/B2-Unit-1-fashion-matters-en/",
    "https://levienlanhuongk84.github.io/vstep-writing-task1-practice/",
    "https://levienlanhuongk84.github.io/vstep-ck1-51-task1-result-a1-30.09.26/",
  ])("suggested slug matches DB constraint for %s", (url) => {
    const r = parseLessonSourceUrl(url);
    expect(r.ok).toBe(true);
    if (r.ok) expect(LESSONS_SLUG_RE.test(r.suggestions.slug)).toBe(true);
  });
});
