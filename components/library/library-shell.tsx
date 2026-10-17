import type { ReactNode } from "react";

interface LibraryShellProps {
  hero: ReactNode;
  categories: ReactNode;
  stats: ReactNode;
  content?: ReactNode;
}

/**
 * Layout wrapper Thư viện Học liệu (Codex S2C3.10).
 *
 * Mobile (≤ lg): 1 cột — hero → categories → stats → content.
 * Desktop (lg+): 2 cột — sidebar hero+categories+stats bên trái, content bên phải.
 *
 * Nền gradient tím đậm bao toàn bộ shell. Content bên phải có nền trắng
 * nếu cần contrast với list học liệu.
 */
export function LibraryShell({ hero, categories, stats, content }: LibraryShellProps) {
  return (
    <div
      className="rounded-[24px] p-4 sm:p-6 lg:p-8"
      style={{
        background:
          "radial-gradient(circle at 15% 10%, rgba(255,255,255,0.08) 0, transparent 40%), " +
          "radial-gradient(circle at 85% 90%, rgba(245,194,27,0.1) 0, transparent 40%), " +
          "linear-gradient(145deg, var(--color-brand-navy) 0%, #3d1f5a 50%, var(--color-brand-navy-active) 100%)",
      }}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(320px,420px)_1fr]">
        <nav aria-label="Danh mục học liệu" className="flex flex-col gap-6">
          {hero}
          <div className="flex flex-col gap-5">{categories}</div>
          {stats}
        </nav>
        {content && (
          <div className="rounded-[18px] bg-white/95 p-4 text-[color:var(--color-text-primary)] shadow-xl sm:p-6">
            {content}
          </div>
        )}
      </div>
    </div>
  );
}
