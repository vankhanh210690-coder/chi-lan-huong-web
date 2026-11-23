import Link from "next/link";
import { cn } from "@/lib/ui/cn";

interface CategoryChipProps {
  /** Số thứ tự trong strip (visual only, aria-hidden). */
  index: number;
  title: string;
  count: number;
  countUnit?: string;
  href: string;
  active?: boolean;
}

/**
 * Chip danh mục (Codex S2C3.11) — biến thể pill horizontal cho student page.
 *
 * Khác `CategoryCard` cũ (dùng cho admin/teacher sidebar — hình vuông, nằm
 * dọc trên nền gradient tím): `CategoryChip` nằm **ngang** trên nền sáng,
 * compact hơn, dễ scroll trong strip ngang.
 *
 * Active state: viền tím đậm + nền vàng nhạt + số badge vàng (combo cue,
 * không chỉ màu). Transition 180ms, respect prefers-reduced-motion.
 */
export function CategoryChip({
  index,
  title,
  count,
  countUnit = "bài",
  href,
  active = false,
}: CategoryChipProps) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={`${title}, ${count} ${countUnit}`}
      className={cn(
        "group inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-[14px] font-medium",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]",
        "motion-safe:transition-[background-color,color,border-color,box-shadow,transform] motion-safe:duration-150 motion-safe:ease-out",
        active
          ? "border-[color:var(--color-primary)] bg-[color:var(--color-brand-gold)]/15 text-[color:var(--color-text-primary)] shadow-[inset_0_0_0_1px_rgba(252,183,21,0.35)]"
          : "border-[color:var(--color-border)] bg-white text-[color:var(--color-text-primary)] hover:border-[color:var(--color-primary-light)] hover:bg-[color:var(--color-primary-soft)] motion-safe:hover:-translate-y-[1px]",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
          active
            ? "bg-[color:var(--color-brand-gold)] text-[color:var(--color-brand-gold-ink)]"
            : "bg-[color:var(--color-primary-soft)] text-[color:var(--color-primary)]",
        )}
      >
        {index}
      </span>
      <span className="truncate">{title}</span>
      <span
        className={cn(
          "ml-1 text-[12px] tabular-nums",
          active
            ? "text-[color:var(--color-primary)]"
            : "text-[color:var(--color-text-muted)] group-hover:text-[color:var(--color-primary)]",
        )}
      >
        {count}
      </span>
    </Link>
  );
}
