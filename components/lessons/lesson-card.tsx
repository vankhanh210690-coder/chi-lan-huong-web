import Link from "next/link";

import { AdminIcon } from "@/components/shell/admin-icons";
import { StatusPill } from "@/components/shell/v3-ui";
import type { LessonForStudent, LessonListItem } from "@/lib/lessons/types";

import { formatDate, labelLessonSkill, labelLessonStatus } from "./format";

interface ManagementLessonCardProps {
  lesson: LessonListItem;
  detailHref: string;
}

/**
 * Thẻ bài giảng cho vai trò quản lý (giáo viên; admin có biến thể riêng ở
 * `admin/lessons/_components`). Skin V3: thẻ kem viền lavender, pill kỹ
 * năng lavender, pill trạng thái, vạch kem ngăn phần đếm quyền + link
 * "Chi tiết". Hiển thị đủ metadata, đếm quyền, trạng thái. KHÔNG hiển thị
 * `source_url` — đường dẫn nguồn chỉ hiện ở trang chi tiết management.
 */
export function ManagementLessonCard({ lesson, detailHref }: ManagementLessonCardProps) {
  return (
    <article className="flex h-full flex-col gap-3 rounded-[14px] border border-[color:var(--a-border-lav)] bg-[#fffdfa] p-4 text-[color:var(--a-text-on-cream)] shadow-[0_1px_2px_rgba(20,5,40,0.06)] transition-shadow hover:shadow-[0_6px_18px_rgba(20,5,40,0.12)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-[16px] font-semibold leading-snug lg:text-[17px]">
            <Link href={detailHref} className="hover:text-[color:var(--a-plum-500)]">
              {lesson.title}
            </Link>
          </h3>
          <p className="a-muted mt-1 truncate text-[13px]">Slug: {lesson.slug}</p>
        </div>
        <StatusPill tone={lesson.status === "active" ? "ok" : "muted"}>
          {labelLessonStatus(lesson.status)}
        </StatusPill>
      </div>

      {lesson.description && (
        <p className="a-muted line-clamp-2 text-[14px] leading-relaxed">{lesson.description}</p>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] sm:grid-cols-4">
        <div className="min-w-0">
          <dt className="a-muted">Kỹ năng</dt>
          <dd className="mt-0.5">
            <span className="a-pill a-pill--sm">{labelLessonSkill(lesson.skill)}</span>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="a-muted">Trình độ</dt>
          <dd className="mt-0.5 truncate font-semibold">{lesson.level ?? "—"}</dd>
        </div>
        <div className="min-w-0">
          <dt className="a-muted">Giáo trình</dt>
          <dd className="mt-0.5 truncate font-semibold">{lesson.program ?? "—"}</dd>
        </div>
        <div className="min-w-0">
          <dt className="a-muted">Chủ đề</dt>
          <dd className="mt-0.5 truncate font-semibold">{lesson.topic ?? "—"}</dd>
        </div>
      </dl>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[color:var(--a-border-cream)] pt-3 text-[13px]">
        <div className="a-muted flex flex-wrap gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <AdminIcon name="users" size={15} />
            Lớp được cấp:{" "}
            <strong className="font-semibold tabular-nums text-[color:var(--a-text-on-cream)]">
              {lesson.active_class_permission_count}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <AdminIcon name="user" size={15} />
            Học viên cấp riêng:{" "}
            <strong className="font-semibold tabular-nums text-[color:var(--a-text-on-cream)]">
              {lesson.active_user_permission_count}
            </strong>
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="a-muted">Tạo lúc {formatDate(lesson.created_at)}</span>
          <Link
            href={detailHref}
            className="a-link inline-flex items-center gap-1 text-[14px]"
            aria-label={`Chi tiết bài giảng ${lesson.title}`}
          >
            Chi tiết
            <AdminIcon name="arrow-right" size={16} />
          </Link>
        </div>
      </div>
    </article>
  );
}

interface StudentLessonCardProps {
  lesson: LessonForStudent;
  detailHref: string;
}

/**
 * Thẻ bài giảng cho học viên (bản cũ — thư viện hiện dùng
 * `StudentLessonCardV2`). KHÔNG có `source_url`, `slug`, `created_by`,
 * `updated_at`, `archived_at`, `status` (RLS mặc định lọc active), permission
 * count, hay bất kỳ trường quản trị nào — chỉ dữ liệu học tập.
 */
export function StudentLessonCard({ lesson, detailHref }: StudentLessonCardProps) {
  return (
    <article className="flex flex-col gap-3 rounded-[14px] border border-[color:var(--a-border-lav)] bg-[#fffdfa] p-4 text-[color:var(--a-text-on-cream)] shadow-[0_1px_2px_rgba(20,5,40,0.06)]">
      <Link
        href={detailHref}
        className="text-[17px] font-semibold leading-snug hover:text-[color:var(--a-plum-500)]"
      >
        {lesson.title}
      </Link>

      {lesson.description && (
        <p className="a-muted line-clamp-3 text-[14px] leading-relaxed">{lesson.description}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <span className="a-pill a-pill--gold">{labelLessonSkill(lesson.skill)}</span>
        {lesson.level && <span className="a-pill">{lesson.level}</span>}
        {lesson.program && <span className="a-pill">{lesson.program}</span>}
        {lesson.topic && <span className="a-pill">{lesson.topic}</span>}
      </div>

      {lesson.is_public_warning && (
        <p className="rounded-[10px] border border-[color:var(--a-gold-line)] bg-[color:var(--a-gold-soft)]/45 px-3 py-2 text-[12px] text-[color:var(--a-gold-ink)]">
          Bài giảng công khai — không chia sẻ đường dẫn ra ngoài lớp.
        </p>
      )}
    </article>
  );
}
