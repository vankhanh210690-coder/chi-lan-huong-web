"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { AdminIcon } from "@/components/shell/admin-icons";
import { Button } from "@/components/ui/button";
import { LESSON_SKILLS, type LessonListFilter } from "@/lib/lessons/types";

import { labelLessonSkill } from "./format";

interface LessonsFilterBarProps {
  basePath: string;
  variant: "management" | "student";
  defaultStatus?: LessonListFilter["status"];
  defaultSkill: LessonListFilter["skill"];
  defaultSearch: string;
}

/**
 * Filter bar dùng chung cho management (admin/teacher) và student.
 *
 * - Management: có filter status (all/active/archived).
 * - Student: KHÔNG có status (RLS mặc định lọc active).
 *
 * Skin V3 (đặt trong panel kem `a-panel`): ô tìm có kính lúp + select
 * `a-field` viền lavender; nút "Xoá lọc" ghost nhỏ. Mobile 390px: ô tìm
 * một hàng, select bên dưới; desktop (xl): tất cả trên một hàng.
 */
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
      startTransition(() => {
        router.push(`${basePath}${params.toString() ? `?${params.toString()}` : ""}`);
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

  // Select V3 thu gọn padding trên mobile (2 ô cạnh nhau ở 390px).
  const selectClass =
    "a-field truncate pl-3! pr-8! text-[14px]! bg-position-[right_10px_center]! lg:pl-[14px]! lg:pr-10! lg:text-[15px]! lg:bg-position-[right_14px_center]!";

  return (
    <div
      className="flex flex-col gap-2.5 lg:gap-3 xl:flex-row xl:items-center xl:gap-4"
      aria-busy={isPending || undefined}
    >
      <div className="min-w-0 flex-1">
        <label htmlFor="lesson-filter-search" className="sr-only">
          Tìm bài giảng theo tiêu đề hoặc slug
        </label>
        <span className="a-search">
          <AdminIcon name="search" size={20} />
          <input
            id="lesson-filter-search"
            type="search"
            inputMode="search"
            className="a-field"
            placeholder="Tìm bài giảng…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </span>
      </div>

      <div
        className={
          variant === "management"
            ? "grid grid-cols-2 gap-2.5 lg:gap-3 xl:flex xl:gap-4"
            : "grid grid-cols-1 gap-2.5 sm:w-60 xl:flex"
        }
      >
        {variant === "management" && (
          <div className="min-w-0 xl:w-[232px]">
            <label htmlFor="lesson-filter-status" className="sr-only">
              Lọc theo trạng thái
            </label>
            <select
              id="lesson-filter-status"
              className={selectClass}
              value={status}
              onChange={(e) => {
                const next = e.target.value as LessonListFilter["status"];
                setStatus(next);
                applyToUrl({ status: next });
              }}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="archived">Đã lưu trữ</option>
            </select>
          </div>
        )}

        <div className="min-w-0 xl:w-[216px]">
          <label htmlFor="lesson-filter-skill" className="sr-only">
            Lọc theo kỹ năng
          </label>
          <select
            id="lesson-filter-skill"
            className={selectClass}
            value={skill}
            onChange={(e) => {
              const next = e.target.value as LessonListFilter["skill"];
              setSkill(next);
              applyToUrl({ skill: next });
            }}
          >
            <option value="all">Tất cả kỹ năng</option>
            {LESSON_SKILLS.map((s) => (
              <option key={s} value={s}>
                {labelLessonSkill(s)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isDirty && (
        <Button
          type="button"
          variant="ghost"
          className="a-btn--sm self-start xl:self-auto"
          leadingIcon={<AdminIcon name="x" size={16} />}
          onClick={() => {
            setStatus("all");
            setSkill("all");
            setSearch("");
            applyToUrl({ status: "all", skill: "all", search: "" });
          }}
          loading={isPending}
          loadingText="Đang xoá lọc…"
        >
          Xoá lọc
        </Button>
      )}
    </div>
  );
}
