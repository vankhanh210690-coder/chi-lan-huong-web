import type { Metadata } from "next";

import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StudentLessonCard } from "@/components/lessons/lesson-card";
import { LessonsFilterBar } from "@/components/lessons/lessons-filter-bar";
import { LessonsPagination } from "@/components/lessons/pagination";
import {
  getLessonListForStudent,
  LessonQueryError,
  normalizeLessonFilter,
} from "@/lib/lessons/queries";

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
  }>;
}

export default async function StudentLessonsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const filter = normalizeLessonFilter({
    // Học viên không có status filter — RLS mặc định lọc active.
    skill: sp.skill,
    search: sp.search,
    page: sp.page,
    page_size: sp.page_size,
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

  return (
    <>
      <PageHeader
        title="Thư viện bài giảng"
        description="Những bài giảng em được cấp quyền xem. Bấm vào từng bài để mở."
      />

      <LessonsFilterBar
        basePath="/student/lessons"
        variant="student"
        defaultSkill={filter.skill}
        defaultSearch={filter.search}
      />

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
