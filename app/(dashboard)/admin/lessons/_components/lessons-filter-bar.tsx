"use client";

/**
 * Thanh lọc bài giảng — biến thể ADMIN V3 (ô tìm có kính lúp + 2 select
 * "Kỹ năng: …" / "Trạng thái: …" theo mockup 06/12/2026).
 *
 * Cùng tên + props + hành vi URL với `components/lessons/lessons-filter-bar`
 * (bản dùng chung vẫn phục vụ teacher/student, không đổi giao diện):
 *  - `status` / `skill` = "all" → xoá param; `search` rỗng → xoá param.
 *  - Mọi thay đổi xoá `page` (về trang 1); giữ nguyên `category`, `page_size`.
 *  - Tìm kiếm debounce 300ms.
 */

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { AdminIcon } from "@/components/shell/admin-icons";
import { labelLessonSkill } from "@/components/lessons/format";
import { LESSON_SKILLS, type LessonListFilter } from "@/lib/lessons/types";

interface LessonsFilterBarProps {
  basePath: string;
  variant: "management" | "student";
  defaultStatus?: LessonListFilter["status"];
  defaultSkill: LessonListFilter["skill"];
  defaultSearch: string;
}

export function LessonsFilterBar({
  basePath,
  variant,
  defaultStatus = "all",
  defaultSkill,
  defaultSearch,
}: LessonsFilterBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<LessonListFilter["status"]>(defaultStatus);
  const [skill, setSkill] = useState<LessonListFilter["skill"]>(defaultSkill);
  const [search, setSearch] = useState(defaultSearch);
  const [isPending, startTransition] = useTransition();

  const applyToUrl = useCallback(
    (next: { status?: string; skill?: string; search?: string }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next.status !== undefined) {
        if (next.status === "all") params.delete("status");
        else params.set("status", next.status);
      }
      if (next.skill !== undefined) {
        if (next.skill === "all") params.delete("skill");
        else params.set("skill", next.skill);
      }
      if (next.search !== undefined) {
        if (next.search.length === 0) params.delete("search");
        else params.set("search", next.search);
      }
      params.delete("page");
      const qs = params.toString();
      startTransition(() => {
        router.push(`${basePath}${qs ? `?${qs}` : ""}`);
      });
    },
    [basePath, router, searchParams],
  );

  useEffect(() => {
    if (search === defaultSearch) return;
    const t = setTimeout(() => applyToUrl({ search }), 300);
    return () => clearTimeout(t);
  }, [search, defaultSearch, applyToUrl]);

  const isDirty =
    (variant === "management" && status !== "all") || skill !== "all" || search.length > 0;

  return (
    <div
      className="flex flex-col gap-2.5 lg:gap-3 xl:flex-row xl:items-center xl:gap-4"
      aria-busy={isPending || undefined}
    >
      <div className="min-w-0 flex-1">
        <label htmlFor="admin-lesson-filter-search" className="sr-only">
          Tìm bài giảng theo tiêu đề hoặc slug
        </label>
        <span className="a-search">
          <AdminIcon name="search" size={20} />
          <input
            id="admin-lesson-filter-search"
            type="search"
            inputMode="search"
            className="a-field"
            placeholder="Tìm theo tiêu đề hoặc slug"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:gap-3 xl:flex xl:gap-4">
        <div className="min-w-0 xl:w-[216px]">
          <label htmlFor="admin-lesson-filter-skill" className="sr-only">
            Lọc theo kỹ năng
          </label>
          <select
            id="admin-lesson-filter-skill"
            className="a-field truncate pl-3! pr-8! text-[14px]! bg-position-[right_10px_center]! lg:pl-[14px]! lg:pr-10! lg:text-[15px]! lg:bg-position-[right_14px_center]!"
            value={skill}
            onChange={(e) => {
              const next = e.target.value as LessonListFilter["skill"];
              setSkill(next);
              applyToUrl({ skill: next });
            }}
          >
            <option value="all">Kỹ năng: Tất cả</option>
            {LESSON_SKILLS.map((s) => (
              <option key={s} value={s}>
                Kỹ năng: {labelLessonSkill(s)}
              </option>
            ))}
          </select>
        </div>

        {variant === "management" && (
          <div className="min-w-0 xl:w-[232px]">
            <label htmlFor="admin-lesson-filter-status" className="sr-only">
              Lọc theo trạng thái
            </label>
            <select
              id="admin-lesson-filter-status"
              className="a-field truncate pl-3! pr-8! text-[14px]! bg-position-[right_10px_center]! lg:pl-[14px]! lg:pr-10! lg:text-[15px]! lg:bg-position-[right_14px_center]!"
              value={status}
              onChange={(e) => {
                const next = e.target.value as LessonListFilter["status"];
                setStatus(next);
                applyToUrl({ status: next });
              }}
            >
              <option value="all">Trạng thái: Tất cả</option>
              <option value="active">Trạng thái: Đang hoạt động</option>
              <option value="archived">Trạng thái: Đã lưu trữ</option>
            </select>
          </div>
        )}
      </div>

      {isDirty && (
        <button
          type="button"
          className="a-btn a-btn--ghost a-btn--sm self-start xl:self-auto"
          disabled={isPending}
          onClick={() => {
            setStatus("all");
            setSkill("all");
            setSearch("");
            applyToUrl({ status: "all", skill: "all", search: "" });
          }}
        >
          <AdminIcon name="x" size={16} />
          {isPending ? "Đang xoá lọc…" : "Xoá lọc"}
        </button>
      )}
    </div>
  );
}
