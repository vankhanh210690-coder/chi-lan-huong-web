import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon, type AdminIconName } from "@/components/shell/admin-icons";
import { Alert } from "@/components/ui/alert";
import { buildCategoryHref } from "@/lib/library/href";
import {
  getLessonListForManagement,
  LessonQueryError,
  normalizeLessonFilter,
} from "@/lib/lessons/queries";
import { getLibraryViewForCurrentUser, type LibraryGroup } from "@/lib/library/queries";

import { EmptyState } from "../_components/admin-ui";
import { LessonsFilterBar } from "./_components/lessons-filter-bar";
import { AdminLessonsPagination } from "./_components/lessons-pagination";
import { ManagementLessonCard } from "./_components/management-lesson-card";

export const metadata: Metadata = {
  title: "Thư viện bài giảng",
  robots: { index: false, follow: false },
};

/** Lưới 3 cột (desktop) → 12 thẻ/trang chia đều 1/2/3 cột. `?page_size=` vẫn ghi đè. */
const ADMIN_DEFAULT_PAGE_SIZE = "12";

interface PageProps {
  searchParams: Promise<{
    status?: string;
    skill?: string;
    search?: string;
    page?: string;
    page_size?: string;
    category?: string;
  }>;
}

export default async function AdminLessonsPage({ searchParams }: PageProps) {
  const sp = await searchParams;

  const filter = normalizeLessonFilter({
    status: sp.status,
    skill: sp.skill,
    search: sp.search,
    page: sp.page,
    page_size: sp.page_size ?? ADMIN_DEFAULT_PAGE_SIZE,
    category: sp.category,
  });

  const library = await getLibraryViewForCurrentUser();

  let page;
  let loadError: { kind: string; message: string } | null = null;
  try {
    page = await getLessonListForManagement(filter);
  } catch (err) {
    if (err instanceof LessonQueryError) {
      loadError = { kind: err.kind, message: err.message };
    } else {
      loadError = { kind: "error", message: "Không tải được danh sách bài giảng." };
    }
    page = { items: [], total: 0, page: filter.page, pageSize: filter.pageSize, totalPages: 0 };
  }

  // Chip danh mục xếp theo nhóm: lớp học → ôn thi → giáo viên → chưa phân loại.
  // Nhãn nhóm đưa vào aria-label để phân biệt chip trùng tên.
  const groupLabels: Record<LibraryGroup, string> = {
    "lop-hoc": "Lớp học",
    "on-thi": "Ôn thi",
    "giao-vien": "Giáo viên",
    khac: "Chưa phân loại",
  };
  const groupOrder: LibraryGroup[] = ["lop-hoc", "on-thi", "giao-vien", "khac"];
  const categories = groupOrder.flatMap((g) => library.categories.filter((c) => c.group === g));

  const keepParams = {
    status: sp.status,
    skill: sp.skill,
    search: sp.search,
    page_size: sp.page_size,
  };

  const stats: { icon: AdminIconName; value: number; label: string; aria: string }[] = [
    {
      icon: "book",
      value: library.stats.total_resources,
      label: "Bài giảng",
      aria: "Tổng số bài giảng",
    },
    { icon: "folder", value: library.categories.length, label: "Danh mục", aria: "Số danh mục" },
    { icon: "link", value: library.stats.total_links, label: "Liên kết", aria: "Tổng số liên kết" },
  ];

  const chipClass =
    "a-chip min-h-[34px]! px-4! text-[14px]! lg:min-h-[38px]! lg:px-6! lg:text-[15px]!";

  return (
    <>
      <AdminPageHeader
        breadcrumb="Bài giảng"
        title="Thư viện bài giảng"
        description="Quản lý học liệu và chia sẻ tới lớp học"
        actions={
          <>
            <Link href="/admin/lessons/new" className="a-btn a-btn--primary w-full lg:w-auto">
              + Tạo bài giảng
            </Link>
            <Link
              href="/admin/lessons/bulk-import"
              className="a-btn a-btn--secondary w-full lg:w-auto"
            >
              <AdminIcon name="link" size={18} />
              Nhập từ URL
            </Link>
          </>
        }
      />

      <section
        className="a-panel mb-4 px-2 py-3 lg:mb-6 lg:px-6 lg:py-5"
        aria-label="Thống kê thư viện"
      >
        <dl className="grid grid-cols-3">
          {stats.map((s, i) => (
            <div
              key={s.label}
              className={`flex items-center justify-center gap-2 px-1 lg:gap-4 ${
                i > 0 ? "border-l border-[color:var(--a-gold-line)]" : ""
              }`}
            >
              <span className="shrink-0 text-[color:var(--a-plum-600)]">
                <span className="lg:hidden">
                  <AdminIcon name={s.icon} size={26} strokeWidth={1.5} />
                </span>
                <span className="hidden lg:inline">
                  <AdminIcon name={s.icon} size={44} strokeWidth={1.4} />
                </span>
              </span>
              <div className="flex min-w-0 flex-col-reverse">
                <dt className="truncate text-[11.5px] lg:text-[18px]">{s.label}</dt>
                <dd
                  className="font-[family-name:var(--font-serif)] text-[18px] leading-tight font-bold tabular-nums lg:text-[32px]"
                  title={s.aria}
                >
                  {s.value.toLocaleString("vi-VN")}
                </dd>
              </div>
            </div>
          ))}
        </dl>
      </section>

      <section className="a-panel a-panel--pad max-sm:p-3!" aria-label="Quản lý bài giảng">
        <LessonsFilterBar
          basePath="/admin/lessons"
          variant="management"
          defaultStatus={filter.status}
          defaultSkill={filter.skill}
          defaultSearch={filter.search}
        />

        {library.categories.length > 0 && (
          <nav aria-label="Danh mục bài giảng" className="-mx-1 mt-4">
            <ul className="flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:flex-wrap lg:gap-3 lg:overflow-visible [&::-webkit-scrollbar]:hidden">
              <li className="shrink-0">
                <Link
                  href={buildAllCategoriesHref(keepParams)}
                  className={chipClass}
                  aria-current={!sp.category ? "true" : undefined}
                >
                  Tất cả
                </Link>
              </li>
              {categories.map((cat) => {
                const active = sp.category === cat.code;
                return (
                  <li key={cat.code} className="shrink-0">
                    <Link
                      href={buildCategoryHref("/admin/lessons", cat.code, keepParams)}
                      className={chipClass}
                      aria-current={active ? "true" : undefined}
                      aria-label={`${cat.display_name} (${groupLabels[cat.group]}), ${cat.count} bài giảng`}
                      title={`${cat.count} bài giảng`}
                    >
                      {cat.display_name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}

        {loadError && (
          <div className="mt-4">
            <Alert
              tone={loadError.kind === "denied" ? "warning" : "danger"}
              title="Không tải được danh sách"
            >
              <p>{loadError.message}</p>
            </Alert>
          </div>
        )}

        {!loadError && page.items.length === 0 && (
          <div className="mt-4">
            <EmptyState
              illustration="book"
              compact
              title="Chưa có bài giảng nào khớp bộ lọc."
              description="Nhấn Tạo bài giảng hoặc Nhập từ URL ở góc trên để thêm bài."
            />
          </div>
        )}

        {!loadError && page.items.length > 0 && (
          <>
            <ul className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 lg:gap-4 xl:grid-cols-3">
              {page.items.map((lesson) => (
                <li key={lesson.id} className="list-none">
                  <ManagementLessonCard
                    lesson={lesson}
                    detailHref={`/admin/lessons/${lesson.id}`}
                  />
                </li>
              ))}
            </ul>

            <div className="mt-5 flex flex-col items-center gap-2">
              <AdminLessonsPagination
                page={page.page}
                totalPages={page.totalPages}
                basePath="/admin/lessons"
                query={sp}
              />
              <p className="text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                {rangeLabel(page.page, page.pageSize, page.items.length, page.total)}
              </p>
            </div>
          </>
        )}
      </section>
    </>
  );
}

/** Link chip "Tất cả": bỏ `category`, giữ filter khác, reset `page`. */
function buildAllCategoriesHref(params: {
  status?: string;
  skill?: string;
  search?: string;
  page_size?: string;
}): string {
  const qs = new URLSearchParams();
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.skill && params.skill !== "all") qs.set("skill", params.skill);
  if (params.search) qs.set("search", params.search);
  if (params.page_size) qs.set("page_size", params.page_size);
  const s = qs.toString();
  return `/admin/lessons${s ? `?${s}` : ""}`;
}

function rangeLabel(page: number, pageSize: number, count: number, total: number): string {
  const from = (page - 1) * pageSize + 1;
  const to = from + count - 1;
  return `Hiển thị ${from}–${to} / ${total.toLocaleString("vi-VN")} bài giảng`;
}
