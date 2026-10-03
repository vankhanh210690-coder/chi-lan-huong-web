import type { Metadata } from "next";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ManagementLessonCard } from "@/components/lessons/lesson-card";
import { LessonsFilterBar } from "@/components/lessons/lessons-filter-bar";
import { LessonsPagination } from "@/components/lessons/pagination";
import {
  getLessonListForManagement,
  LessonQueryError,
  normalizeLessonFilter,
} from "@/lib/lessons/queries";

export const metadata: Metadata = {
  title: "Quản lý bài giảng",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{
    status?: string;
    skill?: string;
    search?: string;
    page?: string;
    page_size?: string;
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

  return (
    <>
      <PageHeader
        title="Quản lý bài giảng"
        description="Tạo, sửa, cấp quyền và lưu trữ bài giảng cho lớp và học viên."
        actions={
          <Link href="/admin/lessons/new">
            <Button variant="primary" size="md">
              + Tạo bài giảng
            </Button>
          </Link>
        }
      />

      <LessonsFilterBar
        basePath="/admin/lessons"
        variant="management"
        defaultStatus={filter.status}
        defaultSkill={filter.skill}
        defaultSearch={filter.search}
      />

      {loadError && (
        <Alert
          tone={loadError.kind === "denied" ? "warning" : "danger"}
          title="Không tải được danh sách"
          className="mt-4"
        >
          <p>{loadError.message}</p>
        </Alert>
      )}

      {!loadError && page.items.length === 0 && (
        <div className="mt-6">
          <EmptyState
            title="Chưa có bài giảng nào khớp bộ lọc"
            description="Bấm nút &ldquo;Tạo bài giảng&rdquo; ở góc trên bên phải để bắt đầu."
          />
        </div>
      )}

      {!loadError && page.items.length > 0 && (
        <>
          <ul className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {page.items.map((lesson) => (
              <li key={lesson.id} className="list-none">
                <ManagementLessonCard lesson={lesson} detailHref={`/admin/lessons/${lesson.id}`} />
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
              basePath="/admin/lessons"
            />
          </div>
        </>
      )}
    </>
  );
}
