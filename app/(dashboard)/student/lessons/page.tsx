import type { Metadata } from "next";

import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { StudentLessonCard } from "@/components/lessons/lesson-card";
import { LessonsFilterBar } from "@/components/lessons/lessons-filter-bar";
import { LessonsPagination } from "@/components/lessons/pagination";
import { CategoryCard } from "@/components/library/category-card";
import { CategoryGroup } from "@/components/library/category-group";
import { LibraryHero } from "@/components/library/library-hero";
import { LibraryShell } from "@/components/library/library-shell";
import { StatsBar } from "@/components/library/stats-bar";
import {
  getLessonListForStudent,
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
    skill?: string;
    search?: string;
    page?: string;
    page_size?: string;
    category?: string;
  }>;
}

export default async function StudentLessonsPage({ searchParams }: PageProps) {
  const sp = await searchParams;

  // Vòng 5: raw URL token → parser discriminated union. Không slug lookup.
  const filter = normalizeLessonFilter({
    // Học viên không có status filter — RLS mặc định lọc active.
    skill: sp.skill,
    search: sp.search,
    page: sp.page,
    page_size: sp.page_size,
    category: sp.category,
  });

  let page;
  let loadError: { kind: string; message: string } | null = null;
  try {
    page = await getLessonListForStudent(filter);
  } catch (err) {
    if (err instanceof LessonQueryError) {
      loadError = { kind: err.kind, message: err.message };
    } else {
      loadError = { kind: "error", message: "Không tải được thư viện bài giảng." };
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
                        href={buildCategoryHref("/student/lessons", cat.code, {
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

      <div className="mt-6 flex flex-col gap-4">
        <LessonsFilterBar
          basePath="/student/lessons"
          variant="student"
          defaultSkill={filter.skill}
          defaultSearch={filter.search}
        />
      </div>

      {loadError && (
        <Alert
          tone={loadError.kind === "denied" ? "warning" : "danger"}
          title="Không tải được thư viện"
          className="mt-4"
        >
          <p>{loadError.message}</p>
        </Alert>
      )}

      {!loadError && page.items.length === 0 && (
        <div className="mt-6">
          <EmptyState
            title="Em chưa được cấp bài giảng nào"
            description="Liên hệ giáo viên để được cấp quyền xem bài giảng."
          />
        </div>
      )}

      {!loadError && page.items.length > 0 && (
        <>
          <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {page.items.map((lesson) => (
              <li key={lesson.id} className="list-none">
                <StudentLessonCard lesson={lesson} detailHref={`/student/lessons/${lesson.id}`} />
              </li>
            ))}
          </ul>

          <div className="mt-6 flex items-center justify-between text-[14px] text-[color:var(--color-text-muted)]">
            <span>
              Tổng: <strong className="text-[color:var(--color-text-primary)]">{page.total}</strong>{" "}
              bài
            </span>
            <LessonsPagination
              page={page.page}
              totalPages={page.totalPages}
              basePath="/student/lessons"
            />
          </div>
        </>
      )}
    </>
  );
}
