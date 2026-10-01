import Link from "next/link";

import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import type { LessonForStudent, LessonListItem } from "@/lib/lessons/types";

import { formatDate, labelLessonSkill, labelLessonStatus, toneForLessonStatus } from "./format";

interface ManagementLessonCardProps {
  lesson: LessonListItem;
  detailHref: string;
}

/**
 * Thẻ bài giảng cho vai trò quản lý (admin/teacher). Hiển thị đủ metadata,
 * đếm quyền, trạng thái. KHÔNG hiển thị `source_url` — đường dẫn nguồn chỉ
 * hiện ở trang chi tiết management (chưa lộ ra list).
 */
export function ManagementLessonCard({ lesson, detailHref }: ManagementLessonCardProps) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Link
            href={detailHref}
            className="block text-[18px] font-semibold text-[color:var(--color-text-primary)] hover:text-[color:var(--color-primary)]"
          >
            {lesson.title}
          </Link>
          <p className="mt-1 text-[13px] text-[color:var(--color-text-muted)]">
            Slug: {lesson.slug}
          </p>
        </div>
        <StatusBadge tone={toneForLessonStatus(lesson.status)}>
          {labelLessonStatus(lesson.status)}
        </StatusBadge>
      </div>

      {lesson.description && (
        <p className="text-[14px] leading-relaxed text-[color:var(--color-text-primary)] line-clamp-2">
          {lesson.description}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] sm:grid-cols-4">
        <div>
          <dt className="text-[color:var(--color-text-muted)]">Kỹ năng</dt>
          <dd className="font-medium">{labelLessonSkill(lesson.skill)}</dd>
        </div>
        <div>
          <dt className="text-[color:var(--color-text-muted)]">Trình độ</dt>
          <dd className="font-medium">{lesson.level ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[color:var(--color-text-muted)]">Giáo trình</dt>
          <dd className="font-medium">{lesson.program ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[color:var(--color-text-muted)]">Chủ đề</dt>
          <dd className="font-medium">{lesson.topic ?? "—"}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[color:var(--color-border)] pt-3 text-[13px]">
        <div className="flex flex-wrap gap-4 text-[color:var(--color-text-muted)]">
          <span>
            Lớp được cấp:{" "}
            <strong className="text-[color:var(--color-text-primary)]">
              {lesson.active_class_permission_count}
            </strong>
          </span>
          <span>
            Học viên cấp riêng:{" "}
            <strong className="text-[color:var(--color-text-primary)]">
              {lesson.active_user_permission_count}
            </strong>
          </span>
        </div>
        <span className="text-[color:var(--color-text-muted)]">
          Tạo lúc {formatDate(lesson.created_at)}
        </span>
      </div>
    </Card>
  );
}

interface StudentLessonCardProps {
  lesson: LessonForStudent;
  detailHref: string;
}

/**
 * Thẻ bài giảng cho học viên. KHÔNG có `source_url`, `slug`, `created_by`,
 * `updated_at`, `archived_at`, `status` (RLS mặc định lọc active), permission
 * count, hay bất kỳ trường quản trị nào — chỉ dữ liệu học tập.
 */
export function StudentLessonCard({ lesson, detailHref }: StudentLessonCardProps) {
  return (
    <Card className="flex flex-col gap-3">
      <Link
        href={detailHref}
        className="text-[17px] font-semibold text-[color:var(--color-text-primary)] hover:text-[color:var(--color-primary)]"
      >
        {lesson.title}
      </Link>

      {lesson.description && (
        <p className="text-[14px] leading-relaxed text-[color:var(--color-text-primary)] line-clamp-3">
          {lesson.description}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <StatusBadge tone="info">{labelLessonSkill(lesson.skill)}</StatusBadge>
        {lesson.level && <StatusBadge tone="neutral">{lesson.level}</StatusBadge>}
        {lesson.program && <StatusBadge tone="neutral">{lesson.program}</StatusBadge>}
        {lesson.topic && <StatusBadge tone="neutral">{lesson.topic}</StatusBadge>}
      </div>

      {lesson.is_public_warning && (
        <p className="rounded-md bg-[color:var(--color-primary-soft)] px-3 py-2 text-[12px] text-[color:var(--color-text-muted)]">
          Bài giảng công khai — không chia sẻ đường dẫn ra ngoài lớp.
        </p>
      )}
    </Card>
  );
}
