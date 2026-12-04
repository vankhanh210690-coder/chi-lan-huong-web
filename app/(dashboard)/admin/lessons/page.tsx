import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { Alert } from "@/components/ui/alert";
import { ManagementLessonCard } from "@/components/lessons/lesson-card";
import { LessonsFilterBar } from "@/components/lessons/lessons-filter-bar";
import { LessonsPagination } from "@/components/lessons/pagination";
import { buildCategoryHref } from "@/lib/library/href";
import {
  getLessonListForManagement,
  LessonQueryError,
  normalizeLessonFilter,
} from "@/lib/lessons/queries";
import { getLibraryViewForCurrentUser, type LibraryGroup } from "@/lib/library/queries";

export const metadata: Metadata = {
  title: "Thư viện bài giảng",
  robots: { index: false, follow: false },
};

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
    page_size: sp.page_size,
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

  const groupLabels: Record<LibraryGroup, string> = {
    "lop-hoc": "Lớp học",
    "on-thi": "Ôn thi",
    "giao-vien": "Giáo viên",
    khac: "Chưa phân loại",
  };
  const categoriesByGroup = new Map<LibraryGroup, typeof library.categories>();
  for (const cat of library.categories) {
    const arr = categoriesByGroup.get(cat.group) ?? [];
    arr.push(cat);
    categoriesByGroup.set(cat.group, arr);
  }

  return (
    <>
      <AdminPageHeader
        breadcrumb={<span>Bài giảng</span>}
        title="Thư viện bài giảng"
        description="Quản lý học liệu theo chương trình và cấp độ."
        actions={
          <>
            <Link href="/admin/lessons/bulk-import" className="a-btn a-btn--secondary">
              Nhập từ URL
            </Link>
            <Link href="/admin/lessons/new" className="a-btn a-btn--primary">
              + Tạo bài giảng
            </Link>
          </>
        }
      />

      <section className="a-panel a-panel--pad mb-4" aria-label="Thống kê thư viện">
        <div className="grid grid-cols-3 gap-3">
          <div className="a-stat">
            <div className="a-stat__label">Bài giảng</div>
            <div className="a-stat__value">
              {library.stats.total_resources.toLocaleString("vi-VN")}
            </div>
          </div>
          <div className="a-stat">
            <div className="a-stat__label">Danh mục</div>
            <div className="a-stat__value">
              {library.categories.length.toLocaleString("vi-VN")}
            </div>
          </div>
          <div className="a-stat">
            <div className="a-stat__label">Liên kết</div>
            <div className="a-stat__value">
              {library.stats.total_links.toLocaleString("vi-VN")}
            </div>
          </div>
        </div>
      </section>

      {library.categories.length > 0 && (
        <section className="mb-4" aria-label="Danh mục">
          <div className="flex flex-col gap-3">
            {(["lop-hoc", "on-thi", "giao-vien", "khac"] as LibraryGroup[]).map((g) => {
              const items = categoriesByGroup.get(g);
              if (!items || items.length === 0) return null;
              return (
                <div key={g} className="a-panel a-panel--pad">
                  <div className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-[color:var(--a-text-on-cream-muted)]">
                    {groupLabels[g]}
                  </div>
                  <ul className="flex flex-wrap gap-2">
                    {items.map((cat) => {
                      const active = sp.category === cat.code;
                      return (
                        <li key={cat.code}>
                          <Link
                            href={buildCategoryHref("/admin/lessons", cat.code, {
                              status: sp.status,
                              skill: sp.skill,
                              search: sp.search,
                              page_size: sp.page_size,
                            })}
                            className={active ? "a-pill a-pill--gold" : "a-pill"}
                          >
                            {cat.display_name}
                            <span className="ml-1 tabular-nums opacity-80">{cat.count}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="a-panel a-panel--pad" aria-label="Quản lý bài giảng">
        <LessonsFilterBar
          basePath="/admin/lessons"
          variant="management"
          defaultStatus={filter.status}
          defaultSkill={filter.skill}
          defaultSearch={filter.search}
        />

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
          <div className="mt-4 rounded-[14px] border border-dashed p-6 text-center"
               style={{ borderColor: "var(--a-border-cream)", color: "var(--a-text-on-cream-muted)" }}>
            <p className="font-semibold text-[color:var(--a-text-on-cream)]">
              Chưa có bài giảng nào khớp bộ lọc.
            </p>
            <p className="mt-1 text-[13px]">
              Nhấn Tạo bài giảng hoặc Nhập từ URL ở góc trên để thêm bài.
            </p>
          </div>
        )}

        {!loadError && page.items.length > 0 && (
          <>
            <ul className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              {page.items.map((lesson) => (
                <li key={lesson.id} className="list-none">
                  <ManagementLessonCard
                    lesson={lesson}
                    detailHref={`/admin/lessons/${lesson.id}`}
                  />
                </li>
              ))}
            </ul>

            <div className="mt-4 flex items-center justify-between text-[13px] text-[color:var(--a-text-on-cream-muted)]">
              <span>
                Tổng:{" "}
                <strong className="text-[color:var(--a-text-on-cream)]">{page.total}</strong> bài
              </span>
              <LessonsPagination
                page={page.page}
                totalPages={page.totalPages}
                basePath="/admin/lessons"
              />
            </div>
          </>
        )}
      </section>
    </>
  );
}
