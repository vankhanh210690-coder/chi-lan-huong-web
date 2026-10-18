import { BrandLogo } from "@/components/brand/brand-logo";

interface LibraryHeroCompactProps {
  /** Phụ đề nhỏ phía dưới tiêu đề (ví dụ: "Chào em học viên"). */
  subtitle?: string;
  /** Tổng số bài giảng khả dụng — hiển thị khi > 0. */
  totalBadge?: number;
}

/**
 * Hero banner thu gọn (Codex S2C3.11) cho `/student/lessons`.
 *
 * Khác `LibraryHero` cũ ở `components/library/library-hero.tsx` (dùng cho
 * admin/teacher sidebar — cao, logo lớn): bản này nằm **full-width ngang**
 * trên desktop, chỉ chiếm 1 hàng → tránh "2 sidebar cạnh tranh" với rail
 * dashboard.
 *
 * Nền gradient tím đậm + icon vàng accent. Logo trắng + tên brand căn trái,
 * tiêu đề + phụ đề căn giữa, badge "N bài" căn phải (desktop) hoặc stack
 * dọc (mobile).
 */
export function LibraryHeroCompact({ subtitle, totalBadge }: LibraryHeroCompactProps) {
  return (
    <header
      aria-labelledby="library-hero-title"
      className="relative overflow-hidden rounded-[20px] px-5 py-5 sm:px-7 sm:py-6"
      style={{
        background:
          "radial-gradient(circle at 85% 30%, rgba(252,183,21,0.14) 0, transparent 42%), " +
          "radial-gradient(circle at 15% 75%, rgba(255,255,255,0.08) 0, transparent 40%), " +
          "linear-gradient(135deg, var(--color-brand-navy) 0%, #3d1f5a 55%, var(--color-brand-navy-active) 100%)",
      }}
    >
      <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:items-center sm:justify-between sm:text-left">
        <div className="flex shrink-0 items-center">
          <BrandLogo size="sm" priority />
        </div>

        <div className="min-w-0 flex-1 sm:px-6">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/70">
            {subtitle ?? "LEVIENLANHUONG.COM"}
          </p>
          <h1
            id="library-hero-title"
            className="mt-1 text-[22px] font-bold leading-tight text-white sm:text-[26px]"
          >
            Thư viện bài giảng
          </h1>
        </div>

        {typeof totalBadge === "number" && totalBadge >= 0 && (
          <span
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[color:var(--color-brand-gold)]/50 bg-white/10 px-4 text-[14px] font-semibold text-white"
            aria-label={`Tổng ${totalBadge} bài giảng`}
          >
            <span
              aria-hidden="true"
              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[color:var(--color-brand-gold)] text-[11px] font-bold text-[color:var(--color-brand-gold-ink)]"
            >
              ★
            </span>
            <span>{totalBadge} bài</span>
          </span>
        )}
      </div>
    </header>
  );
}
