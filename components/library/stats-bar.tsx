interface StatsBarProps {
  totalResources: number;
  teacherOnly: number;
  totalLinks: number;
}

/**
 * 3 thẻ thống kê (Codex S2C3.10): tổng học liệu / bản giáo viên / tổng link.
 *
 * Số liệu truyền từ parent — tính từ data thực (DB hoặc manifest).
 * KHÔNG hard-code 24/11/41 trong component.
 * Mỗi stat có aria-label đầy đủ cho screen reader.
 */
export function StatsBar({ totalResources, teacherOnly, totalLinks }: StatsBarProps) {
  const items = [
    {
      icon: "📖",
      label: "học liệu",
      value: totalResources,
      aria: `Tổng ${totalResources} học liệu`,
    },
    {
      icon: "👥",
      label: "bản giáo viên",
      value: teacherOnly,
      aria: `${teacherOnly} bản dành cho giáo viên`,
    },
    { icon: "🔗", label: "link", value: totalLinks, aria: `Tổng ${totalLinks} liên kết` },
  ] as const;
  return (
    <section aria-label="Thống kê thư viện" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {items.map((item) => (
        <div
          key={item.label}
          aria-label={item.aria}
          className="flex items-center gap-3 rounded-[14px] border border-white/15 bg-white/5 px-4 py-3"
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-white/10 text-[18px]"
          >
            {item.icon}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="text-[22px] font-bold text-[color:var(--color-brand-gold,#f5c21b)]">
                {item.value}
              </span>
              <span className="text-[13px] text-white/80">{item.label}</span>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}
