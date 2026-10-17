"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActiveItem } from "@/lib/shell/active-nav";
import { cn } from "@/lib/ui/cn";
import type { NavItem } from "./nav-config";

interface BottomNavProps {
  items: NavItem[];
}

export function BottomNav({ items }: BottomNavProps) {
  const pathname = usePathname();
  const mobileItems = items.filter((i) => i.mobile);

  return (
    <nav
      aria-label="Điều hướng chính"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[color:var(--color-surface)] border-t border-[color:var(--color-border)] pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid grid-flow-col auto-cols-fr">
        {mobileItems.map((item) => {
          const isActive = isActiveItem(mobileItems, pathname, item.href);
          return (
            <li key={item.href} className="min-w-0 px-1 py-1">
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 py-2 min-h-[52px] rounded-[10px]",
                  "text-[12px] focus-visible:outline-2 focus-visible:outline-offset-2",
                  "focus-visible:outline-[color:var(--color-focus-ring)]",
                  isActive
                    ? "bg-[color:var(--color-primary-soft)] text-[color:var(--color-primary)] font-semibold"
                    : "text-[color:var(--color-text-muted)]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-block w-1.5 h-1.5 rounded-full",
                    isActive ? "bg-[color:var(--color-primary)]" : "bg-[color:var(--color-border)]",
                  )}
                />
                <span className="truncate max-w-full px-1">{item.short}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
