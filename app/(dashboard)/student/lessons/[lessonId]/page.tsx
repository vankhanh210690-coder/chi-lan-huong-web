import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { labelLessonSkill } from "@/components/lessons/format";
import { OpenLessonButton } from "@/components/lessons/open-lesson-button";
import { getLessonListForStudent, LessonQueryError } from "@/lib/lessons/queries";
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
 *  - KHÔNG dùng `getLessonDetailForManagement` (query đó có `source_url` và
 *    yêu cầu manager guard — sẽ throw denied nếu student gọi).
 *  - Tìm bài trong `getLessonListForStudent` (RLS đã filter theo quyền).
 *  - Nếu không tồn tại trong list → notFound (không phân biệt "không có
 *    quyền" với "không tồn tại" — cùng response cho student).
 *  - `source_url` chỉ cấp qua `OpenLessonButton` → `recordLessonViewAction`.
 */
async function findLessonForStudent(lessonId: string): Promise<LessonForStudent | null> {
  // Duyệt toàn bộ pages (giới hạn thực tế bởi RLS + page size). Ở MVP với
  // vài chục bài, đủ nhanh. Nếu quy mô tăng, sẽ thêm RPC đọc riêng theo id.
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
  const lesson = await findLessonForStudent(lessonId);
  if (!lesson) notFound();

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
          description="Nhấn nút bên dưới để mở bài giảng ở tab mới. Hệ thống sẽ ghi nhận lượt xem."
        />
        <OpenLessonButton
          isPublicWarning={lesson.is_public_warning}
          lessonId={lesson.id}
          action={recordLessonViewAction}
        />
      </Card>

      <Alert tone="info" title="Lưu ý về đường dẫn bài giảng" className="mt-4">
        <p>
          Đường dẫn bài giảng chỉ được cung cấp sau khi hệ thống xác nhận quyền truy cập và ghi nhận
          lượt xem.
        </p>
      </Alert>
    </>
  );
}
