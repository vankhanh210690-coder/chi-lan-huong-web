/**
 * "Bìa sách" tím cho thẻ bài giảng admin (mockup Thư viện bài giảng
 * 06/12/2026). Dựng hoàn toàn bằng CSS gradient + SVG nét — không dùng ảnh.
 * Thuần trang trí: tiêu đề thật nằm ở cột thông tin bên cạnh nên toàn bộ
 * bìa `aria-hidden`.
 */

import type { LessonSkill } from "@/lib/lessons/types";

export function LessonCover({ title, skill }: { title: string; skill: LessonSkill }) {
  return (
    <div
      aria-hidden="true"
      className="relative flex h-[124px] w-[90px] shrink-0 flex-col overflow-hidden rounded-l-[4px] rounded-r-[10px] px-2.5 pb-2 pt-3 text-center shadow-[0_6px_14px_rgba(37,10,61,0.35)] lg:h-[148px] lg:w-[106px]"
      style={{
        background:
          "radial-gradient(120% 70% at 85% 0%, rgba(178,120,226,0.45) 0%, rgba(178,120,226,0) 60%), linear-gradient(160deg, #6a2a99 0%, #4a1a6e 48%, #2d0d49 100%)",
      }}
    >
      {/* Gáy sách: dải tối + vạch sáng mảnh */}
      <span className="pointer-events-none absolute inset-y-0 left-0 w-[7px] bg-gradient-to-r from-black/35 to-transparent" />
      <span className="pointer-events-none absolute inset-y-0 left-[7px] w-px bg-white/15" />

      <span className="relative line-clamp-3 font-[family-name:var(--font-serif)] text-[12.5px] font-semibold leading-[1.2] text-[#f8ecdb] lg:text-[14px]">
        {title}
      </span>

      <span className="relative mt-auto flex justify-center pb-3 text-[#f2cd80] lg:pb-4">
        <SkillGlyph skill={skill} />
      </span>

      {/* Sóng lụa vàng ở chân bìa */}
      <svg
        viewBox="0 0 106 40"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[30px] w-full lg:h-[36px]"
        fill="none"
        focusable="false"
      >
        <path
          d="M0 26 C 22 12, 44 34, 66 22 S 98 14, 106 20"
          stroke="#e8b85f"
          strokeOpacity="0.75"
          strokeWidth="1.2"
        />
        <path
          d="M0 33 C 26 20, 50 40, 72 29 S 100 24, 106 28"
          stroke="#e8b85f"
          strokeOpacity="0.45"
          strokeWidth="1"
        />
        <path
          d="M0 40 L0 36 C 30 26, 56 42, 80 34 S 104 32, 106 34 L106 40 Z"
          fill="#1c0630"
          fillOpacity="0.35"
        />
      </svg>
    </div>
  );
}

/** Icon nét theo kỹ năng: Đọc = sách mở, Viết = bút trên giấy, Từ vựng = thẻ "Aa", Ngữ pháp = laptop, Nghe = tai nghe. */
function SkillGlyph({ skill }: { skill: LessonSkill }) {
  return (
    <svg
      viewBox="0 0 48 40"
      width={44}
      height={36}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
    >
      {skill === "reading" && (
        <>
          <path d="M24 10c-5-3.5-11-4.5-18-3.5v24c7-1 13 0 18 3.5 5-3.5 11-4.5 18-3.5v-24c-7-1-13 0-18 3.5z" />
          <path d="M24 10v24" />
          <path d="M10 13.5c3.5-.4 6.5 0 9.5 1.3M10 18.5c3.5-.4 6.5 0 9.5 1.3M10 23.5c3.5-.4 6.5 0 9.5 1.3M28.5 14.8c3-1.3 6-1.7 9.5-1.3M28.5 19.8c3-1.3 6-1.7 9.5-1.3M28.5 24.8c3-1.3 6-1.7 9.5-1.3" />
        </>
      )}
      {skill === "writing" && (
        <>
          <path d="M7 8h22v26H7z" />
          <path d="M11 15h12M11 20h10M11 25h7" />
          <path d="M40 6l3 3-14 15-4.5 1.5L26 21z" />
          <path d="M37.5 8.5l3 3" />
        </>
      )}
      {skill === "vocabulary" && (
        <>
          <rect x="12" y="5" width="26" height="28" rx="3" />
          <path d="M8 10v24a3 3 0 0 0 3 3h22" />
          <path d="M17.5 25l4.5-12 4.5 12M19 21.5h6" />
          <path d="M30 20.5a2.6 2.6 0 1 0 0 .1M32.6 18v7" />
        </>
      )}
      {skill === "grammar" && (
        <>
          <rect x="9" y="7" width="30" height="20" rx="2" />
          <path d="M4 32h40l-3-5H7z" />
          <path d="M14 13h12M14 18h20M14 23h8" />
        </>
      )}
      {skill === "listening" && (
        <>
          <path d="M9 26v-4a15 15 0 0 1 30 0v4" />
          <rect x="6" y="24" width="8" height="12" rx="3" />
          <rect x="34" y="24" width="8" height="12" rx="3" />
        </>
      )}
    </svg>
  );
}
