/**
 * Helper hiển thị cho module bài giảng (UI-only).
 *
 * Platform layer (`lib/lessons/*`) KHÔNG chứa format logic — theo Codex vòng 2
 * mục II.1. Toàn bộ label vi/màu status/định dạng thời gian nằm ở tầng UI.
 */

import type { LessonSkill, LessonStatus } from "@/lib/lessons/types";

const DATE_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const DATETIME_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return DATE_FORMATTER.format(d);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return DATETIME_FORMATTER.format(d);
}

const SKILL_LABEL: Record<LessonSkill, string> = {
  writing: "Viết",
  vocabulary: "Từ vựng",
  grammar: "Ngữ pháp",
  listening: "Nghe",
  reading: "Đọc",
};

export function labelLessonSkill(skill: LessonSkill): string {
  return SKILL_LABEL[skill] ?? skill;
}

const STATUS_LABEL: Record<LessonStatus, string> = {
  active: "Đang hoạt động",
  archived: "Đã lưu trữ",
};

export function labelLessonStatus(status: LessonStatus): string {
  return STATUS_LABEL[status] ?? status;
}

/**
 * Trả tone cho StatusBadge — chỉ 2 giá trị: 'active' → success, 'archived' → neutral.
 */
export function toneForLessonStatus(status: LessonStatus): "success" | "neutral" {
  return status === "active" ? "success" : "neutral";
}
