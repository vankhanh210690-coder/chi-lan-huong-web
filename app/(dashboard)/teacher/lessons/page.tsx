import type { Metadata } from "next";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { ManagementLessonCard } from "@/components/lessons/lesson-card";
import { LessonsFilterBar } from "@/components/lessons/lessons-filter-bar";
import { LessonsPagination } from "@/components/lessons/pagination";
import { CategoryCard } from "@/components/library/category-card";
import { CategoryGroup } from "@/components/library/category-group";
import { LibraryHero } from "@/components/library/library-hero";
import { LibraryShell } from "@/components/library/library-shell";
import { StatsBar } from "@/components/library/stats-bar";
import { EmptyState } from "@/components/shell/v3-ui";
import {
  getLessonListForManagement,
  LessonQueryError,
  normalizeLessonFilter,
} from "@/lib/lessons/queries";
import { buildCategoryHref } from "@/lib/library/href";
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

/**
 * Teacher Lessons — Shared Library UI (Codex S2C3.10 vòng 2), skin V3 (06/12/2026).
 *
 * Bố cục giống `/admin/lessons`: header trên nền tím (breadcrumb · h1 · nút
 * "+ Tạo bài giảng") → panel kem thống kê → panel kem danh mục (nhóm + thẻ)
 * → panel kem quản lý (bộ lọc · lưới thẻ bài · phân trang).
 *
 * Hero + category group + stats bar lấy data qua RLS teacher scope (chỉ lesson
 * teacher tạo). Giữ nguyên tool quản lý: tìm kiếm, lọc trạng thái, phân trang,
 * nút "+ Tạo bài giảng".
 *
 * Audience ≠ permission: teacher thấy count theo RLS lessons của mình; không
 * mở rộng visibility bằng category group.
 */
export default async function TeacherLessonsPage({ searchParams }: PageProps) {
  const sp = await searchParams;

  // Vòng 5: raw URL token → parser discriminated union. Không slug lookup.
  const filter = normalizeLessonFilter({
    status: sp.status,
    skill: sp.skill,
    search: sp.search,
    page: sp.page,
    page_size: sp.page_size,
    category: sp.category,
  });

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

  const library = await getLibraryViewForCurrentUser();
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
  let runningIndex = 0;

  return (
    <LibraryShell
      hero={
        <LibraryHero
          title="Thư viện bài giảng"
          description="Học liệu theo lớp và kỳ thi — quản lý bài giảng do em tạo."
          actions={
            <Link href="/teacher/lessons/new" className="a-btn a-btn--primary w-full lg:w-auto">
              + Tạo bài giảng
            </Link>
          }
        />
      }
      stats={
        <StatsBar
          totalResources={library.stats.total_resources}
          teacherOnly={library.stats.teacher_only}
          totalLinks={library.stats.total_links}
        />
      }
      categories={
        library.categories.length > 0 ? (
          <>
            {(["lop-hoc", "on-thi", "giao-vien", "khac"] as LibraryGroup[]).map((g) => {
              const items = categoriesByGroup.get(g);
              if (!items || items.length === 0) return null;
              return (
                <CategoryGroup key={g} label={groupLabels[g]}>
                  {items.map((cat) => {
                    runningIndex += 1;
                    return (
                      <CategoryCard
                        key={cat.code}
                        index={runningIndex}
                        title={cat.display_name}
                        count={cat.count}
                        href={buildCategoryHref("/teacher/lessons", cat.code, {
                          status: sp.status,
                          skill: sp.skill,
                          search: sp.search,
                          page_size: sp.page_size,
                        })}
                        active={sp.category === cat.code}
                      />
                    );
                  })}
                </CategoryGroup>
              );
            })}
          </>
        ) : null
      }
      content={
        <section className="flex flex-col" aria-label="Quản lý bài giảng">
          <h2 className="a-panel__title">Bài giảng do em tạo</h2>
          <p className="a-panel__subtitle">
            Tìm theo tên, lọc trạng thái và kỹ năng; bấm thẻ để xem hoặc sửa.
          </p>

          <LessonsFilterBar
            basePath="/teacher/lessons"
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
            <div className="mt-4">
              <EmptyState
                illustration="book"
                compact
                title="Chưa có bài giảng nào"
                description='Bấm nút "+ Tạo bài giảng" để thêm bài đầu tiên.'
              />
            </div>
          )}

          {!loadError && page.items.length > 0 && (
            <>
              <ul className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 lg:gap-4">
                {page.items.map((lesson) => (
                  <li key={lesson.id} className="list-none">
                    <ManagementLessonCard
                      lesson={lesson}
                      detailHref={`/teacher/lessons/${lesson.id}`}
                    />
                  </li>
                ))}
              </ul>

              <div className="mt-5 flex flex-col items-center gap-3 border-t border-[color:var(--a-gold-line)] pt-4 text-[14px] text-[color:var(--a-text-on-cream-muted)] sm:flex-row sm:justify-between">
                <span>
                  Tổng:{" "}
                  <strong className="font-semibold text-[color:var(--a-text-on-cream)]">
                    {page.total}
                  </strong>{" "}
                  bài
                </span>
                <LessonsPagination
                  page={page.page}
                  totalPages={page.totalPages}
                  basePath="/teacher/lessons"
                />
              </div>
            </>
          )}
        </section>
      }
    />
  );
}
