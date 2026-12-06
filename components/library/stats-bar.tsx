import { AdminIcon, type AdminIconName } from "@/components/shell/admin-icons";

interface StatsBarProps {
  totalResources: number;
  teacherOnly: number;
  totalLinks: number;
}

/**
 * 3 ô thống kê (Codex S2C3.10): tổng học liệu / bản giáo viên / tổng link.
 *
 * Skin V3 (06/12/2026): một panel kem chia 3 cột bằng vạch vàng mảnh, icon
 * nét tím + số lớn + nhãn — y như dải thống kê trang Bài giảng của admin.
 *
 * Số liệu truyền từ parent — tính từ data thực (DB hoặc manifest).
 * KHÔNG hard-code 24/11/41 trong component.
 * Mỗi stat có aria-label đầy đủ cho screen reader.
 */
export function StatsBar({ totalResources, teacherOnly, totalLinks }: StatsBarProps) {
  const items: { icon: AdminIconName; label: string; value: number; aria: string }[] = [
    {
      icon: "book",
      label: "Học liệu",
      value: totalResources,
      aria: `Tổng ${totalResources} học liệu`,
    },
    {
      icon: "users",
      label: "Bản giáo viên",
      value: teacherOnly,
      aria: `${teacherOnly} bản dành cho giáo viên`,
    },
    { icon: "link", label: "Liên kết", value: totalLinks, aria: `Tổng ${totalLinks} liên kết` },
  ];
  return (
    <section
      aria-label="Thống kê thư viện"
      className="a-panel grid grid-cols-3 px-2 py-3 lg:px-6 lg:py-5"
    >
      {items.map((item, i) => (
        <div
          key={item.label}
          role="group"
          aria-label={item.aria}
          className={`flex items-center justify-center gap-2 px-1 lg:gap-4 ${
            i > 0 ? "border-l border-[color:var(--a-gold-line)]" : ""
          }`}
        >
          <span aria-hidden="true" className="shrink-0 text-[color:var(--a-plum-600)]">
            <span className="lg:hidden">
              <AdminIcon name={item.icon} size={26} strokeWidth={1.5} />
            </span>
            <span className="hidden lg:inline">
              <AdminIcon name={item.icon} size={40} strokeWidth={1.4} />
            </span>
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="text-[18px] leading-tight font-semibold text-[color:var(--a-text-on-cream)] tabular-nums lg:text-[30px]">
              {item.value}
            </span>
            <span className="truncate text-[11.5px] text-[color:var(--a-text-on-cream-muted)] lg:text-[16px]">
              {item.label}
            </span>
          </div>
        </div>
      ))}
    </section>
  );
}
