"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[color:var(--color-border)] pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid grid-flow-col auto-cols-fr">
        {mobileItems.map((item) => {
          const isActive =
            pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`));
          return (
            <li key={item.href} className="min-w-0">
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px]",
                  "text-[12px] focus-visible:outline-2 focus-visible:outline-offset-2",
                  "focus-visible:outline-[color:var(--color-focus-ring)]",
                  isActive
                    ? "text-[color:var(--color-brand-navy)] font-semibold"
                    : "text-[color:var(--color-text-muted)]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-block w-2 h-2 rounded-full",
                    isActive
                      ? "bg-[color:var(--color-brand-navy)]"
                      : "bg-[color:var(--color-border)]",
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
