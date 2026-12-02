import type { Metadata } from "next";

import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { LessonKindChipStrip } from "@/components/lessons/lesson-kind-chip-strip";
import { LessonsFilterBar } from "@/components/lessons/lessons-filter-bar";
import { LessonsPagination } from "@/components/lessons/pagination";
import { StudentLessonCardV2 } from "@/components/lessons/student-lesson-card-v2";
import { LibrarySidebarDrawer } from "@/components/library/library-sidebar-drawer";
import {
  getLessonListForStudent,
  LessonQueryError,
  normalizeLessonFilter,
} from "@/lib/lessons/queries";
import { getLibraryViewForCurrentUser } from "@/lib/library/queries";

export const metadata: Metadata = {
  title: "Thư viện bài giảng · V2",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{
    skill?: string;
    search?: string;
    page?: string;
    page_size?: string;
    category?: string;
    kind?: string;
  }>;
}

/**
 * Student library — layout V2 (sidebar tím theo mockup Dec-2026).
 *
 * Khác `/student/lessons` cũ:
 *  - Thay `CategoryChipStrip` ngang bằng `LibrarySidebarPane` dọc bên trái.
 *  - Desktop grid 2 cột: sidebar 340px · lesson cards flex-1.
 *  - Mobile: sidebar stack trên cùng, lessons dưới.
 *  - Giữ nguyên data layer + RLS + filter logic.
 */
export default async function StudentLessonsV2Page({ searchParams }: PageProps) {
  const sp = await searchParams;
  const filter = normalizeLessonFilter({
    skill: sp.skill,
    search: sp.search,
    page: sp.page,
    page_size: sp.page_size,
    category: sp.category,
    kind: sp.kind,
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

  // Student scope — ẩn category group 'giao-vien' (chỉ admin/teacher dùng).
  const studentCategories = library.categories.filter((c) => c.group !== "giao-vien");

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      {/* Sidebar — drawer trên mobile, fixed left trên desktop */}
      <div className="w-full shrink-0 lg:w-[340px]">
        <LibrarySidebarDrawer
          basePath="/student/lessons-v2"
          categories={studentCategories}
          stats={library.stats}
          currentCategoryToken={sp.category}
          queryToPreserve={{
            skill: sp.skill,
            search: sp.search,
            kind: sp.kind,
            page_size: sp.page_size,
          }}
        />
      </div>

      {/* Main content */}
      <section aria-label="Bài giảng" className="flex min-w-0 flex-1 flex-col gap-4">
        <LessonsFilterBar
          basePath="/student/lessons-v2"
          variant="student"
          defaultSkill={filter.skill}
          defaultSearch={filter.search}
        />
        <LessonKindChipStrip
          basePath="/student/lessons-v2"
          current={filter.kind}
          queryToPreserve={{
            skill: sp.skill,
            search: sp.search,
            category: sp.category,
            page_size: sp.page_size,
          }}
        />

        {loadError && (
          <Alert
            tone={loadError.kind === "denied" ? "warning" : "danger"}
            title="Không tải được thư viện"
          >
            <p>{loadError.message}</p>
          </Alert>
        )}

        {!loadError && page.items.length === 0 && (
          <EmptyState
            title="Chưa có bài giảng ở bộ lọc hiện tại"
            description="Chọn nhóm khác ở sidebar hoặc bỏ bộ lọc."
          />
        )}

        {!loadError && page.items.length > 0 && (
          <>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-2">
              {page.items.map((lesson) => (
                <li key={lesson.id} className="list-none">
                  <StudentLessonCardV2
                    lesson={lesson}
                    detailHref={`/student/lessons/${lesson.id}`}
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
                basePath="/student/lessons-v2"
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
