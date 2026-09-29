/**
 * Unit test cho phần normalize + escape của `lib/lessons/queries.ts`.
 *
 * KHÔNG gọi Supabase — chỉ test hàm pure. Bao phủ:
 *  - `normalizeLessonFilter`: giá trị lạ → default an toàn.
 *  - `escapeIlike`: chặn wildcard người dùng.
 *  - `wrapForOrValue`: escape đúng cho `.or()` PostgREST.
 *  - `buildLessonSearchFilter`: kết hợp 2 tầng.
 */

import { describe, expect, it } from "vitest";

import {
  buildLessonSearchFilter,
  escapeIlike,
  normalizeLessonFilter,
  wrapForOrValue,
} from "@/lib/lessons/queries";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, MAX_SEARCH_LEN } from "@/lib/lessons/types";

describe("normalizeLessonFilter", () => {
  it("default khi tất cả null", () => {
    expect(
      normalizeLessonFilter({
        status: null,
        skill: null,
        search: null,
        page: null,
        page_size: null,
      }),
    ).toEqual({
      status: "all",
      skill: "all",
      search: "",
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });

  it("status lạ → 'all'", () => {
    expect(normalizeLessonFilter({ status: "wtf" }).status).toBe("all");
  });

  it("status hợp lệ giữ nguyên", () => {
    expect(normalizeLessonFilter({ status: "active" }).status).toBe("active");
    expect(normalizeLessonFilter({ status: "archived" }).status).toBe("archived");
  });

  it("skill lạ → 'all'", () => {
    expect(normalizeLessonFilter({ skill: "speaking" }).skill).toBe("all");
  });

  it("skill hợp lệ giữ nguyên", () => {
    for (const s of ["writing", "vocabulary", "grammar", "listening", "reading"] as const) {
      expect(normalizeLessonFilter({ skill: s }).skill).toBe(s);
    }
  });

  it("search btrim + cắt dài", () => {
    const long = "  " + "a".repeat(MAX_SEARCH_LEN + 50) + "  ";
    const r = normalizeLessonFilter({ search: long });
    expect(r.search.length).toBe(MAX_SEARCH_LEN);
    expect(r.search.startsWith(" ")).toBe(false);
  });

  it("page < 1 → 1", () => {
    expect(normalizeLessonFilter({ page: "0" }).page).toBe(1);
    expect(normalizeLessonFilter({ page: "-5" }).page).toBe(1);
    expect(normalizeLessonFilter({ page: "abc" }).page).toBe(1);
  });

  it("page_size vượt MAX → default", () => {
    expect(normalizeLessonFilter({ page_size: String(MAX_PAGE_SIZE + 100) }).pageSize).toBe(
      DEFAULT_PAGE_SIZE,
    );
  });

  it("page_size <= 0 → default", () => {
    expect(normalizeLessonFilter({ page_size: "0" }).pageSize).toBe(DEFAULT_PAGE_SIZE);
  });
});

describe("escapeIlike", () => {
  it("escape % và _", () => {
    expect(escapeIlike("50%")).toBe("50\\%");
    expect(escapeIlike("a_b")).toBe("a\\_b");
  });
  it("escape backslash trước ilike char", () => {
    expect(escapeIlike("a\\b")).toBe("a\\\\b");
  });
  it("chuỗi rỗng OK", () => {
    expect(escapeIlike("")).toBe("");
  });
  it("Việt hoá giữ nguyên", () => {
    expect(escapeIlike("bài giảng")).toBe("bài giảng");
  });
});

describe("wrapForOrValue", () => {
  it('wrap trong dấu ""', () => {
    expect(wrapForOrValue("foo")).toBe('"foo"');
  });
  it('escape " bên trong', () => {
    expect(wrapForOrValue('a"b')).toBe('"a\\"b"');
  });
  it("escape \\ bên trong", () => {
    expect(wrapForOrValue("a\\b")).toBe('"a\\\\b"');
  });
});

describe("buildLessonSearchFilter", () => {
  it("build đúng dạng title.ilike.<v>,slug.ilike.<v>", () => {
    const f = buildLessonSearchFilter("writing");
    expect(f).toBe('title.ilike."%writing%",slug.ilike."%writing%"');
  });

  it("search chứa % → escape đúng, KHÔNG cho ilike wildcard mở rộng", () => {
    const f = buildLessonSearchFilter("50%");
    // sau escapeIlike: 50\%; sau wrap: "%50\\%%"
    expect(f).toContain('title.ilike."%50\\\\%%"');
  });

  it("search chứa , → wrap trong quotes, KHÔNG phá cú pháp .or()", () => {
    const f = buildLessonSearchFilter("a,b");
    // Search value có comma phải nằm trong quotes để PostgREST không tách.
    expect(f).toContain('"%a,b%"');
  });
});
