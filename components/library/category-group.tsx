import type { ReactNode } from "react";

interface CategoryGroupProps {
  label: string;
  children: ReactNode;
}

/**
 * Nhóm danh mục (LỚP HỌC / ÔN THI / GIÁO VIÊN / CHƯA PHÂN LOẠI).
 * Dùng `<section>` + `aria-labelledby` để screen reader quét nhanh.
 *
 * Skin V3 (06/12/2026): nằm trong panel kem. Nhãn chữ hoa nhỏ + vạch vàng
 * mảnh kéo dài. Mobile: các `CategoryCard` cuộn ngang (scroll snap, ẩn thanh
 * cuộn) để nhóm không đẩy danh sách bài xuống quá sâu; ≥ sm: lưới 2 cột,
 * ≥ xl: 3 cột.
 */
export function CategoryGroup({ label, children }: CategoryGroupProps) {
  const labelId = `library-group-${label.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={labelId} className="flex min-w-0 flex-col gap-2.5">
      <div className="flex items-center gap-3">
        <h2
          id={labelId}
          className="text-[12px] font-semibold tracking-[0.14em] text-[color:var(--a-text-on-cream-muted)] uppercase"
        >
          {label}
        </h2>
        <span aria-hidden="true" className="h-px flex-1 bg-[color:var(--a-gold-line)]" />
      </div>
      <div
        className="-mx-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:overflow-visible xl:grid-cols-3 [&::-webkit-scrollbar]:hidden"
        style={{ scrollSnapType: "x proximity" }}
      >
        {children}
      </div>
    </section>
  );
}
