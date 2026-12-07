import Link from "next/link";

import { AdminIcon } from "@/components/shell/admin-icons";
import type { LessonForStudent } from "@/lib/lessons/types";

import { labelLessonSkill, skillAccent } from "./format";

interface StudentLessonCardV2Props {
  lesson: LessonForStudent;
  detailHref: string;
}

/**
 * Student lesson card v2 (Codex S2C3.11) — skin V3 (kem · viền lavender ·
 * nút mật ong), đặt trong panel kem `a-panel` của thư viện học viên.
 *
 *  - Program là eyebrow label (chữ nhỏ uppercase tím phía trên title) → tăng
 *    scannability.
 *  - Title font-semibold (Be Vietnam Pro — không dùng font-bold).
 *  - Skill badge dùng màu riêng theo kỹ năng (`skillAccent`) → dễ phân biệt
 *    khi scan nhanh; trình độ / chủ đề là pill lavender.
 *  - Nút "Mở bài giảng" màu mật ong ở cuối, luôn hiển thị. Toàn thẻ clickable
 *    (wrapper là `<Link>`), nút chỉ là visual CTA ở trong — tránh nested link.
 *  - Micro-animation: hover translateY(-2px) + shadow lift; chỉ chạy khi
 *    không bật prefers-reduced-motion (`motion-safe:`).
 *  - KHÔNG expose `source_url` / `slug` / `created_by` / permission count —
 *    giữ RLS student scope.
 *  - Cảnh báo public_warning: dải vàng nhạt ở cuối thẻ.
 */
export function StudentLessonCardV2({ lesson, detailHref }: StudentLessonCardV2Props) {
  const skillColor = skillAccent(lesson.skill);
  return (
    <Link
      href={detailHref}
      className="group relative flex h-full flex-col gap-3 rounded-[14px] border border-[color:var(--a-border-lav)] bg-[#fffdfa] p-4 text-left text-[color:var(--a-text-on-cream)] shadow-[0_1px_2px_rgba(20,5,40,0.06)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--a-plum-400)] motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-200 motion-safe:ease-out hover:border-[color:var(--a-lav-300)] hover:shadow-[0_6px_18px_rgba(20,5,40,0.12)] motion-safe:hover:-translate-y-[2px]"
    >
      {lesson.program && (
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[color:var(--a-plum-500)]">
          {lesson.program}
        </p>
      )}

      <h3 className="text-[16px] font-semibold leading-snug text-[color:var(--a-text-on-cream)] group-hover:text-[color:var(--a-plum-500)] lg:text-[17px]">
        {lesson.title}
      </h3>

      {lesson.description && (
        <p className="line-clamp-3 text-[14px] leading-relaxed text-[color:var(--a-text-on-cream-muted)]">
          {lesson.description}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold"
          style={{ backgroundColor: skillColor.bg, color: skillColor.text }}
          aria-label={`Kỹ năng ${labelLessonSkill(lesson.skill)}`}
        >
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: skillColor.text }}
          />
          {labelLessonSkill(lesson.skill)}
        </span>
        {lesson.level && <span className="a-pill a-pill--sm">{lesson.level}</span>}
        {lesson.topic && (
          <span className="a-pill a-pill--sm max-w-full truncate" title={lesson.topic}>
            {lesson.topic}
          </span>
        )}
      </div>

      {lesson.is_public_warning && (
        <p className="flex items-start gap-2 rounded-[10px] border border-[color:var(--a-gold-line)] bg-[color:var(--a-gold-soft)]/45 px-3 py-2 text-[12px] leading-snug text-[color:var(--a-gold-ink)]">
          <AdminIcon name="info" size={15} className="mt-px shrink-0" />
          <span>Bài giảng công khai — không chia sẻ đường dẫn ra ngoài lớp.</span>
        </p>
      )}

      <div className="mt-auto flex items-center justify-end border-t border-[color:var(--a-border-cream)] pt-3">
        <span
          aria-hidden="true"
          className="a-btn a-btn--primary a-btn--sm motion-safe:transition-[background-color,gap] motion-safe:duration-150 group-hover:gap-3 group-hover:bg-[color:var(--a-gold-light)]"
        >
          Mở bài giảng
          <AdminIcon
            name="arrow-right"
            size={16}
            className="motion-safe:transition-transform motion-safe:duration-150 group-hover:translate-x-[2px]"
          />
        </span>
      </div>
    </Link>
  );
}
