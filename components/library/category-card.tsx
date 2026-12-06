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
 * Skin V3 (06/12/2026): thẻ trắng ngà trong panel kem (cùng họ `.a-card-item`
 * admin) — ô số thứ tự lavender, tên danh mục, số học liệu, chevron.
 * Active: `aria-current="page"` + nền lavender + viền tím + ô số mật ong
 * (combo cue, không chỉ màu — giống mục đang chọn ở sidebar).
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
        "group flex min-h-[56px] w-[250px] shrink-0 snap-start items-center gap-3 rounded-[12px] border px-3 py-2 sm:w-auto",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--a-plum-400)]",
        "motion-safe:transition-[background-color,border-color,transform] motion-safe:duration-150",
        active
          ? "border-[color:var(--a-plum-400)] bg-[color:var(--a-lav-100)] shadow-[inset_0_0_0_1px_var(--a-plum-400)]"
          : "border-[color:var(--a-border-lav)] bg-[#fffdfa] hover:bg-[color:var(--a-lav-50)] motion-safe:hover:-translate-y-px",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[15px] font-semibold tabular-nums",
          active
            ? "bg-[color:var(--a-gold)] text-[color:var(--a-gold-ink)]"
            : "bg-[color:var(--a-lav-100)] text-[color:var(--a-plum-600)]",
        )}
      >
        {index}
      </span>
      <span className="min-w-0 flex-1 truncate text-left text-[15px] leading-tight font-semibold text-[color:var(--a-text-on-cream)] lg:text-[16px]">
        {title}
      </span>
      <span
        className={cn(
          "shrink-0 text-[13px] whitespace-nowrap",
          active
            ? "font-semibold text-[color:var(--a-plum-600)]"
            : "text-[color:var(--a-text-on-cream-muted)] group-hover:text-[color:var(--a-plum-600)]",
        )}
      >
        {count} {countUnit}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "shrink-0 text-[18px] leading-none",
          active
            ? "text-[color:var(--a-plum-600)]"
            : "text-[color:var(--a-text-on-cream-muted)] group-hover:text-[color:var(--a-plum-600)]",
        )}
      >
        ›
      </span>
    </Link>
  );
}
