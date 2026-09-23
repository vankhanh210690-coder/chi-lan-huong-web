/**
 * Kiểm normalizeFilter — cắt search, kẹp page/page_size, chỉ nhận status
 * hợp lệ. Đây là boundary giữa URL do người dùng gõ và query.
 */
import { describe, it, expect } from "vitest";
import { normalizeFilter } from "@/lib/classes/queries";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/lib/classes/types";

describe("normalizeFilter", () => {
  it("giá trị rỗng → mặc định", () => {
    const f = normalizeFilter({});
    expect(f).toEqual({
      status: "all",
      search: "",
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });

  it("status lạ → 'all'", () => {
    expect(normalizeFilter({ status: "deleted" }).status).toBe("all");
    expect(normalizeFilter({ status: "" }).status).toBe("all");
    expect(normalizeFilter({ status: null }).status).toBe("all");
  });

  it("status hợp lệ giữ nguyên", () => {
    expect(normalizeFilter({ status: "active" }).status).toBe("active");
    expect(normalizeFilter({ status: "archived" }).status).toBe("archived");
  });

  it("search bị cắt tối đa 100 và trim", () => {
    const long = "x".repeat(150);
    const f = normalizeFilter({ search: `  ${long}  ` });
    expect(f.search.length).toBe(100);
    expect(f.search).toBe("x".repeat(100));
  });

  it("page < 1 hoặc NaN → 1", () => {
    expect(normalizeFilter({ page: "0" }).page).toBe(1);
    expect(normalizeFilter({ page: "-1" }).page).toBe(1);
    expect(normalizeFilter({ page: "abc" }).page).toBe(1);
    expect(normalizeFilter({ page: "3" }).page).toBe(3);
  });

  it("page_size ngoài [1, MAX] → mặc định", () => {
    expect(normalizeFilter({ page_size: "0" }).pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(normalizeFilter({ page_size: String(MAX_PAGE_SIZE + 1) }).pageSize).toBe(
      DEFAULT_PAGE_SIZE,
    );
    expect(normalizeFilter({ page_size: "25" }).pageSize).toBe(25);
    expect(normalizeFilter({ page_size: "abc" }).pageSize).toBe(DEFAULT_PAGE_SIZE);
  });
});
