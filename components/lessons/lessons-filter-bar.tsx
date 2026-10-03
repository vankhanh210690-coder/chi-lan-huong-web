"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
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

  return (
    <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      <div className="min-w-0 flex-1">
        <label htmlFor="lesson-filter-search" className="sr-only">
          Tìm bài giảng theo tiêu đề hoặc slug
        </label>
        <Input
          id="lesson-filter-search"
          type="search"
          inputMode="search"
          placeholder="Tìm bài giảng…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {variant === "management" && (
        <div className="sm:w-48">
          <label htmlFor="lesson-filter-status" className="sr-only">
            Lọc theo trạng thái
          </label>
          <Select
            id="lesson-filter-status"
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
          </Select>
        </div>
      )}

      <div className="sm:w-44">
        <label htmlFor="lesson-filter-skill" className="sr-only">
          Lọc theo kỹ năng
        </label>
        <Select
          id="lesson-filter-skill"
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
        </Select>
      </div>

      {isDirty && (
        <Button
          type="button"
          variant="ghost"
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
