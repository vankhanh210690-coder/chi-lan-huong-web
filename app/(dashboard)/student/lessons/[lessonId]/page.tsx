import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { labelLessonSkill } from "@/components/lessons/format";
import { OpenLessonButton } from "@/components/lessons/open-lesson-button";
import { getSessionContext } from "@/lib/auth/session-context";
import {
  getLessonDetailForManagement,
  getLessonListForStudent,
  LessonQueryError,
} from "@/lib/lessons/queries";
import type { LessonForStudent } from "@/lib/lessons/types";

import { recordLessonViewAction } from "../actions";

export const metadata: Metadata = {
  title: "Bài giảng",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ lessonId: string }>;
}

/**
 * Chi tiết bài giảng cho học viên.
 *
 * Bảo mật:
 *  - Student path: dùng `getLessonListForStudent` (RLS filter) + `recordLessonViewAction`
 *    (ghi audit lượt xem trước khi trả source_url).
 *  - Admin preview path (S2C3.12): nếu actual role = admin (đang preview không
 *    gian học viên), dùng `getLessonDetailForManagement` để lấy source_url
 *    trực tiếp + render link mở tab mới KHÔNG ghi audit. Admin thấy cảnh báo
 *    rõ "chế độ admin — không ghi lượt xem".
 */
async function findLessonForStudent(lessonId: string): Promise<LessonForStudent | null> {
  let page = 1;
  const pageSize = 50;
  for (let i = 0; i < 10; i += 1) {
    try {
      const result = await getLessonListForStudent({
        status: "all",
        skill: "all",
        search: "",
        page,
        pageSize,
        category: { kind: "none" },
        kind: "all",
      });
      const found = result.items.find((l) => l.id === lessonId);
      if (found) return found;
      if (result.page >= result.totalPages) return null;
      page += 1;
    } catch (err) {
      if (err instanceof LessonQueryError && err.kind === "denied") return null;
      throw err;
    }
  }
  return null;
}

export default async function StudentLessonDetailPage({ params }: PageProps) {
  const { lessonId } = await params;
  const session = await getSessionContext();
  const actualRole = session.status === "active" ? session.role : null;
  const isAdminPreview = actualRole === "admin";

  // Fetch lesson:
  //  - Student: qua getLessonListForStudent (RLS filter + không có source_url)
  //  - Admin preview: qua getLessonDetailForManagement (RPC manager, có source_url)
  let lesson: LessonForStudent | null = null;
  let adminSourceUrl: string | null = null;
  let adminTitle: string | null = null;

  if (isAdminPreview) {
    const row = await getLessonDetailForManagement(lessonId);
    if (!row) notFound();
    adminSourceUrl = row.source_url;
    adminTitle = row.title;
    // Map management row sang shape LessonForStudent để render card thông tin.
    lesson = {
      id: row.id,
      title: row.title,
      description: row.description,
      program: row.program,
      level: row.level,
      skill: row.skill,
      topic: row.topic,
      is_public_warning: row.is_public_warning,
      created_at: row.created_at,
    };
  } else {
    lesson = await findLessonForStudent(lessonId);
    if (!lesson) notFound();
  }

  return (
    <>
      <PageHeader title={lesson.title} description={labelLessonSkill(lesson.skill)} />

      <Card className="mt-4">
        <CardHeader title="Thông tin bài giảng" />
        <div className="flex flex-wrap gap-2">
          <StatusBadge tone="info">{labelLessonSkill(lesson.skill)}</StatusBadge>
          {lesson.level && <StatusBadge tone="neutral">{lesson.level}</StatusBadge>}
          {lesson.program && <StatusBadge tone="neutral">{lesson.program}</StatusBadge>}
          {lesson.topic && <StatusBadge tone="neutral">{lesson.topic}</StatusBadge>}
        </div>

        {lesson.description && (
          <div className="mt-4">
            <h3 className="text-[14px] font-semibold text-[color:var(--color-text-muted)]">
              Mô tả
            </h3>
            <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed text-[color:var(--color-text-primary)]">
              {lesson.description}
            </p>
          </div>
        )}
      </Card>

      <Card className="mt-4">
        <CardHeader
          title="Mở bài giảng"
          description={
            isAdminPreview
              ? "Chế độ xem admin — URL mở trực tiếp, không ghi audit lượt xem."
              : "Nhấn nút bên dưới để mở bài giảng ở tab mới. Hệ thống sẽ ghi nhận lượt xem."
          }
        />
        {isAdminPreview && adminSourceUrl ? (
          <AdminOpenLessonLink
            sourceUrl={adminSourceUrl}
            title={adminTitle ?? lesson.title}
            isPublicWarning={lesson.is_public_warning}
          />
        ) : (
          <OpenLessonButton
            isPublicWarning={lesson.is_public_warning}
            lessonId={lesson.id}
            action={recordLessonViewAction}
          />
        )}
      </Card>

      <Alert
        tone={isAdminPreview ? "warning" : "info"}
        title={isAdminPreview ? "Đang xem với quyền quản trị" : "Lưu ý về đường dẫn bài giảng"}
        className="mt-4"
      >
        <p>
          {isAdminPreview
            ? "Admin bypass audit trail để kiểm tra giao diện. Học viên thật mở bài sẽ ghi lượt xem đầy đủ."
            : "Đường dẫn bài giảng chỉ được cung cấp sau khi hệ thống xác nhận quyền truy cập và ghi nhận lượt xem."}
        </p>
      </Alert>
    </>
  );
}

/**
 * Render link trực tiếp cho admin preview — không gọi server action
 * `record_lesson_view` (RPC đó chỉ cho student). Admin đã có source_url từ
 * `getLessonDetailForManagement` (RLS allow admin).
 */
function AdminOpenLessonLink({
  sourceUrl,
  title,
  isPublicWarning,
}: {
  sourceUrl: string;
  title: string;
  isPublicWarning: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <a
        href={sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[48px] items-center justify-center rounded-[10px] bg-[color:var(--color-brand-navy)] px-6 text-[17px] font-medium text-white hover:bg-[color:var(--color-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]"
      >
        Mở bài giảng ({title}) ↗
      </a>
      {isPublicWarning && (
        <p className="text-[13px] text-[color:var(--color-text-muted)]">
          Bài giảng là link công khai.
        </p>
      )}
      <p className="text-[12px] text-[color:var(--color-text-muted)]">
        URL: <code className="break-all">{sourceUrl}</code>
      </p>
    </div>
  );
}
