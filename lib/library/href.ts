/**
 * Helper build href cho CategoryCard trong Library UI (Codex S2C3.10 vòng 3).
 *
 * CategoryCard là shared component dùng ở 3 route (admin/teacher/student).
 * Khi user bấm chọn category:
 *   - Preserve search/skill/status filter đang có (requirement Codex vòng 3)
 *   - Reset page về 1 (filter mới → trang 1)
 *   - Thay/đặt category mới
 *
 * Hàm này KHÔNG đụng React hook (pure) để chạy được ở Server Component.
 */

export interface LibraryHrefParams {
  status?: string | null;
  skill?: string | null;
  search?: string | null;
  page_size?: string | null;
}

/**
 * Build URL cho một CategoryCard. Loại bỏ `page` (reset về 1).
 * Preserve các filter khác nếu caller truyền vào.
 */
export function buildCategoryHref(
  basePath: string,
  categoryCode: string,
  params: LibraryHrefParams,
): string {
  const search = new URLSearchParams();
  search.set("category", categoryCode);
  if (params.status && params.status !== "all") search.set("status", params.status);
  if (params.skill && params.skill !== "all") search.set("skill", params.skill);
  if (params.search) search.set("search", params.search);
  if (params.page_size) search.set("page_size", params.page_size);
  return `${basePath}?${search.toString()}`;
}
