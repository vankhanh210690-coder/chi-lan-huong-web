// @vitest-environment node
/**
 * Student redesign S2C3.11 — behavior test cho components mới.
 *
 * Scope test (bảo vệ hành vi, không chỉ scan chuỗi source):
 *  - skillAccent trả cặp bg/text đúng cho từng kỹ năng; không rò giá trị
 *    rỗng; mỗi tổ hợp distinct.
 *  - CategoryChip render Link với href + aria-current khi active + badge
 *    index aria-hidden; motion-safe class present.
 *  - CategoryChipStrip render section + aria-labelledby + horizontal
 *    overflow container.
 *  - LibraryHeroCompact render h1 "Thư viện bài giảng" + badge total khi > 0.
 *  - StudentLessonCardV2 render title + program + skill badge + CTA +
 *    public_warning note (khi has).
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";

import { skillAccent } from "@/components/lessons/format";
import { StudentLessonCardV2 } from "@/components/lessons/student-lesson-card-v2";
import { CategoryChip } from "@/components/library/category-chip";
import { CategoryChipStrip } from "@/components/library/category-chip-strip";
import { LibraryHeroCompact } from "@/components/library/library-hero-compact";
import type { LessonForStudent, LessonSkill } from "@/lib/lessons/types";

const render = (el: React.ReactElement) => renderToString(el);

describe("skillAccent — map 5 kỹ năng sang màu riêng", () => {
  const skills: LessonSkill[] = ["writing", "vocabulary", "grammar", "listening", "reading"];

  it("mỗi kỹ năng trả bg + text non-empty", () => {
    for (const s of skills) {
      const c = skillAccent(s);
      expect(c.bg).toBeTruthy();
      expect(c.text).toBeTruthy();
    }
  });

  it("5 kỹ năng → 5 cặp bg distinct", () => {
    const bgs = new Set(skills.map((s) => skillAccent(s).bg));
    expect(bgs.size).toBe(5);
  });
});

describe("CategoryChip — render + accessibility", () => {
  it("render <a> với href + aria-label kết hợp title + count", () => {
    const html = render(
      createElement(CategoryChip, {
        index: 1,
        title: "CK1",
        count: 9,
        href: "/student/lessons?category=p%3ACK1",
      }),
    );
    expect(html).toMatch(/<a[^>]*href="\/student\/lessons\?category=p%3ACK1"/);
    expect(html).toMatch(/aria-label="CK1, 9 bài"/);
  });

  it("active=true có aria-current='page'", () => {
    const html = render(
      createElement(CategoryChip, {
        index: 1,
        title: "CK1",
        count: 9,
        href: "/x",
        active: true,
      }),
    );
    expect(html).toMatch(/aria-current="page"/);
  });

  it("active=false KHÔNG có aria-current", () => {
    const html = render(
      createElement(CategoryChip, { index: 1, title: "CK1", count: 9, href: "/x" }),
    );
    expect(html).not.toMatch(/aria-current="page"/);
  });

  it("badge index aria-hidden (visual only)", () => {
    const html = render(
      createElement(CategoryChip, { index: 7, title: "VSTEP", count: 2, href: "/x" }),
    );
    expect(html).toMatch(/aria-hidden="true"[^<]*>7</);
  });

  it("có motion-safe transition (respect prefers-reduced-motion)", () => {
    const html = render(
      createElement(CategoryChip, { index: 1, title: "X", count: 0, href: "/x" }),
    );
    expect(html).toMatch(/motion-safe:transition/);
  });

  it("touch target min-h-[44px] (a11y mobile)", () => {
    const html = render(
      createElement(CategoryChip, { index: 1, title: "X", count: 0, href: "/x" }),
    );
    expect(html).toMatch(/min-h-\[44px\]/);
  });
});

describe("CategoryChipStrip — section + horizontal overflow", () => {
  it("render <section aria-labelledby> + h2 có id khớp", () => {
    const html = render(
      // eslint-disable-next-line react/no-children-prop
      createElement(CategoryChipStrip, {
        label: "Lớp học",
        children: createElement("div", null, "chip"),
      }),
    );
    const sectionMatch = html.match(/<section[^>]*aria-labelledby="([^"]+)"/);
    const h2Match = html.match(/<h2[^>]*id="([^"]+)"/);
    expect(sectionMatch).not.toBeNull();
    expect(h2Match).not.toBeNull();
    expect(sectionMatch![1]).toBe(h2Match![1]);
  });

  it("horizontal overflow container (overflow-x-auto + scroll-snap)", () => {
    const html = render(
      // eslint-disable-next-line react/no-children-prop
      createElement(CategoryChipStrip, {
        label: "Ôn thi",
        children: createElement("div", null, "chip"),
      }),
    );
    expect(html).toMatch(/overflow-x-auto/);
    expect(html).toMatch(/scroll-snap-type|scrollSnapType|snap-x/);
  });
});

describe("LibraryHeroCompact — brand banner compact", () => {
  it("render h1 'Thư viện bài giảng'", () => {
    const html = render(createElement(LibraryHeroCompact, {}));
    expect(html).toMatch(/<h1[^>]*>Thư viện bài giảng<\/h1>/);
  });

  it("có aria-labelledby trỏ về h1 id", () => {
    const html = render(createElement(LibraryHeroCompact, {}));
    expect(html).toMatch(/aria-labelledby="library-hero-title"/);
    expect(html).toMatch(/id="library-hero-title"/);
  });

  it("badge totalBadge render khi >= 0 + aria-label", () => {
    const html = render(createElement(LibraryHeroCompact, { totalBadge: 24 }));
    expect(html).toMatch(/aria-label="Tổng 24 bài giảng"/);
    // React chèn <!-- --> giữa {totalBadge} và chuỗi " bài"; dọn comment
    // trước khi check text (tránh phụ thuộc chi tiết render của React).
    const text = html.replace(/<!--[\s\S]*?-->/g, "");
    expect(text).toMatch(/>24 bài</);
  });

  it("subtitle default = 'LEVIENLANHUONG.COM' khi không truyền", () => {
    const html = render(createElement(LibraryHeroCompact, {}));
    expect(html).toContain("LEVIENLANHUONG.COM");
  });
});

/* ============== StudentLessonCardV2 ============== */

const fixtureLesson: LessonForStudent = {
  id: "l-1",
  title: "Writing Task 2 — Trend",
  description: "Luyện essay dạng trend. Dàn ý mẫu + câu chuyển cho band 6.5+.",
  program: "CK1",
  level: "B1",
  skill: "writing",
  topic: "Essay — Trend",
  is_public_warning: false,
  created_at: "2026-09-20T08:00:00Z",
};

describe("StudentLessonCardV2 — visual hierarchy + a11y + no leak", () => {
  it("render card là <a> clickable (toàn thẻ)", () => {
    const html = render(
      createElement(StudentLessonCardV2, {
        lesson: fixtureLesson,
        detailHref: "/student/lessons/l-1",
      }),
    );
    expect(html).toMatch(/<a[^>]*href="\/student\/lessons\/l-1"/);
  });

  it("render title + program eyebrow + skill badge có tên Việt", () => {
    const html = render(
      createElement(StudentLessonCardV2, { lesson: fixtureLesson, detailHref: "/x" }),
    );
    expect(html).toContain("Writing Task 2 — Trend");
    expect(html).toContain("CK1"); // program eyebrow
    expect(html).toContain("Viết"); // skill label VI
  });

  it("render nút 'Mở bài giảng' CTA", () => {
    const html = render(
      createElement(StudentLessonCardV2, { lesson: fixtureLesson, detailHref: "/x" }),
    );
    expect(html).toContain("Mở bài giảng");
  });

  it("KHÔNG expose source_url / slug / created_by (RLS student scope)", () => {
    const html = render(
      createElement(StudentLessonCardV2, { lesson: fixtureLesson, detailHref: "/x" }),
    );
    expect(html).not.toContain("source_url");
    expect(html).not.toContain("slug");
    expect(html).not.toContain("created_by");
  });

  it("public_warning note hiển thị khi is_public_warning=true", () => {
    const html = render(
      createElement(StudentLessonCardV2, {
        lesson: { ...fixtureLesson, is_public_warning: true },
        detailHref: "/x",
      }),
    );
    expect(html).toContain("Bài giảng công khai");
  });

  it("public_warning KHÔNG render khi false", () => {
    const html = render(
      createElement(StudentLessonCardV2, { lesson: fixtureLesson, detailHref: "/x" }),
    );
    expect(html).not.toContain("Bài giảng công khai");
  });

  it("có motion-safe hover transition (respect prefers-reduced-motion)", () => {
    const html = render(
      createElement(StudentLessonCardV2, { lesson: fixtureLesson, detailHref: "/x" }),
    );
    expect(html).toMatch(/motion-safe:transition/);
  });
});
