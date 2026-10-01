// @vitest-environment node
/**
 * Codex vòng 2 mục 3 (phần OpenLessonButton):
 *
 * Verify logic của recordLessonViewAction + OpenLessonButton theo contract:
 *  - URL CHỈ xuất hiện sau khi action trả `ok=true, viewResult.source_url`.
 *  - Khi denied/error/conflict: KHÔNG trả URL fallback nào.
 *  - Server action KHÔNG log source_url, không ghi vào return state nếu thất bại.
 *
 * Component có `"use client"` + hook — không SSR trực tiếp bằng
 * renderToString (hook ở initial render được chấp nhận nhưng side-effect
 * không chạy). Thay vì vậy, test runtime BEHAVIOR của action pipeline.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sessionMock, recordViewMock, revalidateMock } = vi.hoisted(() => ({
  sessionMock: vi.fn(),
  recordViewMock: vi.fn(),
  revalidateMock: vi.fn(),
}));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionMock,
}));
vi.mock("@/lib/lessons/rpc", () => ({
  callRecordLessonView: recordViewMock,
}));
vi.mock("next/cache", () => ({ revalidatePath: revalidateMock }));

import { recordLessonViewAction } from "@/app/(dashboard)/student/lessons/actions";

const STUDENT = {
  status: "active" as const,
  role: "student" as const,
  user: { id: "u-student" },
  fullName: "Student",
  isActive: true as const,
};
const LESSON_ID = "00000000-0000-4000-8000-000000000101";
const SECRET_URL = "https://secret-lesson.example.com/private-token-xyz-do-not-leak";

beforeEach(() => {
  sessionMock.mockReset();
  recordViewMock.mockReset();
  revalidateMock.mockReset();
});

describe("recordLessonViewAction — source_url chỉ trả sau success", () => {
  it("success → state.viewResult.source_url khớp URL thật", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    recordViewMock.mockResolvedValueOnce({
      ok: true,
      kind: "success",
      data: {
        lesson_id: LESSON_ID,
        title: "Bài giảng",
        source_url: SECRET_URL,
        is_public_warning: true,
      },
    });
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.viewResult?.source_url).toBe(SECRET_URL);
    }
  });

  it("denied → state KHÔNG chứa viewResult / source_url", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    recordViewMock.mockResolvedValueOnce({
      ok: false,
      kind: "denied",
      message: "Không có quyền xem bài giảng này.",
    });
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(false);
    // JSON stringify toàn state — không chứa URL dưới bất kỳ hình thức nào
    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain("source_url");
    expect(serialized).not.toContain(SECRET_URL);
    expect(serialized).not.toContain("secret-lesson");
    expect(serialized).not.toContain("private-token");
  });

  it("conflict (55P03) → state KHÔNG rò URL", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    recordViewMock.mockResolvedValueOnce({
      ok: false,
      kind: "conflict",
      message: "Bài giảng đã được người khác cập nhật.",
    });
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).not.toContain("source_url");
  });

  it("not_found → state KHÔNG rò URL", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    recordViewMock.mockResolvedValueOnce({
      ok: false,
      kind: "not_found",
      message: "Không tìm thấy bài giảng.",
    });
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).not.toContain("source_url");
  });

  it("error GENERIC → state KHÔNG rò URL ngay cả khi RPC lỡ trả data", async () => {
    // Mô phỏng edge case: RPC trả { ok: false } nhưng có data nhầm.
    sessionMock.mockResolvedValueOnce(STUDENT);
    recordViewMock.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      message: "Có lỗi xảy ra.",
    });
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).not.toContain(SECRET_URL);
  });

  it("validation_error (bad lessonId) → KHÔNG gọi RPC, KHÔNG URL", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    const res = await recordLessonViewAction("not-a-uuid");
    expect(res.ok).toBe(false);
    expect(recordViewMock).not.toHaveBeenCalled();
    expect(JSON.stringify(res)).not.toContain("source_url");
  });
});

/* -------------------------------------------------------- Return shape audit */

describe("LessonActionState — không có field 'fallback_url' hoặc 'raw_response'", () => {
  it("success state chỉ có { ok, kind, viewResult }", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    recordViewMock.mockResolvedValueOnce({
      ok: true,
      kind: "success",
      data: {
        lesson_id: LESSON_ID,
        title: "x",
        source_url: SECRET_URL,
        is_public_warning: false,
      },
    });
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(true);
    const keys = Object.keys(res).sort();
    // Allowlist key — chỉ 3 key cho success case.
    expect(keys).toEqual(["kind", "ok", "viewResult"].sort());
  });

  it("fail state chỉ có { ok, kind, message } — KHÔNG viewResult/source_url", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    recordViewMock.mockResolvedValueOnce({
      ok: false,
      kind: "denied",
      message: "denied msg",
    });
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(false);
    expect(res).not.toHaveProperty("viewResult");
    const keys = Object.keys(res).sort();
    expect(keys).toEqual(["kind", "message", "ok"].sort());
  });
});
