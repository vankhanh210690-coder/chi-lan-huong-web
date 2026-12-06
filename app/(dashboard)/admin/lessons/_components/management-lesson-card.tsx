/**
 * Thẻ bài giảng quản lý — biến thể ADMIN V3 (mockup Thư viện bài giảng
 * 06/12/2026): bìa sách tím bên trái + tiêu đề, kỹ năng, chương trình/trình
 * độ, trạng thái, số lớp/học viên được cấp, link "Chi tiết".
 *
 * Giữ cùng tên + props với `components/lessons/lesson-card` →
 * `ManagementLessonCard` (contract quản lý: dữ liệu `LessonListItem`, đếm
 * quyền, link trang chi tiết CRUD/archive). Bản dùng chung vẫn phục vụ
 * teacher — không đổi giao diện của role đó.
 *
 * KHÔNG hiển thị `source_url` (chỉ có ở trang chi tiết management).
 */

import Link from "next/link";

import { AdminIcon } from "@/components/shell/admin-icons";
import { labelLessonSkill, labelLessonStatus } from "@/components/lessons/format";
import type { LessonListItem } from "@/lib/lessons/types";

import { LessonCover } from "./lesson-cover";

interface ManagementLessonCardProps {
  lesson: LessonListItem;
  detailHref: string;
}

export function ManagementLessonCard({ lesson, detailHref }: ManagementLessonCardProps) {
  // "CEFR A2" + level "A2" → chỉ hiện "CEFR A2" (tránh lặp).
  const showLevel =
    !!lesson.level && !(lesson.program ?? "").toLowerCase().includes(lesson.level.toLowerCase());
  const programLine = [lesson.program, showLevel ? lesson.level : null].filter(Boolean).join(" · ");
  const isActive = lesson.status === "active";
  const classes = lesson.active_class_permission_count;
  const students = lesson.active_user_permission_count;

  return (
    <article className="flex h-full gap-3.5 rounded-[14px] border border-[color:var(--a-border-lav)] bg-[#fffdfa] p-3 shadow-[0_1px_2px_rgba(20,5,40,0.06)] transition-shadow hover:shadow-[0_6px_18px_rgba(20,5,40,0.12)] lg:gap-4">
      <LessonCover title={lesson.title} skill={lesson.skill} />

      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="line-clamp-2 text-[16px] font-semibold leading-snug text-[color:var(--a-text-on-cream)] lg:text-[17px]">
          <Link href={detailHref} className="hover:text-[color:var(--a-plum-500)]">
            {lesson.title}
          </Link>
        </h3>

        <div className="mt-1.5">
          <span className="a-pill px-2.5! py-0.5!">{labelLessonSkill(lesson.skill)}</span>
        </div>

        <ul className="mt-2 flex flex-col gap-1 text-[13px] text-[color:var(--a-text-on-cream)]">
          <li className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-[color:var(--a-text-on-cream-muted)]">
              <AdminIcon name="layers" size={15} />
            </span>
            <span className="sr-only">Chương trình, trình độ: </span>
            <span className="truncate">{programLine || "Chưa phân loại"}</span>
          </li>
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="mx-[3px] inline-block size-[9px] shrink-0 rounded-full"
              style={{ background: isActive ? "var(--a-ok)" : "var(--a-muted)" }}
            />
            <span className="sr-only">Trạng thái: </span>
            <span>{labelLessonStatus(lesson.status)}</span>
          </li>
          <li
            className="flex min-w-0 items-center gap-2"
            title={`${classes} lớp được cấp · ${students} học viên cấp riêng`}
          >
            <span className="shrink-0 text-[color:var(--a-text-on-cream-muted)]">
              <AdminIcon name="users" size={15} />
            </span>
            <span className="truncate">
              <span className="tabular-nums">{classes}</span> lớp ·{" "}
              <span className="tabular-nums">{students}</span> học viên riêng
            </span>
          </li>
        </ul>

        <div className="mt-auto flex justify-end pt-2">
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
