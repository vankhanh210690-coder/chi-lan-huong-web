import type { Metadata } from "next";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { LessonKindChipStrip } from "@/components/lessons/lesson-kind-chip-strip";
import { LessonsFilterBar } from "@/components/lessons/lessons-filter-bar";
import { LessonsPagination } from "@/components/lessons/pagination";
import { StudentLessonCardV2 } from "@/components/lessons/student-lesson-card-v2";
import { LibrarySidebarPane } from "@/components/library/library-sidebar-pane";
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
 * Student library — layout V2 theo mockup cô Hương Dec-2026.
 *
 * Desktop (≥lg): library pane trái 360px, lesson list phải (grid 1-2 cột).
 * Mobile (<lg):
 *  - KHÔNG drawer. Khi mở trang (không có ?category=) → hiển thị library pane
 *    full-width, lesson list ẨN.
 *  - Khi chọn 1 category (?category=xxx) → ẨN library pane, hiện lesson list
 *    + "Quay lại thư viện" button ở trên cùng để clear category.
 *  - Toàn cục scroll tự nhiên (không fixed height).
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
  const hasCategoryFilter = Boolean(sp.category && sp.category.trim().length > 0);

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
  const studentCategories = library.categories.filter((c) => c.group !== "giao-vien");

  // Preserve các query khi chuyển qua lại giữa library và lesson list.
  const preservedQuery = {
    skill: sp.skill,
    search: sp.search,
    kind: sp.kind,
    page_size: sp.page_size,
  };

  // Build "clear category" href để quay lại thư viện (mobile)
  const backToLibrarySp = new URLSearchParams();
  for (const [key, value] of Object.entries(preservedQuery)) {
    if (value !== undefined && value !== "") backToLibrarySp.set(key, value);
  }
  const backToLibraryHref = `/student/lessons-v2${backToLibrarySp.toString() ? `?${backToLibrarySp.toString()}` : ""}`;

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      {/* Library pane — luôn hiện desktop, ẩn trên mobile khi đã chọn category */}
      <div
        className={`w-full shrink-0 lg:w-[360px] ${hasCategoryFilter ? "hidden lg:block" : "block"}`}
      >
        <LibrarySidebarPane
          basePath="/student/lessons-v2"
          categories={studentCategories}
          stats={library.stats}
          currentCategoryToken={sp.category}
          queryToPreserve={preservedQuery}
        />
      </div>

      {/* Lesson list — ẩn trên mobile khi chưa chọn category, luôn hiện desktop */}
      <section
        aria-label="Bài giảng"
        className={`flex min-w-0 flex-1 flex-col gap-4 ${hasCategoryFilter ? "block" : "hidden lg:flex"}`}
      >
        {/* Mobile back button — chỉ hiện khi đã chọn category trên mobile */}
        {hasCategoryFilter && (
          <Link
            href={backToLibraryHref}
            className="inline-flex min-h-[40px] w-fit items-center gap-2 rounded-full bg-[color:var(--color-primary-soft)] px-4 py-2 text-[14px] font-semibold text-[color:var(--color-brand-navy)] hover:bg-[color:var(--color-primary-soft)]/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] lg:hidden"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
              <path
                d="M12.5 5l-5 5 5 5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Quay lại thư viện
          </Link>
        )}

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
            description={
              hasCategoryFilter ? "Chọn nhóm khác hoặc bỏ bộ lọc." : "Em chưa được cấp bài giảng."
            }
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
