import type { Metadata } from "next";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ManagementLessonCard } from "@/components/lessons/lesson-card";
import { LessonsFilterBar } from "@/components/lessons/lessons-filter-bar";
import { LessonsPagination } from "@/components/lessons/pagination";
import { CategoryCard } from "@/components/library/category-card";
import { CategoryGroup } from "@/components/library/category-group";
import { LibraryHero } from "@/components/library/library-hero";
import { LibraryShell } from "@/components/library/library-shell";
import { StatsBar } from "@/components/library/stats-bar";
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
 * Teacher Lessons — Shared Library UI (Codex S2C3.10 vòng 2).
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
    <>
      <LibraryShell
        hero={<LibraryHero />}
        categories={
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
        }
        stats={
          <StatsBar
            totalResources={library.stats.total_resources}
            teacherOnly={library.stats.teacher_only}
            totalLinks={library.stats.total_links}
          />
        }
      />

      <section className="mt-6 flex flex-col gap-4" aria-label="Quản lý bài giảng">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[18px] font-semibold text-[color:var(--color-text-primary)]">
            Bài giảng do em tạo
          </h2>
          <Link href="/teacher/lessons/new">
            <Button variant="primary" size="md">
              + Tạo bài giảng
            </Button>
          </Link>
        </div>

        <LessonsFilterBar
          basePath="/teacher/lessons"
          variant="management"
          defaultStatus={filter.status}
          defaultSkill={filter.skill}
          defaultSearch={filter.search}
        />

        {loadError && (
          <Alert
            tone={loadError.kind === "denied" ? "warning" : "danger"}
            title="Không tải được danh sách"
          >
            <p>{loadError.message}</p>
          </Alert>
        )}

        {!loadError && page.items.length === 0 && (
          <EmptyState
            title="Chưa có bài giảng nào"
            description='Bấm nút "+ Tạo bài giảng" để thêm bài đầu tiên.'
          />
        )}

        {!loadError && page.items.length > 0 && (
          <>
            <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {page.items.map((lesson) => (
                <li key={lesson.id} className="list-none">
                  <ManagementLessonCard
                    lesson={lesson}
                    detailHref={`/teacher/lessons/${lesson.id}`}
                  />
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between text-[14px] text-[color:var(--color-text-muted)]">
              <span>
                Tổng:{" "}
                <strong className="text-[color:var(--color-text-primary)]">{page.total}</strong> bài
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
    </>
  );
}
