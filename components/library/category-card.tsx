import Link from "next/link";
import { cn } from "@/lib/ui/cn";

interface CategoryCardProps {
  index: number;
  title: string;
  count: number;
  countUnit?: string;
  href: string;
  active?: boolean;
}

/**
 * Card danh mục (Codex S2C3.10). Dùng `<Link>` semantic — không div giả button.
 *
 * Active state: `aria-current="page"` + border trắng + nền sáng hơn + số
 * thứ tự vàng (combo cue, không chỉ màu).
 *
 * Touch target ≥ 44×44px cho mobile. Chevron trang trí aria-hidden.
 */
export function CategoryCard({
  index,
  title,
  count,
  countUnit = "học liệu",
  href,
  active = false,
}: CategoryCardProps) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={`${title}, ${count} ${countUnit}`}
      className={cn(
        "group flex min-h-[64px] items-center gap-4 rounded-[16px] border px-4 py-3",
        "transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
        "focus-visible:outline-[color:var(--color-focus-ring)]",
        "motion-safe:transition-transform motion-safe:hover:scale-[1.01]",
        active
          ? "border-white/50 bg-white/15 shadow-[0_0_0_1px_rgba(255,255,255,0.3)_inset]"
          : "border-white/15 bg-white/5 hover:bg-white/10",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-[15px] font-bold",
          active
            ? "bg-[color:var(--color-brand-gold,#f5c21b)]/90 text-[color:var(--color-brand-navy)]"
            : "bg-white/15 text-white",
        )}
      >
        {index}
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[16px] font-semibold leading-tight text-white sm:text-[18px]">
          {title}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 text-[14px] font-medium",
          active
            ? "text-[color:var(--color-brand-gold,#f5c21b)]"
            : "text-white/80 group-hover:text-white",
        )}
      >
        {count} {countUnit}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "shrink-0 text-[18px]",
          active ? "text-white" : "text-white/60 group-hover:text-white/90",
        )}
      >
        ›
      </span>
    </Link>
  );
}
