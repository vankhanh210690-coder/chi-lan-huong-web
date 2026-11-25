/**
 * Regression — Next.js 16 RSC rule: không wrap server action trong arrow
 * closure khi pass tới client component (React error #441).
 *
 * `/app/(dashboard)/student/lessons/[lessonId]/page.tsx` dùng
 * `<OpenLessonButton action={recordLessonViewAction} lessonId={lesson.id} />`
 * — pass trực tiếp server action reference + lessonId riêng. Caller KHÔNG
 * được wrap `() => recordLessonViewAction(lesson.id)`.
 *
 * Nếu test này fail → kiểm tra Next.js runtime log cho digest 144466424.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const PAGE = resolve(
  process.cwd(),
  "app/(dashboard)/student/lessons/[lessonId]/page.tsx",
);
const BUTTON = resolve(process.cwd(), "components/lessons/open-lesson-button.tsx");

describe("Student detail → OpenLessonButton server action prop shape", () => {
  const pageSrc = readFileSync(PAGE, "utf8");
  const btnSrc = readFileSync(BUTTON, "utf8");

  it("page.tsx passes `action={recordLessonViewAction}` directly (no arrow wrap)", () => {
    expect(/action=\{recordLessonViewAction\}/.test(pageSrc)).toBe(true);
    // Negative: KHÔNG được có arrow wrap quanh recordLessonViewAction trong JSX prop
    expect(
      /action=\{\s*\(\s*\)\s*=>\s*recordLessonViewAction\(/.test(pageSrc),
    ).toBe(false);
  });

  it("page.tsx passes `lessonId={lesson.id}` as separate prop", () => {
    expect(/lessonId=\{lesson\.id\}/.test(pageSrc)).toBe(true);
  });

  it("OpenLessonButton declares `lessonId: string` + `action: (lessonId: string) => Promise<...>`", () => {
    expect(/lessonId:\s*string/.test(btnSrc)).toBe(true);
    expect(/action:\s*\(\s*lessonId:\s*string\s*\)\s*=>\s*Promise</.test(btnSrc)).toBe(
      true,
    );
  });

  it("OpenLessonButton invokes `action(lessonId)` in handler", () => {
    expect(/await\s+action\(\s*lessonId\s*\)/.test(btnSrc)).toBe(true);
  });
});
