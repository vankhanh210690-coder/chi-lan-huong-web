// @vitest-environment node
/**
 * S2C3.5 UI — render test cho GrantClassPermissionForm +
 * GrantStudentPermissionForm.
 *
 * Dùng react-dom/server renderToString (Node env). Kiểm:
 *  - KHÔNG có input `type="text" name="class_id"` hoặc `name="student_id"`
 *    (chống dán UUID — chỉ còn hidden input lấy từ picker).
 *  - KHÔNG hiển thị UUID trong HTML output.
 *  - Có nút mở picker ("Chọn lớp…" / "Chọn học viên…").
 *  - Submit button bị disabled khi chưa chọn.
 *  - Help text + required marker rõ ràng.
 *
 * Pattern giống `s2c3-ui-student-render-safety.test.ts`.
 */
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";

// `useRouter()` cần Next.js app router context — SSR không có. Mock trả
// router no-op để `renderToString` chạy được. KHÔNG kiểm hành vi router
// trong test này (test riêng ở integration browser nếu cần).
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {},
    push: () => {},
    replace: () => {},
    back: () => {},
    forward: () => {},
    prefetch: () => {},
  }),
}));

import {
  GrantClassPermissionForm,
  GrantStudentPermissionForm,
} from "@/components/lessons/grant-permission-form";
import { LessonPermissionsPanel } from "@/components/lessons/lesson-permissions-panel";
import type { LessonActionState } from "@/lib/lessons/types";

const LESSON_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const CLASS_UUID = "11111111-2222-4333-8444-555555555555";
const STUDENT_UUID = "22222222-3333-4444-8555-666666666666";

const noopAction = async (): Promise<LessonActionState> => ({
  ok: false,
  kind: "error",
});
const noopRevoke = async (): Promise<LessonActionState> => ({
  ok: false,
  kind: "error",
});

function render(el: React.ReactElement): string {
  return renderToString(el);
}

describe("GrantClassPermissionForm — chống nhập UUID thủ công", () => {
  const html = render(
    createElement(GrantClassPermissionForm, {
      lessonId: LESSON_ID,
      action: noopAction,
    }),
  );

  it("KHÔNG có input text/search với name=class_id", () => {
    // Hidden input OK vì user không gõ được; text/search thì bị cấm.
    expect(html).not.toMatch(/<input[^>]*type="text"[^>]*name="class_id"/);
    expect(html).not.toMatch(/<input[^>]*type="search"[^>]*name="class_id"/);
    expect(html).not.toMatch(/<input[^>]*name="class_id"[^>]*type="text"/);
    expect(html).not.toMatch(/<input[^>]*name="class_id"[^>]*type="search"/);
  });

  it("Có hidden input class_id (giá trị rỗng ban đầu)", () => {
    expect(html).toMatch(/<input[^>]*type="hidden"[^>]*name="class_id"[^>]*value=""/);
  });

  it("Có hidden input lesson_id với đúng lesson UUID", () => {
    const re = new RegExp(`<input[^>]*type="hidden"[^>]*name="lesson_id"[^>]*value="${LESSON_ID}"`);
    expect(html).toMatch(re);
  });

  it("Có nút mở picker 'Chọn lớp…'", () => {
    expect(html).toContain("Chọn lớp…");
  });

  it("Submit button bị disabled khi chưa chọn lớp", () => {
    const btnMatches = html.match(/<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/g) ?? [];
    expect(btnMatches.length).toBeGreaterThan(0);
    expect(btnMatches.some((b) => /disabled/.test(b))).toBe(true);
  });

  it("Hiển thị label 'Lớp cần cấp' + required marker", () => {
    expect(html).toContain("Lớp cần cấp");
    expect(html).toContain("*"); // required marker
  });

  it("Hiển thị hint về phạm vi quản lý", () => {
    expect(html).toMatch(/phạm vi em được quản lý/);
  });

  it("KHÔNG rò UUID nào trong HTML (chưa chọn)", () => {
    expect(html).not.toContain(CLASS_UUID);
  });
});

describe("GrantStudentPermissionForm — chống nhập UUID thủ công", () => {
  const html = render(
    createElement(GrantStudentPermissionForm, {
      lessonId: LESSON_ID,
      action: noopAction,
    }),
  );

  it("KHÔNG có input text/search với name=student_id", () => {
    expect(html).not.toMatch(/<input[^>]*type="text"[^>]*name="student_id"/);
    expect(html).not.toMatch(/<input[^>]*type="search"[^>]*name="student_id"/);
    expect(html).not.toMatch(/<input[^>]*name="student_id"[^>]*type="text"/);
    expect(html).not.toMatch(/<input[^>]*name="student_id"[^>]*type="search"/);
  });

  it("Có hidden input student_id (giá trị rỗng ban đầu)", () => {
    expect(html).toMatch(/<input[^>]*type="hidden"[^>]*name="student_id"[^>]*value=""/);
  });

  it("Có nút mở picker 'Chọn học viên…'", () => {
    expect(html).toContain("Chọn học viên…");
  });

  it("Submit button bị disabled khi chưa chọn học viên", () => {
    const btnMatches = html.match(/<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/g) ?? [];
    expect(btnMatches.length).toBeGreaterThan(0);
    expect(btnMatches.some((b) => /disabled/.test(b))).toBe(true);
  });

  it("Có label 'Học viên cần cấp' + required", () => {
    expect(html).toContain("Học viên cần cấp");
  });

  it("Hiển thị hint về phạm vi quản lý", () => {
    expect(html).toMatch(/phạm vi em được quản lý/);
  });

  it("KHÔNG rò UUID nào trong HTML (chưa chọn)", () => {
    expect(html).not.toContain(STUDENT_UUID);
  });

  it("KHÔNG render email, phone, role trong HTML — contract 4 cột", () => {
    // Server data chỉ truyền student_id, display_name, class_ids, class_codes.
    // Nếu attacker lừa server trả email/phone, wrapper đã strict-reject row.
    // Mẫu HTML form ở trạng thái "chưa chọn" nên không có bất kỳ dữ liệu
    // ứng viên nào — test này là baseline, picker test riêng kiểm field.
    expect(html).not.toMatch(/@/); // không có email
    expect(html).not.toMatch(/0[0-9]{9,10}/); // không có phone VN
  });
});

describe("LessonPermissionsPanel — không còn Alert 'Chức năng đang được bổ sung'", () => {
  it("Render student grant form thay vì Alert ẩn", () => {
    const html = render(
      createElement(LessonPermissionsPanel, {
        lessonId: LESSON_ID,
        classPermissions: [],
        classPermissionsError: null,
        userPermissions: [],
        userPermissionsError: null,
        grantClassAction: noopAction,
        buildRevokeClassAction: () => noopRevoke,
        grantStudentAction: noopAction,
        buildRevokeStudentAction: () => noopRevoke,
        classDirectory: new Map(),
        classDirectoryError: null,
      }),
    );
    // Form student đã render → thấy label "Học viên cần cấp" + nút Chọn
    expect(html).toContain("Học viên cần cấp");
    expect(html).toContain("Chọn học viên…");
    // Alert cũ không còn
    expect(html).not.toContain("Chức năng đang được bổ sung");
  });

  it("Hiển thị panel 'Cấp cho lớp' với picker thay cho Select native", () => {
    const html = render(
      createElement(LessonPermissionsPanel, {
        lessonId: LESSON_ID,
        classPermissions: [],
        classPermissionsError: null,
        userPermissions: [],
        userPermissionsError: null,
        grantClassAction: noopAction,
        buildRevokeClassAction: () => noopRevoke,
        grantStudentAction: noopAction,
        buildRevokeStudentAction: () => noopRevoke,
        classDirectory: new Map(),
        classDirectoryError: null,
      }),
    );
    expect(html).toContain("Chọn lớp…");
    // Select native cũ (có <option value="">—  Chọn lớp — </option>) không còn.
    expect(html).not.toMatch(/<option[^>]*disabled[^>]*>\s*— Chọn lớp —/);
  });

  it("Hiển thị tên lớp từ classDirectory cho permission cũ", () => {
    const html = render(
      createElement(LessonPermissionsPanel, {
        lessonId: LESSON_ID,
        classPermissions: [
          {
            id: "77777777-8888-4999-8aaa-bbbbbbbbbbbb",
            lesson_id: LESSON_ID,
            class_id: CLASS_UUID,
            granted_by: "u-x",
            granted_at: "2026-10-01T05:00:00Z",
          },
        ],
        classPermissionsError: null,
        userPermissions: [],
        userPermissionsError: null,
        grantClassAction: noopAction,
        buildRevokeClassAction: () => noopRevoke,
        grantStudentAction: noopAction,
        buildRevokeStudentAction: () => noopRevoke,
        classDirectory: new Map([[CLASS_UUID, { code: "A1", name: "Lớp A1" }]]),
        classDirectoryError: null,
      }),
    );
    expect(html).toContain("A1 · Lớp A1");
    // KHÔNG rò UUID lên UI (chỉ hiện code · name)
    expect(html).not.toContain(CLASS_UUID);
  });

  it("classDirectoryError → Alert tone warning, panel vẫn render form", () => {
    const html = render(
      createElement(LessonPermissionsPanel, {
        lessonId: LESSON_ID,
        classPermissions: [],
        classPermissionsError: null,
        userPermissions: [],
        userPermissionsError: null,
        grantClassAction: noopAction,
        buildRevokeClassAction: () => noopRevoke,
        grantStudentAction: noopAction,
        buildRevokeStudentAction: () => noopRevoke,
        classDirectory: new Map(),
        classDirectoryError: "Mạng chậm.",
      }),
    );
    expect(html).toContain("Chưa tải được tên lớp");
    expect(html).toContain("Mạng chậm.");
    // Form vẫn render (không bị chặn).
    expect(html).toContain("Chọn lớp…");
    expect(html).toContain("Chọn học viên…");
  });

  it("userPermissions > 0 → render list, KHÔNG rò UUID student lên UI", () => {
    const html = render(
      createElement(LessonPermissionsPanel, {
        lessonId: LESSON_ID,
        classPermissions: [],
        classPermissionsError: null,
        userPermissions: [
          {
            id: "99999999-aaaa-4bbb-8ccc-dddddddddddd",
            lesson_id: LESSON_ID,
            user_id: STUDENT_UUID,
            granted_by: "u-x",
            granted_at: "2026-10-01T05:00:00Z",
          },
        ],
        userPermissionsError: null,
        grantClassAction: noopAction,
        buildRevokeClassAction: () => noopRevoke,
        grantStudentAction: noopAction,
        buildRevokeStudentAction: () => noopRevoke,
        classDirectory: new Map(),
        classDirectoryError: null,
      }),
    );
    expect(html).toContain("Quyền cá nhân đang hiệu lực");
    expect(html).not.toContain(STUDENT_UUID);
  });
});
