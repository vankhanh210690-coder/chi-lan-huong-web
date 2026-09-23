/**
 * Kiểm error mapper của S2B2 — ánh xạ SQLSTATE + message Postgres từ 6 RPC
 * sang thông báo tiếng Việt thân thiện; KHÔNG lộ SQL/stack/schema.
 */
import { describe, it, expect } from "vitest";
import { mapPostgresError, mapUnknownError } from "@/lib/classes/errors";

describe("mapPostgresError — nhận diện theo message pattern", () => {
  it("mã lớp trùng → thông báo trùng", () => {
    const msg = mapPostgresError({
      code: "23505",
      message: "Mã lớp đã tồn tại (không phân biệt hoa/thường).",
    });
    expect(msg).toMatch(/Mã lớp đã tồn tại/);
  });

  it("mã lớp check → 1-32 ký tự", () => {
    const msg = mapPostgresError({
      code: "23514",
      message: "Mã lớp phải có 1-32 ký tự sau khi bỏ khoảng trắng đầu cuối.",
    });
    expect(msg).toMatch(/Mã lớp phải từ 1 đến 32/);
  });

  it("tên lớp check → 1-150 ký tự", () => {
    const msg = mapPostgresError({
      code: "23514",
      message: "Tên lớp phải có 1-150 ký tự sau trim.",
    });
    expect(msg).toMatch(/Tên lớp phải từ 1 đến 150/);
  });

  it("Ngày kết thúc phải sau...", () => {
    const msg = mapPostgresError({
      code: "23514",
      message: "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.",
    });
    expect(msg).toMatch(/Ngày kết thúc phải sau hoặc bằng/);
  });

  it("Lớp không active → thân thiện", () => {
    const msg = mapPostgresError({
      code: "23514",
      message: "Lớp không ở trạng thái active.",
    });
    expect(msg).toMatch(/Lớp đã lưu trữ/);
  });

  it("Không tìm thấy lớp → thân thiện", () => {
    const msg = mapPostgresError({
      code: "P0002",
      message: "Không tìm thấy lớp.",
    });
    expect(msg).toMatch(/Không tìm thấy lớp/);
  });

  it("insufficient_privilege → yêu cầu đăng nhập lại", () => {
    const msg = mapPostgresError({
      code: "42501",
      message: "Chỉ admin đang hoạt động được thực hiện thao tác này.",
    });
    expect(msg).toMatch(/không đủ quyền|đăng nhập lại/);
  });

  it("Đã có membership active → không cho thêm trùng", () => {
    const msg = mapPostgresError({
      code: "23505",
      message: "Đã có membership active cho cặp lớp/người dùng này.",
    });
    expect(msg).toMatch(/đã có phân công/);
  });

  it("Không nhận diện được → thông báo chung, không lộ chi tiết", () => {
    const msg = mapPostgresError({
      code: "XX000",
      message: "internal error stack: at execute(pg_stat.c:12345)",
    });
    expect(msg).toBe("Có lỗi xảy ra khi thực hiện thao tác. Vui lòng thử lại sau.");
    expect(msg).not.toMatch(/stack|pg_stat/);
  });

  it("Không phải object → generic", () => {
    expect(mapPostgresError(null)).toMatch(/thử lại sau/);
    expect(mapPostgresError(undefined)).toMatch(/thử lại sau/);
    expect(mapPostgresError("string")).toMatch(/thử lại sau/);
    expect(mapPostgresError(123)).toMatch(/thử lại sau/);
  });
});

describe("mapUnknownError — an toàn với input bất kỳ", () => {
  it("Error thường → generic", () => {
    const msg = mapUnknownError(new Error("boom: at file.ts:1"));
    expect(msg).toBe("Có lỗi xảy ra khi thực hiện thao tác. Vui lòng thử lại sau.");
    expect(msg).not.toMatch(/boom|file\.ts/);
  });

  it("Object có code+message → mapping tương ứng", () => {
    const msg = mapUnknownError({
      code: "42501",
      message: "Chưa đăng nhập.",
    });
    expect(msg).toMatch(/không đủ quyền|đăng nhập lại/);
  });
});
