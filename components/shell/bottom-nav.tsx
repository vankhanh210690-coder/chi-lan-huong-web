"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActiveItem } from "@/lib/shell/active-nav";
import { AdminIcon, NAV_ICON } from "./admin-icons";
import type { NavItem } from "./nav-config";

interface BottomNavProps {
  items: NavItem[];
}

/**
 * Thanh điều hướng đáy (mobile < lg) cho học viên / giáo viên — skin V3:
 * dải tím đậm viền vàng mảnh, icon nét; mục đang mở có ô icon vàng mật ong
 * giống thẻ active trong sidebar. Styles: `.admin-v2__bnav*` (admin.css).
 */
export function BottomNav({ items }: BottomNavProps) {
  const pathname = usePathname() ?? "";
  const mobileItems = items.filter((i) => i.mobile);

  return (
    <nav aria-label="Điều hướng chính" className="admin-v2__bnav lg:hidden">
      <ul className="grid grid-flow-col auto-cols-fr">
        {mobileItems.map((item) => {
          const isActive = isActiveItem(mobileItems, pathname, item.href);
          return (
            <li key={item.href} className="min-w-0">
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className="admin-v2__bnav-item"
              >
                <span className="admin-v2__bnav-icon" aria-hidden="true">
                  <AdminIcon name={NAV_ICON[item.href] ?? "home"} size={19} strokeWidth={1.8} />
                </span>
                <span className="max-w-full truncate px-1">{item.short}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
