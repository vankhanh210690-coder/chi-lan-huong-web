import type { Metadata } from "next";
import Link from "next/link";

import { AdminIcon } from "@/components/shell/admin-icons";
import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { EmptyState } from "@/components/shell/v3-ui";
import { Alert } from "@/components/ui/alert";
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
 * Student library — layout V2 theo mockup cô Hương Dec-2026, skin V3 (06/12/2026).
 *
 * Header trang V3 trên nền tím (breadcrumb · h1), bên dưới là 2 panel kem.
 * Desktop (≥lg): library pane trái 360px, lesson list phải
 * (panel kem, grid 1-2 cột).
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
    <>
      <AdminPageHeader
        breadcrumb="Bài giảng"
        title="Thư viện bài giảng"
        description="Chọn nhóm học liệu để xem bài giảng giáo viên đã cấp cho em."
      />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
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
          className={`a-panel a-panel--pad min-w-0 flex-1 flex-col max-sm:p-3! ${hasCategoryFilter ? "flex" : "hidden lg:flex"}`}
        >
          {/* Mobile back button — chỉ hiện khi đã chọn category trên mobile */}
          {hasCategoryFilter && (
            <Link
              href={backToLibraryHref}
              className="a-btn a-btn--secondary a-btn--sm mb-3 w-fit lg:hidden"
            >
              <AdminIcon name="chevron-left" size={16} />
              Quay lại thư viện
            </Link>
          )}

          <LessonsFilterBar
            basePath="/student/lessons-v2"
            variant="student"
            defaultSkill={filter.skill}
            defaultSearch={filter.search}
          />
          <div className="mt-4">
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
          </div>

          {loadError && (
            <div className="mt-4">
              <Alert
                tone={loadError.kind === "denied" ? "warning" : "danger"}
                title="Không tải được thư viện"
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
                title="Chưa có bài giảng ở bộ lọc hiện tại"
                description={
                  hasCategoryFilter
                    ? "Chọn nhóm khác hoặc bỏ bộ lọc."
                    : "Em chưa được cấp bài giảng."
                }
              />
            </div>
          )}

          {!loadError && page.items.length > 0 && (
            <>
              <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:gap-4">
                {page.items.map((lesson) => (
                  <li key={lesson.id} className="list-none">
                    <StudentLessonCardV2
                      lesson={lesson}
                      detailHref={`/student/lessons/${lesson.id}`}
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
                  basePath="/student/lessons-v2"
                />
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
