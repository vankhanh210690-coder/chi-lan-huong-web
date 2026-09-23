/**
 * Kiểm helper format cho hiển thị S2B2:
 *  - `formatDate` / `formatDateTime` an toàn với null/undefined/chuỗi lạ.
 *  - Không throw. Không phụ thuộc thứ tự tháng/ngày (Intl vi-VN có thể có
 *    dấu ngăn khác nhau giữa Node versions), chỉ kiểm không rỗng.
 *  - Label helper trả tiếng Việt cho status/role.
 */
import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  labelClassStatus,
  labelMembershipRole,
  labelMembershipStatus,
} from "@/lib/classes/format";

describe("formatDate / formatDateTime — an toàn", () => {
  it("null → em-dash", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDateTime(undefined)).toBe("—");
  });
  it("chuỗi lạ → em-dash", () => {
    expect(formatDate("not-a-date")).toBe("—");
    expect(formatDateTime("also-not")).toBe("—");
  });
  it("ISO hợp lệ → chuỗi không rỗng", () => {
    expect(formatDate("2026-09-22").length).toBeGreaterThan(0);
    expect(formatDateTime("2026-09-22T08:39:09Z").length).toBeGreaterThan(0);
  });
});

describe("label helpers — vi-VN", () => {
  it("labelClassStatus", () => {
    expect(labelClassStatus("active")).toBe("Đang hoạt động");
    expect(labelClassStatus("archived")).toBe("Đã lưu trữ");
  });
  it("labelMembershipStatus", () => {
    expect(labelMembershipStatus("active")).toBe("Đang tham gia");
    expect(labelMembershipStatus("inactive")).toBe("Đã kết thúc");
  });
  it("labelMembershipRole", () => {
    expect(labelMembershipRole("teacher")).toBe("Giáo viên");
    expect(labelMembershipRole("student")).toBe("Học viên");
  });
});
