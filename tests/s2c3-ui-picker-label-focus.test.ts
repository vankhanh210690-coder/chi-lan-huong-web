// @vitest-environment node
/**
 * Regression — QA 2026-10-03 L1:
 *
 * Trước: FormField `htmlFor` trỏ vào `<div>` không focusable (bọc Picker)
 * → click label không focus trigger button.
 *
 * Sau: FormField `htmlFor` trỏ TRỰC TIẾP vào id của trigger button
 * (`<Button id={triggerId}>`), bỏ wrapper div có id.
 *
 * Test này chạy renderToString + regex trên HTML đầu ra để xác nhận:
 *  - Label gắn với trigger button (htmlFor id tồn tại trên 1 button, không
 *    phải trên 1 div).
 *  - Trigger có accessible name rõ ràng ("Chọn lớp…"/"Chọn học viên…").
 *  - Trigger không bị bọc nested button (nested button là lỗi HTML spec).
 *  - Hai Picker cùng render trên 1 form không trùng id trigger / aria-id /
 *    radio name — nhờ useId() + prop triggerId của parent.
 *  - Keyboard tabable: trigger là <button type="button"> (focusable mặc
 *    định, không cần tabIndex -1/0 custom).
 */
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";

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
import type { LessonActionState } from "@/lib/lessons/types";

const LESSON_A = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const LESSON_B = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaaa";

const noopAction = async (): Promise<LessonActionState> => ({ ok: false, kind: "error" });

function render(el: React.ReactElement): string {
  return renderToString(el);
}

/* -------------------- helpers -------------------- */

/**
 * Trích id từ attribute `for="..."` của 1 label. Trả null nếu không tìm thấy.
 */
function extractLabelFor(html: string, labelText: string): string | null {
  // Match: <label ... for="xxx" ...>...labelText...</label>
  // Dùng regex đơn giản — HTML renderToString ổn định.
  const re = new RegExp(
    `<label[^>]*\\bfor="([^"]+)"[^>]*>[^<]*${labelText.replace(/[.*+?^${}()|[\\]/g, "\\\\$&")}`,
  );
  const m = html.match(re);
  return m ? m[1] : null;
}

/**
 * Kiểm element có id=target là 1 button hay không. Trả về button tag string
 * hoặc null.
 */
function findButtonWithId(html: string, id: string): string | null {
  const re = new RegExp(`<button[^>]*\\bid="${id}"[^>]*>[\\s\\S]*?<\\/button>`);
  const m = html.match(re);
  return m ? m[0] : null;
}

/**
 * Kiểm element có id=target là 1 div hay không (bad case cần tránh).
 */
function hasDivWithId(html: string, id: string): boolean {
  return new RegExp(`<div[^>]*\\bid="${id}"[^>]*>`).test(html);
}

/* -------------------- Class form -------------------- */

describe("GrantClassPermissionForm — label trỏ TRỰC TIẾP vào trigger button", () => {
  const html = render(
    createElement(GrantClassPermissionForm, {
      lessonId: LESSON_A,
      action: noopAction,
    }),
  );

  it("Label 'Lớp cần cấp' có htmlFor id tồn tại trong HTML", () => {
    const forId = extractLabelFor(html, "Lớp cần cấp");
    expect(forId).not.toBeNull();
    expect(forId!.length).toBeGreaterThan(0);
  });

  it("htmlFor id trỏ vào MỘT <button>, KHÔNG phải <div>", () => {
    const forId = extractLabelFor(html, "Lớp cần cấp");
    expect(forId).not.toBeNull();
    const btn = findButtonWithId(html, forId!);
    expect(btn).not.toBeNull();
    expect(hasDivWithId(html, forId!)).toBe(false);
  });

  it("Button trigger có accessible name 'Chọn lớp…'", () => {
    const forId = extractLabelFor(html, "Lớp cần cấp")!;
    const btn = findButtonWithId(html, forId)!;
    expect(btn).toContain("Chọn lớp…");
    // Verify type=button (chống submit mặc định form)
    expect(btn).toMatch(/\btype="button"/);
    // Verify aria-haspopup="dialog" (báo screen reader trigger mở dialog)
    expect(btn).toMatch(/\baria-haspopup="dialog"/);
  });

  it("KHÔNG có nested button (button trong button) — vi phạm HTML spec", () => {
    const forId = extractLabelFor(html, "Lớp cần cấp")!;
    const btn = findButtonWithId(html, forId)!;
    // Trong markup của button này không được chứa thẻ <button> con.
    expect(btn.match(/<button/g)?.length).toBe(1);
  });
});

/* -------------------- Student form -------------------- */

describe("GrantStudentPermissionForm — label trỏ TRỰC TIẾP vào trigger button", () => {
  const html = render(
    createElement(GrantStudentPermissionForm, {
      lessonId: LESSON_A,
      action: noopAction,
    }),
  );

  it("Label 'Học viên cần cấp' có htmlFor id tồn tại", () => {
    const forId = extractLabelFor(html, "Học viên cần cấp");
    expect(forId).not.toBeNull();
    expect(forId!.length).toBeGreaterThan(0);
  });

  it("htmlFor id trỏ vào MỘT <button>, KHÔNG phải <div>", () => {
    const forId = extractLabelFor(html, "Học viên cần cấp");
    expect(forId).not.toBeNull();
    const btn = findButtonWithId(html, forId!);
    expect(btn).not.toBeNull();
    expect(hasDivWithId(html, forId!)).toBe(false);
  });

  it("Button trigger có accessible name 'Chọn học viên…' + type=button + aria-haspopup=dialog", () => {
    const forId = extractLabelFor(html, "Học viên cần cấp")!;
    const btn = findButtonWithId(html, forId)!;
    expect(btn).toContain("Chọn học viên…");
    expect(btn).toMatch(/\btype="button"/);
    expect(btn).toMatch(/\baria-haspopup="dialog"/);
  });
});

/* -------------------- Multi-picker id uniqueness -------------------- */

describe("Nhiều Picker cùng render — id không trùng (useId per instance)", () => {
  it("2 Class form (2 lessonId khác nhau) có 2 trigger id khác nhau", () => {
    const html = render(
      createElement(
        "div",
        null,
        createElement(GrantClassPermissionForm, {
          lessonId: LESSON_A,
          action: noopAction,
        }),
        createElement(GrantClassPermissionForm, {
          lessonId: LESSON_B,
          action: noopAction,
        }),
      ),
    );
    // Thu toàn bộ `for="..."` của label có text "Lớp cần cấp"
    const re = /<label[^>]*\bfor="([^"]+)"[^>]*>[^<]*Lớp cần cấp/g;
    const ids = Array.from(html.matchAll(re)).map((m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
    // Và mỗi id trỏ vào 1 button có text "Chọn lớp…"
    for (const id of ids) {
      const btn = findButtonWithId(html, id);
      expect(btn).not.toBeNull();
      expect(btn).toContain("Chọn lớp…");
    }
  });

  it("Class form + Student form cùng trang có 2 trigger id khác nhau", () => {
    const html = render(
      createElement(
        "div",
        null,
        createElement(GrantClassPermissionForm, {
          lessonId: LESSON_A,
          action: noopAction,
        }),
        createElement(GrantStudentPermissionForm, {
          lessonId: LESSON_A,
          action: noopAction,
        }),
      ),
    );
    const classFor = extractLabelFor(html, "Lớp cần cấp");
    const studentFor = extractLabelFor(html, "Học viên cần cấp");
    expect(classFor).not.toBeNull();
    expect(studentFor).not.toBeNull();
    expect(classFor).not.toBe(studentFor);
    // Mỗi button chỉ xuất hiện 1 lần cho id của nó (không collision)
    const classBtnMatches = html.match(new RegExp(`\\bid="${classFor}"`, "g")) ?? [];
    const studentBtnMatches = html.match(new RegExp(`\\bid="${studentFor}"`, "g")) ?? [];
    expect(classBtnMatches).toHaveLength(1);
    expect(studentBtnMatches).toHaveLength(1);
  });
});

/* -------------------- Focus ring preserved -------------------- */

describe("Focus ring / keyboard a11y vẫn hoạt động", () => {
  it("Trigger button có class focus-visible outline (giữ Button base style)", () => {
    const html = render(
      createElement(GrantClassPermissionForm, {
        lessonId: LESSON_A,
        action: noopAction,
      }),
    );
    const forId = extractLabelFor(html, "Lớp cần cấp")!;
    const btn = findButtonWithId(html, forId)!;
    expect(btn).toMatch(/focus-visible:outline-2/);
  });

  it("Trigger button KHÔNG dùng tabIndex=-1 (phải focusable mặc định)", () => {
    const html = render(
      createElement(GrantClassPermissionForm, {
        lessonId: LESSON_A,
        action: noopAction,
      }),
    );
    const forId = extractLabelFor(html, "Lớp cần cấp")!;
    const btn = findButtonWithId(html, forId)!;
    expect(btn).not.toMatch(/\btabindex="-1"/i);
  });
});

/* -------------------- Negative: KHÔNG có <div id=...> cạnh picker -------------------- */

describe("Không còn `<div id={fieldId}>` bọc picker (anti-regression)", () => {
  it('HTML không chứa pattern `<div id="..."><button ... Chọn lớp…`', () => {
    const html = render(
      createElement(GrantClassPermissionForm, {
        lessonId: LESSON_A,
        action: noopAction,
      }),
    );
    // Direct-child button trong div id — pattern cũ trước fix
    expect(html).not.toMatch(
      /<div[^>]*\bid="[^"]+"[^>]*>\s*<div[^>]*>\s*<div[^>]*>\s*<button[^>]*Chọn lớp…/,
    );
  });
});
