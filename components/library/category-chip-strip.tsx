import type { ReactNode } from "react";

interface CategoryChipStripProps {
  /** Nhãn nhóm (vd "Lớp học", "Ôn thi") — hiển thị nhỏ + làm tên section. */
  label: string;
  children: ReactNode;
}

/**
 * Hàng chip danh mục (Codex S2C3.11) chứa các `CategoryChip`.
 *
 * Skin V3 (06/12/2026): đặt trong panel kem của trang học viên. Nhãn nhóm
 * chữ hoa nhỏ màu tím nhạt; mobile = nhãn trên + chip cuộn ngang
 * (overflow-x-auto + scroll snap, ẩn thanh cuộn); desktop (lg) = nhãn cột
 * trái cố định + chip xuống dòng (flex-wrap) để thấy hết danh mục.
 *
 * `<section aria-labelledby>` + h2 → screen reader quét nhanh từng nhóm.
 */
export function CategoryChipStrip({ label, children }: CategoryChipStripProps) {
  const headingId = `chip-strip-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-2 lg:flex-row lg:items-start lg:gap-4"
    >
      <h2
        id={headingId}
        className="text-[12px] font-semibold tracking-[0.14em] text-[color:var(--a-text-on-cream-muted)] uppercase lg:w-[116px] lg:shrink-0 lg:pt-4"
      >
        {label}
      </h2>
      <div
        className="-mx-1 flex min-w-0 gap-2 overflow-x-auto p-1 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] lg:flex-1 lg:flex-wrap lg:overflow-visible [&::-webkit-scrollbar]:hidden"
        style={{ scrollSnapType: "x proximity" }}
      >
        {children}
      </div>
    </section>
  );
}
