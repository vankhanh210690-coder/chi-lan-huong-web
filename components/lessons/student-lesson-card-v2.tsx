import Link from "next/link";

import type { LessonForStudent } from "@/lib/lessons/types";

import { labelLessonSkill, skillAccent } from "./format";

interface StudentLessonCardV2Props {
  lesson: LessonForStudent;
  detailHref: string;
}

/**
 * Student lesson card v2 (Codex S2C3.11) — enhanced visual hierarchy.
 *
 * Khác `StudentLessonCard` cũ:
 *  - Program là eyebrow label (chữ nhỏ uppercase phía trên title) → tăng
 *    scannability.
 *  - Title to hơn (18px → 19/20px), font-semibold → font-bold.
 *  - Skill badge dùng màu riêng theo kỹ năng (map từ website palette) → dễ
 *    phân biệt khi scan nhanh.
 *  - Nút "Mở bài giảng" rõ ràng ở cuối, luôn hiển thị (brief yêu cầu
 *    "hành động mở bài rõ ràng"). Toàn thẻ cũng clickable (card wrapper
 *    là `<Link>`), nút chỉ là visual CTA ở trong — tránh nested link.
 *  - Micro-animation: hover translateY(-2px) + shadow lift; respect
 *    prefers-reduced-motion.
 *  - KHÔNG expose `source_url` / `slug` / `created_by` / permission count —
 *    giữ RLS student scope.
 *  - Cảnh báo public_warning giữ nguyên, placement cuối card.
 */
export function StudentLessonCardV2({ lesson, detailHref }: StudentLessonCardV2Props) {
  const skillColor = skillAccent(lesson.skill);
  return (
    <Link
      href={detailHref}
      className="group relative flex h-full flex-col gap-3 rounded-[14px] border border-[color:var(--color-border)] bg-white p-4 text-left shadow-[0_1px_2px_rgba(40,35,49,0.04),0_4px_12px_rgba(105,38,138,0.05)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-200 motion-safe:ease-out motion-safe:hover:-translate-y-[2px] motion-safe:hover:border-[color:var(--color-primary-light)] motion-safe:hover:shadow-[0_2px_4px_rgba(40,35,49,0.06),0_12px_28px_rgba(105,38,138,0.12)]"
    >
      {lesson.program && (
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[color:var(--color-primary)]">
          {lesson.program}
        </p>
      )}

      <h3 className="text-[17px] font-bold leading-snug text-[color:var(--color-text-primary)] sm:text-[18px]">
        {lesson.title}
      </h3>

      {lesson.description && (
        <p className="text-[13.5px] leading-relaxed text-[color:var(--color-text-muted)] line-clamp-3">
          {lesson.description}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold"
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
        {lesson.level && (
          <span className="inline-flex items-center rounded-full border border-[color:var(--color-border)] bg-white px-2.5 py-1 text-[12px] text-[color:var(--color-text-muted)]">
            {lesson.level}
          </span>
        )}
        {lesson.topic && (
          <span
            className="inline-flex items-center rounded-full bg-[color:var(--color-primary-soft)] px-2.5 py-1 text-[12px] text-[color:var(--color-primary)]"
            title={lesson.topic}
          >
            {lesson.topic}
          </span>
        )}
      </div>

      {lesson.is_public_warning && (
        <p className="rounded-md border border-[color:var(--color-brand-gold)]/40 bg-[color:var(--color-brand-gold)]/10 px-3 py-2 text-[11.5px] text-[color:var(--color-brand-gold-ink)]">
          Bài giảng công khai — không chia sẻ đường dẫn ra ngoài lớp.
        </p>
      )}

      <div className="mt-auto flex items-center justify-end pt-1">
        <span
          aria-hidden="true"
          className="inline-flex items-center gap-1 rounded-[10px] bg-[color:var(--color-primary)] px-3 py-1.5 text-[13px] font-semibold text-white motion-safe:transition-[background-color,gap] motion-safe:duration-150 group-hover:gap-2 group-hover:bg-[color:var(--color-primary-hover)]"
        >
          Mở bài giảng
          <span className="motion-safe:transition-transform motion-safe:duration-150 group-hover:translate-x-[2px]">
            →
          </span>
        </span>
      </div>
    </Link>
  );
}
