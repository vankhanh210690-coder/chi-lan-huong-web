/**
 * Shared active-nav logic (Codex S2C3.10 Bước 6 — fix QA L4 Sếp flag).
 *
 * BUG CŨ: Sidebar/BottomNav dùng `pathname === href || pathname.startsWith(href+"/")`.
 * Khi ở `/admin/lessons`, cả "Tổng quan" (href=`/admin`) VÀ "Bài giảng"
 * (href=`/admin/lessons`) đều match → **cả 2 cùng active** → sai UX.
 *
 * FIX: longest-prefix winner — trong tất cả items, chỉ item có href DÀI
 * NHẤT match pathname mới active. Nếu không có match prefix, dùng exact.
 */
import type { NavItem } from "@/components/shell/nav-config";

export function pickActiveHref(items: NavItem[], pathname: string): string | null {
  let best: string | null = null;
  for (const item of items) {
    const hrefMatches = pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (!hrefMatches) continue;
    if (best === null || item.href.length > best.length) {
      best = item.href;
    }
  }
  return best;
}

export function isActiveItem(items: NavItem[], pathname: string, href: string): boolean {
  return pickActiveHref(items, pathname) === href;
}
