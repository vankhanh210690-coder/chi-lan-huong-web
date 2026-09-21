"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/ui/cn";
import type { NavItem } from "./nav-config";

interface SidebarProps {
  items: NavItem[];
  brand: string;
}

export function Sidebar({ items, brand }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Điều hướng chính"
      className="hidden md:flex md:w-64 md:flex-shrink-0 md:flex-col bg-white border-r border-[color:var(--color-border)]"
    >
      <div className="px-6 py-5 border-b border-[color:var(--color-border)]">
        <p className="text-[13px] font-medium uppercase tracking-wide text-[color:var(--color-text-muted)]">
          Lớp cô
        </p>
        <p className="mt-0.5 text-[18px] font-semibold text-[color:var(--color-brand-navy)]">
          {brand}
        </p>
      </div>
      <nav className="flex-1 overflow-y-auto py-4">
        <ul className="flex flex-col gap-1 px-3">
          {items.map((item) => {
            const isActive =
              pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`));
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex items-center min-h-[44px] rounded-[10px] px-3 text-[15px]",
                    "transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                    "focus-visible:outline-[color:var(--color-focus-ring)]",
                    isActive
                      ? "bg-[color:var(--color-brand-navy)] text-white font-medium"
                      : "text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-bg)]",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-block w-1.5 h-1.5 rounded-full mr-3 flex-shrink-0",
                      isActive ? "bg-white" : "bg-[color:var(--color-brand-teal)]",
                    )}
                  />
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
