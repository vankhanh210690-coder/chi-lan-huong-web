import Link from "next/link";

import { AdminIcon, type AdminIconName } from "@/components/shell/admin-icons";
import type { LibraryCategory, LibraryGroup, LibraryStats } from "@/lib/library/queries";

interface LibrarySidebarPaneProps {
  basePath: string;
  categories: LibraryCategory[];
  stats: LibraryStats;
  currentCategoryToken: string | undefined;
  queryToPreserve?: Record<string, string | undefined>;
  title?: string;
  tagline?: string;
}

const GROUP_LABEL: Record<LibraryGroup, string> = {
  "lop-hoc": "Lớp học",
  "on-thi": "Ôn thi",
  "giao-vien": "Giáo viên",
  khac: "Khác",
};

const GROUP_ORDER: LibraryGroup[] = ["lop-hoc", "on-thi", "giao-vien", "khac"];

/**
 * LibrarySidebarPane — skin V3 (06/12/2026).
 *
 * Trước đây (v9) là tấm lụa tím riêng có logo LH lớn + quầng sáng. Nay shell
 * V3 đã có sidebar lụa + logo, nên pane này là một panel kem (`.a-panel`)
 * giống các panel admin:
 *  - Đầu panel: tên miền chữ hoa nhỏ + tiêu đề (h2) + vạch vàng mảnh.
 *  - Danh mục theo nhóm (nhãn nhóm chữ hoa nhỏ khi có > 1 nhóm). Mỗi mục là
 *    Link: ô số thứ tự lavender · tên · số học liệu · chevron. Mục đang chọn:
 *    nền lavender + viền tím + ô số mật ong + `aria-current="page"`.
 *  - Chân panel: 3 pill thống kê lavender (học liệu / bản giáo viên / link).
 */
export function LibrarySidebarPane({
  basePath,
  categories,
  stats,
  currentCategoryToken,
  queryToPreserve = {},
  title = "Học liệu Tiếng Anh",
  tagline = "LEVIENLANHUONG.COM",
}: LibrarySidebarPaneProps) {
  const activeCode =
    currentCategoryToken && currentCategoryToken.trim().length > 0
      ? currentCategoryToken.trim()
      : null;

  const makeHref = (code: string) => {
    const sp = new URLSearchParams();
    for (const [key, value] of Object.entries(queryToPreserve)) {
      if (value !== undefined && value !== "") sp.set(key, value);
    }
    sp.set("category", code);
    sp.delete("page");
    return `${basePath}?${sp.toString()}`;
  };

  const grouped = new Map<LibraryGroup, LibraryCategory[]>();
  for (const cat of categories) {
    const arr = grouped.get(cat.group) ?? [];
    arr.push(cat);
    grouped.set(cat.group, arr);
  }
  const groupsWithData = GROUP_ORDER.filter((g) => (grouped.get(g)?.length ?? 0) > 0);
  const hasMultiGroups = groupsWithData.length > 1;

  // Số thứ tự chạy liên tục qua các nhóm (tính trước, không đếm trong render).
  const indexByCode = new Map<string, number>();
  for (const group of groupsWithData) {
    for (const cat of grouped.get(group) ?? []) indexByCode.set(cat.code, indexByCode.size + 1);
  }

  return (
    <section aria-labelledby="library-pane-title" className="a-panel a-panel--pad">
      {/* Header */}
      <header className="mb-4 border-b border-[color:var(--a-gold-line)] pb-4">
        <p className="text-[11px] font-medium tracking-[0.22em] text-[color:var(--a-text-on-cream-muted)] uppercase">
          {tagline}
        </p>
        <h2 id="library-pane-title" className="a-panel__title a-panel__title--md mt-1 mb-0!">
          {title}
        </h2>
      </header>

      {/* Category list */}
      {groupsWithData.length === 0 ? (
        <p className="text-[14px] text-[color:var(--a-text-on-cream-muted)]">
          Chưa có danh mục nào.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {groupsWithData.map((group) => {
            const items = grouped.get(group) ?? [];
            return (
              <div key={group}>
                {hasMultiGroups && (
                  <div className="px-0.5 pb-2 text-[11px] font-semibold tracking-[0.14em] text-[color:var(--a-text-on-cream-muted)] uppercase">
                    {GROUP_LABEL[group]}
                  </div>
                )}
                <ul className="flex flex-col gap-2">
                  {items.map((cat) => {
                    const idx = indexByCode.get(cat.code) ?? 0;
                    const isActive = cat.code === activeCode;
                    return (
                      <li key={cat.code}>
                        <Link
                          href={makeHref(cat.code)}
                          aria-current={isActive ? "page" : undefined}
                          aria-label={`${cat.display_name}, ${cat.count} học liệu`}
                          className={`group flex min-h-[56px] items-center gap-3 rounded-[12px] border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--a-plum-400)] motion-safe:transition-colors motion-safe:duration-150 ${
                            isActive
                              ? "border-[color:var(--a-plum-400)] bg-[color:var(--a-lav-100)] shadow-[inset_0_0_0_1px_var(--a-plum-400)]"
                              : "border-[color:var(--a-border-lav)] bg-[#fffdfa] hover:bg-[color:var(--a-lav-50)]"
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-[15px] font-semibold tabular-nums ${
                              isActive
                                ? "bg-[color:var(--a-gold)] text-[color:var(--a-gold-ink)]"
                                : "bg-[color:var(--a-lav-100)] text-[color:var(--a-plum-600)]"
                            }`}
                          >
                            {idx}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] leading-tight font-semibold text-[color:var(--a-text-on-cream)] lg:text-[16px]">
                              {cat.display_name}
                            </span>
                            {isActive && cat.count > 0 && (
                              <span className="mt-0.5 block truncate text-[13px] text-[color:var(--a-plum-600)]">
                                Đang xem {cat.count} học liệu
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-[13px] whitespace-nowrap text-[color:var(--a-text-on-cream-muted)]">
                            {cat.count} học liệu
                          </span>
                          <AdminIcon
                            name="chevron-right"
                            size={18}
                            className={`shrink-0 ${
                              isActive
                                ? "text-[color:var(--a-plum-600)]"
                                : "text-[color:var(--a-text-on-cream-muted)] group-hover:text-[color:var(--a-plum-600)]"
                            }`}
                          />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {/* Footer stats pills */}
      <footer className="mt-5 flex flex-wrap gap-2 border-t border-[color:var(--a-gold-line)] pt-4">
        <StatPill icon="book" value={stats.total_resources} label="học liệu" />
        <StatPill icon="users" value={stats.teacher_only} label="bản giáo viên" />
        <StatPill icon="link" value={stats.total_links} label="link" />
      </footer>
    </section>
  );
}

function StatPill({ icon, value, label }: { icon: AdminIconName; value: number; label: string }) {
  return (
    <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[color:var(--a-lav-200)] bg-[color:var(--a-lav-50)] px-3 text-[13px] text-[color:var(--a-text-on-cream)]">
      <AdminIcon name={icon} size={16} className="text-[color:var(--a-plum-500)]" />
      <b className="text-[15px] font-semibold text-[color:var(--a-plum-600)] tabular-nums">
        {value}
      </b>
      <span>{label}</span>
    </span>
  );
}
