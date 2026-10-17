import type { ReactNode } from "react";

interface CategoryGroupProps {
  label: string;
  children: ReactNode;
}

/**
 * Nhóm danh mục (LỚP HỌC / ÔN THI / GIÁO VIÊN).
 * Dùng `<section>` + `aria-labelledby` để screen reader quét nhanh.
 */
export function CategoryGroup({ label, children }: CategoryGroupProps) {
  const labelId = `library-group-${label.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={labelId} className="flex flex-col gap-2">
      <h2
        id={labelId}
        className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60"
      >
        {label}
      </h2>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}
