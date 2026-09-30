/**
 * Unit test cho `lib/lessons/errors.ts`.
 *
 * Kiểm mọi SQLSTATE + message pattern được liệt kê trong `errors.ts` — mỗi
 * case dùng đúng message tiếng Việt RAISE trong migration 006/007 làm input,
 * assert kind + friendly message trả về.
 *
 * Bằng chứng SQLSTATE:
 *  - grep `RAISE EXCEPTION|USING ERRCODE` trong
 *    supabase/migrations/20260924120000_lesson_management_rpcs.sql
 *  - grep tương tự trong 20260923110000_create_lessons_and_permissions.sql
 */

import { describe, expect, it } from "vitest";

import { mapPostgresError, mapUnknownError } from "@/lib/lessons/errors";

/* -------------------------------------------------------- MESSAGE_RULES */

describe("mapPostgresError — message rules (theo migration 006/007)", () => {
  it("Chưa đăng nhập → denied", () => {
    const r = mapPostgresError({ code: "42501", message: "Chưa đăng nhập." });
    expect(r.kind).toBe("denied");
    expect(r.message).toMatch(/Phiên đăng nhập/i);
  });

  it("Tài khoản không active → denied", () => {
    const r = mapPostgresError({ code: "42501", message: "Tài khoản không active." });
    expect(r.kind).toBe("denied");
    expect(r.message).toMatch(/không còn hoạt động/i);
  });

  it("Chỉ admin hoặc giáo viên → denied (khớp cả sửa lẫn thao tác)", () => {
    for (const msg of [
      "Chỉ admin hoặc giáo viên đang hoạt động được thực hiện thao tác này.",
      "Chỉ admin hoặc giáo viên đang hoạt động được sửa bài giảng.",
    ]) {
      const r = mapPostgresError({ code: "42501", message: msg });
      expect(r.kind).toBe("denied");
    }
  });

  it("Chỉ người tạo bài giảng hoặc admin → denied", () => {
    for (const msg of [
      "Chỉ người tạo bài giảng hoặc admin mới được sửa.",
      "Chỉ người tạo bài giảng hoặc admin mới được cấp quyền.",
      "Chỉ người tạo bài giảng hoặc admin mới được thu hồi.",
    ]) {
      expect(mapPostgresError({ code: "42501", message: msg }).kind).toBe("denied");
    }
  });

  it("Giáo viên không phụ trách lớp → denied", () => {
    const r = mapPostgresError({
      code: "42501",
      message: "Giáo viên không phụ trách lớp này.",
    });
    expect(r.kind).toBe("denied");
  });

  it("Giáo viên không cùng lớp với học viên → denied", () => {
    const r = mapPostgresError({
      code: "42501",
      message: "Giáo viên không cùng lớp với học viên này.",
    });
    expect(r.kind).toBe("denied");
  });

  it("Không có quyền thu hồi permission ngoài phạm vi → denied", () => {
    const r = mapPostgresError({
      code: "42501",
      message: "Không có quyền thu hồi permission ngoài phạm vi.",
    });
    expect(r.kind).toBe("denied");
  });

  it("Không có quyền xem bài giảng → denied", () => {
    const r = mapPostgresError({
      code: "42501",
      message: "Không có quyền xem bài giảng này.",
    });
    expect(r.kind).toBe("denied");
  });

  it("Xung đột phiên bản → conflict + fieldError expected_updated_at", () => {
    const r = mapPostgresError({
      code: "55P03",
      message: "Xung đột phiên bản — bài giảng đã được sửa ở phiên khác.",
    });
    expect(r.kind).toBe("conflict");
    expect(r.fieldErrors?.expected_updated_at).toBeDefined();
  });

  it("Không tìm thấy bài giảng → not_found", () => {
    const r = mapPostgresError({
      code: "P0002",
      message: "Không tìm thấy bài giảng.",
    });
    expect(r.kind).toBe("not_found");
  });

  it("Không archive được bài giảng → not_found", () => {
    const r = mapPostgresError({
      code: "P0002",
      message: "Không archive được bài giảng.",
    });
    expect(r.kind).toBe("not_found");
  });

  it("Tiêu đề không được để trống → validation_error + fieldError title", () => {
    const r = mapPostgresError({
      code: "23514",
      message: "Tiêu đề bài giảng không được để trống.",
    });
    expect(r.kind).toBe("validation_error");
    expect(r.fieldErrors?.title).toBeDefined();
  });

  it("Slug đã tồn tại → validation_error + fieldError slug", () => {
    const r = mapPostgresError({
      code: "23505",
      message: "Slug đã tồn tại (không phân biệt hoa/thường).",
    });
    expect(r.kind).toBe("validation_error");
    expect(r.fieldErrors?.slug).toBeDefined();
  });

  it("Thiếu skill / Skill không được để trống → validation_error + fieldError skill", () => {
    for (const msg of ["Thiếu skill.", "Skill không được để trống."]) {
      const r = mapPostgresError({
        code: msg === "Thiếu skill." ? "22023" : "23514",
        message: msg,
      });
      expect(r.kind).toBe("validation_error");
      expect(r.fieldErrors?.skill).toBeDefined();
    }
  });

  it("is_public_warning không được để trống → validation_error", () => {
    const r = mapPostgresError({
      code: "23514",
      message: "is_public_warning không được để trống.",
    });
    expect(r.kind).toBe("validation_error");
    expect(r.fieldErrors?.is_public_warning).toBeDefined();
  });

  it("source_url — 8 nhánh validation đều validation_error + fieldError source_url", () => {
    const cases = [
      "source_url không được để trống.",
      "source_url phải có 12-2048 ký tự.",
      "source_url chứa ký tự control không hợp lệ.",
      "source_url chứa khoảng trắng.",
      "source_url chứa ký tự backslash không hợp lệ.",
      "source_url thiếu hostname (authority rỗng).",
      "source_url không được chứa userinfo (user:pass@host).",
      "source_url phải là URL HTTPS hợp lệ.",
    ];
    for (const msg of cases) {
      const r = mapPostgresError({ code: "23514", message: msg });
      expect(r.kind, `case: ${msg}`).toBe("validation_error");
      expect(r.fieldErrors?.source_url, `case: ${msg}`).toBeDefined();
    }
  });

  it("Thiếu lesson_id hoặc expected_updated_at → validation_error", () => {
    const r = mapPostgresError({
      code: "22023",
      message: "Thiếu lesson_id hoặc expected_updated_at.",
    });
    expect(r.kind).toBe("validation_error");
  });

  it("Patch phải là JSON object → validation_error + fieldError patch", () => {
    const r = mapPostgresError({
      code: "22023",
      message: "Patch phải là JSON object.",
    });
    expect(r.kind).toBe("validation_error");
    expect(r.fieldErrors?.patch).toBeDefined();
  });

  it("Không được cập nhật trường → validation_error", () => {
    const r = mapPostgresError({
      code: "23514",
      message: "Không được cập nhật trường: created_by",
    });
    expect(r.kind).toBe("validation_error");
    expect(r.fieldErrors?.patch).toBeDefined();
  });

  it("Patch rỗng → validation_error", () => {
    const r = mapPostgresError({
      code: "23514",
      message: "Patch rỗng — không có trường nào để cập nhật.",
    });
    expect(r.kind).toBe("validation_error");
  });

  it("Bài giảng đã lưu trữ → validation_error", () => {
    const r = mapPostgresError({
      code: "23514",
      message: "Bài giảng đã lưu trữ — không sửa được.",
    });
    expect(r.kind).toBe("validation_error");
  });

  it("Thiếu <id> → validation_error", () => {
    for (const msg of [
      "Thiếu lesson_id.",
      "Thiếu class_id.",
      "Thiếu student_id.",
      "Thiếu lesson_id hoặc class_id.",
      "Thiếu lesson_id hoặc student_id.",
    ]) {
      const r = mapPostgresError({ code: "22023", message: msg });
      expect(r.kind, `case: ${msg}`).toBe("validation_error");
    }
  });

  it("Trigger LCP/LUP lifecycle → validation_error", () => {
    for (const msg of [
      "Không cấp quyền cho bài giảng không active.",
      "Không cấp quyền cho lớp không active.",
      "Lớp không active.",
      "Không cấp quyền cho tài khoản không active.",
      "Quyền cá nhân chỉ cấp cho student.",
    ]) {
      const r = mapPostgresError({ code: "23514", message: msg });
      expect(r.kind, `case: ${msg}`).toBe("validation_error");
    }
  });
});

/* -------------------------------------------------------- SQLSTATE fallback */

describe("mapPostgresError — SQLSTATE fallback khi message không match", () => {
  it("42501 → denied", () => {
    const r = mapPostgresError({ code: "42501", message: "some unknown message" });
    expect(r.kind).toBe("denied");
  });

  it("22023 → validation_error", () => {
    const r = mapPostgresError({ code: "22023", message: "unknown" });
    expect(r.kind).toBe("validation_error");
  });

  it("23514 → validation_error", () => {
    const r = mapPostgresError({ code: "23514", message: "unknown" });
    expect(r.kind).toBe("validation_error");
  });

  it("23505 → validation_error", () => {
    const r = mapPostgresError({ code: "23505", message: "unknown" });
    expect(r.kind).toBe("validation_error");
  });

  it("23503 → not_found", () => {
    const r = mapPostgresError({ code: "23503", message: "unknown" });
    expect(r.kind).toBe("not_found");
  });

  it("23502 → validation_error", () => {
    const r = mapPostgresError({ code: "23502", message: "unknown" });
    expect(r.kind).toBe("validation_error");
  });

  it("P0002 → not_found", () => {
    const r = mapPostgresError({ code: "P0002", message: "unknown" });
    expect(r.kind).toBe("not_found");
  });

  it("55P03 → conflict", () => {
    const r = mapPostgresError({ code: "55P03", message: "unknown" });
    expect(r.kind).toBe("conflict");
  });
});

/* -------------------------------------------------------- GENERIC / unknown */

describe("mapPostgresError — GENERIC fallback", () => {
  it("code không nhận diện + message không match → error GENERIC", () => {
    const r = mapPostgresError({ code: "XX999", message: "weird" });
    expect(r.kind).toBe("error");
    expect(r.message).toMatch(/Có lỗi xảy ra/i);
  });

  it("code null + message null → error GENERIC", () => {
    const r = mapPostgresError({ code: null, message: null });
    expect(r.kind).toBe("error");
  });

  it("non-object input → error GENERIC", () => {
    for (const bad of [null, undefined, "string", 123, true]) {
      const r = mapPostgresError(bad);
      expect(r.kind).toBe("error");
    }
  });

  it("KHÔNG lộ nội dung SQL hay stack trong message", () => {
    const r = mapPostgresError({
      code: "42501",
      message: "SELECT * FROM lessons WHERE ... at pg_catalog.execute()",
      details: "stack trace with private data",
    });
    expect(r.message).not.toMatch(/SELECT|pg_catalog|stack/i);
  });
});

/* -------------------------------------------------------- mapUnknownError */

describe("mapUnknownError", () => {
  it("Supabase-like object đi vào mapPostgresError", () => {
    const r = mapUnknownError({
      code: "P0002",
      message: "Không tìm thấy bài giảng.",
    });
    expect(r.kind).toBe("not_found");
  });

  it("Error thường → error GENERIC", () => {
    const r = mapUnknownError(new Error("boom"));
    expect(r.kind).toBe("error");
  });

  it("null/undefined/số/chuỗi → error GENERIC", () => {
    for (const bad of [null, undefined, 0, "", "throw"]) {
      const r = mapUnknownError(bad);
      expect(r.kind).toBe("error");
    }
  });
});
