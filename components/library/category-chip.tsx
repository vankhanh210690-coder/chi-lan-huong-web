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
 * Chip danh mục (Codex S2C3.11) — biến thể pill ngang cho trang học viên.
 *
 * Skin V3 (06/12/2026): nằm trong panel kem, cùng họ với `.a-chip` của admin
 * — nền lavender nhạt, viền lavender; chip đang chọn tô mật ong + chữ nâu
 * đậm + đậm hơn (combo cue, không chỉ màu) và `aria-current="page"`. Số thứ
 * tự trong ô tròn trắng/kem (aria-hidden). Transition 150ms, tôn trọng
 * prefers-reduced-motion.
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
        "group inline-flex min-h-[44px] max-w-[80vw] shrink-0 snap-start items-center gap-2 rounded-full border py-1.5 pr-4 pl-1.5 text-[14px] lg:text-[15px]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--a-plum-400)]",
        "motion-safe:transition-[background-color,color,border-color,box-shadow,transform] motion-safe:duration-150 motion-safe:ease-out",
        active
          ? "border-[color:var(--a-gold-dark)] bg-[color:var(--a-gold)] font-semibold text-[color:var(--a-gold-ink)] shadow-[0_2px_8px_rgba(199,149,54,0.3)] hover:bg-[color:var(--a-gold-light)]"
          : "border-[color:var(--a-lav-300)] bg-[color:var(--a-lav-50)] font-medium text-[color:var(--a-text-on-cream)] hover:bg-[color:var(--a-lav-100)] motion-safe:hover:-translate-y-px",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold tabular-nums",
          active
            ? "bg-[color:var(--a-cream-50)] text-[color:var(--a-gold-ink)]"
            : "bg-white text-[color:var(--a-plum-600)] shadow-[inset_0_0_0_1px_var(--a-lav-200)]",
        )}
      >
        {index}
      </span>
      <span className="truncate">{title}</span>
      <span
        className={cn(
          "ml-0.5 text-[12px] font-medium tabular-nums lg:text-[13px]",
          active
            ? "text-[color:var(--a-gold-ink)]"
            : "text-[color:var(--a-text-on-cream-muted)] group-hover:text-[color:var(--a-plum-600)]",
        )}
      >
        {count}
      </span>
    </Link>
  );
}
