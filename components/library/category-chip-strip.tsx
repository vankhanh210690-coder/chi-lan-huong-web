import type { ReactNode } from "react";

interface CategoryChipStripProps {
  /** Nhãn section cho screen reader (vd "Lớp học", "Ôn thi"). */
  label: string;
  children: ReactNode;
}

/**
 * Horizontal scrollable strip (Codex S2C3.11) chứa các `CategoryChip`.
 *
 * Dùng cho student `/student/lessons` thay vì sidebar `CategoryGroup` cũ —
 * tránh "2 sidebar cạnh tranh" trên desktop. Trên mobile tự scroll ngang
 * (overflow-x-auto + snap-x) với touch target đạt chuẩn.
 *
 * `aria-labelledby` + h2 ẩn → vẫn semantic cho screen reader khi label
 * không muốn hiển thị visible (brief yêu cầu "header gọn", nhưng vẫn
 * dùng được bằng bàn phím/AT).
 */
export function CategoryChipStrip({ label, children }: CategoryChipStripProps) {
  const headingId = `chip-strip-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2
        id={headingId}
        className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--color-text-muted)]"
      >
        {label}
      </h2>
      <div
        className="flex gap-2 overflow-x-auto pb-1 [-webkit-overflow-scrolling:touch] [scrollbar-width:thin]"
        style={{ scrollSnapType: "x proximity" }}
      >
        {children}
      </div>
    </section>
  );
}
