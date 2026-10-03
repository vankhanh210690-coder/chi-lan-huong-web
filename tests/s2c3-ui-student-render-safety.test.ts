// @vitest-environment node
/**
 * Codex vòng 2 mục 3 — runtime component test:
 *
 * Render `StudentLessonCard` bằng `react-dom/server` với DỮ LIỆU MÔ PHỎNG
 * chứa đầy đủ trường quản trị (source_url, slug, created_by, updated_at,
 * archived_at) — verify HTML output KHÔNG chứa các giá trị đó dưới bất kỳ
 * hình thức nào (attribute value, text content, className, aria-*).
 *
 * Đây là bổ sung cho static test `s2c3-ui-student-no-source-url` — chứng
 * minh KHÔNG chỉ dựa grep, mà cả runtime render.
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";

import { StudentLessonCard } from "@/components/lessons/lesson-card";
import type { LessonForStudent } from "@/lib/lessons/types";

// TypeScript strict: LessonForStudent shape ĐÃ giới hạn. Nhưng runtime có
// thể nhận object rộng hơn (network response). Cast để mô phỏng scenario
// worst-case: driver hoặc caller nào đó truyền nhầm shape đầy đủ.
const FULL_ADMIN_ROW = {
  id: "00000000-0000-4000-8000-000000000101",
  title: "IELTS Task 2 — Argument mở đầu",
  description: "Bài luyện Task 2 IELTS Writing.",
  program: "IELTS Academic",
  level: "B2",
  skill: "writing" as const,
  topic: "environment",
  is_public_warning: true,
  created_at: "2026-09-30T05:00:00Z",
  // Trường KHÔNG được xuất hiện trong LessonForStudent nhưng caller có
  // thể lỡ truyền vào (extra props sẽ bị TS strict warn nhưng runtime
  // không stop).
  source_url: "https://secret-lesson.example.com/private-token-xyz-do-not-leak",
  slug: "ielts-task-2-argument-secret-slug",
  created_by: "00000000-0000-4000-8000-000000000999",
  updated_at: "2026-09-30T06:00:00Z",
  archived_at: null,
  source_type: "external_link",
  status: "active",
};

const FORBIDDEN_VALUES: Array<{ field: string; value: string }> = [
  { field: "source_url", value: "https://secret-lesson.example.com/private-token-xyz-do-not-leak" },
  { field: "source_url token", value: "private-token-xyz-do-not-leak" },
  { field: "slug", value: "ielts-task-2-argument-secret-slug" },
  { field: "created_by", value: "00000000-0000-4000-8000-000000000999" },
  { field: "updated_at", value: "2026-09-30T06:00:00Z" },
];

describe("StudentLessonCard — runtime render KHÔNG rò trường quản trị", () => {
  it("render OK với dữ liệu tối thiểu (LessonForStudent hợp lệ)", () => {
    const html = renderToString(
      createElement(StudentLessonCard, {
        lesson: FULL_ADMIN_ROW as unknown as LessonForStudent,
        detailHref: "/student/lessons/00000000-0000-4000-8000-000000000101",
      }),
    );
    // Trường hiển thị được: title, description, skill label, level, program, topic
    expect(html).toContain("IELTS Task 2 — Argument mở đầu");
    expect(html).toContain("environment");
    expect(html).toContain("IELTS Academic");
  });

  for (const { field, value } of FORBIDDEN_VALUES) {
    it(`KHÔNG chứa giá trị ${field} trong HTML output`, () => {
      const html = renderToString(
        createElement(StudentLessonCard, {
          lesson: FULL_ADMIN_ROW as unknown as LessonForStudent,
          detailHref: "/student/lessons/00000000-0000-4000-8000-000000000101",
        }),
      );
      expect(html).not.toContain(value);
    });
  }

  it("KHÔNG có href/src trỏ về source_url ngoài domain student", () => {
    const html = renderToString(
      createElement(StudentLessonCard, {
        lesson: FULL_ADMIN_ROW as unknown as LessonForStudent,
        detailHref: "/student/lessons/00000000-0000-4000-8000-000000000101",
      }),
    );
    // Không có href="https://secret-lesson..." hoặc src="..."
    expect(html).not.toMatch(/href="https:\/\/secret-lesson/);
    expect(html).not.toMatch(/src="https:\/\/secret-lesson/);
    // Link duy nhất là detailHref nội bộ.
    expect(html).toContain('href="/student/lessons/');
  });

  it("KHÔNG có data-* attribute chứa source_url hoặc UUID nhạy cảm", () => {
    const html = renderToString(
      createElement(StudentLessonCard, {
        lesson: FULL_ADMIN_ROW as unknown as LessonForStudent,
        detailHref: "/student/lessons/00000000-0000-4000-8000-000000000101",
      }),
    );
    expect(html).not.toMatch(/data-source-url/i);
    expect(html).not.toMatch(/data-slug/i);
    expect(html).not.toMatch(/data-created-by/i);
    expect(html).not.toMatch(/data-url/i);
    // created_by UUID không nằm trong bất kỳ attribute nào
    expect(html).not.toContain("00000000-0000-4000-8000-000000000999");
  });

  it("aria-* attribute không chứa source_url", () => {
    const html = renderToString(
      createElement(StudentLessonCard, {
        lesson: FULL_ADMIN_ROW as unknown as LessonForStudent,
        detailHref: "/student/lessons/00000000-0000-4000-8000-000000000101",
      }),
    );
    expect(html).not.toMatch(/aria-[a-z]+=["'][^"']*secret-lesson/i);
  });
});

/* -------------------------------------------------------- Bonus: chống rò khi cảnh báo bật */

describe("StudentLessonCard — is_public_warning=true không rò source_url", () => {
  it("khi warning bật, cảnh báo hiện nhưng KHÔNG hiện URL", () => {
    const html = renderToString(
      createElement(StudentLessonCard, {
        lesson: {
          ...FULL_ADMIN_ROW,
          is_public_warning: true,
        } as unknown as LessonForStudent,
        detailHref: "/student/lessons/00000000-0000-4000-8000-000000000101",
      }),
    );
    expect(html).toContain("Bài giảng công khai");
    expect(html).not.toContain("secret-lesson");
  });
});
