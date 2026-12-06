import type { ReactNode } from "react";

interface LibraryShellProps {
  hero: ReactNode;
  categories: ReactNode;
  stats: ReactNode;
  content?: ReactNode;
}

/**
 * Layout wrapper Thư viện Học liệu (Codex S2C3.10) — skin V3 (06/12/2026).
 *
 * Không còn khối tím 2 cột có sidebar riêng (shell V3 đã có sidebar + logo).
 * Bố cục một cột theo luồng trang admin, mobile lẫn desktop:
 *  1. `hero` — header trang trên nền tím (breadcrumb · h1 · nút thao tác).
 *  2. `stats` — panel kem thống kê (StatsBar).
 *  3. `categories` — panel kem `<nav>` chứa các nhóm danh mục (bỏ qua khi
 *     truyền `null`, vd. chưa có danh mục nào).
 *  4. `content` — panel kem chứa công cụ quản lý + danh sách bài.
 */
export function LibraryShell({ hero, categories, stats, content }: LibraryShellProps) {
  return (
    <>
      {hero}
      <div className="flex flex-col gap-4 lg:gap-6">
        {stats}
        {categories ? (
          <nav
            aria-label="Danh mục học liệu"
            className="a-panel a-panel--pad flex flex-col gap-5 max-sm:p-3!"
          >
            {categories}
          </nav>
        ) : null}
        {content && <div className="a-panel a-panel--pad max-sm:p-3!">{content}</div>}
      </div>
    </>
  );
}
