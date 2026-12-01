/**
 * Unit test cho 8 wrapper `lib/lessons/rpc.ts`.
 *
 * Mock `createSupabaseServerClient` để inject fake `.rpc()`. Với mỗi wrapper
 * kiểm:
 *  1. Gọi đúng RPC name (khớp migration 007).
 *  2. Truyền đúng tên tham số `p_*` (không dư key, không thiếu key).
 *  3. Success → `{ ok: true, kind: "success", data }` đúng shape.
 *  4. Postgres error → `{ ok: false, kind, message }` theo mapping.
 *  5. Throw không xác định → GENERIC.
 *
 * KHÔNG gọi Supabase thật, KHÔNG cần env.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    rpc: rpcMock,
  }),
}));

import {
  callArchiveLesson,
  callCreateLesson,
  callGrantLessonToClass,
  callGrantLessonToStudent,
  callRecordLessonView,
  callRevokeLessonFromClass,
  callRevokeLessonFromStudent,
  callUpdateLesson,
} from "@/lib/lessons/rpc";
import type { CreateLessonInput, UpdateLessonPatch } from "@/lib/lessons/types";

const LESSON_ID = "00000000-0000-4000-8000-000000000001";
const CLASS_ID = "00000000-0000-4000-8000-000000000002";
const STUDENT_ID = "00000000-0000-4000-8000-000000000003";
const NEW_LESSON_ID = "00000000-0000-4000-8000-0000000000f0";
const NEW_LCP_ID = "00000000-0000-4000-8000-0000000000f1";
const NEW_LUP_ID = "00000000-0000-4000-8000-0000000000f2";
const TS_1 = "2026-09-28T10:00:00Z";
const TS_2 = "2026-09-28T10:30:00Z";

const BASE_INPUT: CreateLessonInput = {
  title: "Writing task 1 — mở đầu",
  slug: "writing-task-1-mo-dau",
  description: "Mô tả",
  program: "IELTS",
  level: "B1",
  skill: "writing",
  topic: "letter",
  order_no: 1,
  source_url: "https://example.com/lesson-1",
  is_public_warning: true,
};

beforeEach(() => {
  rpcMock.mockReset();
});

describe("callCreateLesson", () => {
  it("gọi đúng rpc name + 19 param (10 gốc + 9 metadata nullable)", async () => {
    rpcMock.mockResolvedValueOnce({ data: NEW_LESSON_ID, error: null });
    const res = await callCreateLesson(BASE_INPUT);
    expect(rpcMock).toHaveBeenCalledWith("create_lesson", {
      p_title: BASE_INPUT.title,
      p_slug: BASE_INPUT.slug,
      p_description: BASE_INPUT.description,
      p_program: BASE_INPUT.program,
      p_level: BASE_INPUT.level,
      p_skill: BASE_INPUT.skill,
      p_topic: BASE_INPUT.topic,
      p_order_no: BASE_INPUT.order_no,
      p_source_url: BASE_INPUT.source_url,
      p_is_public_warning: BASE_INPUT.is_public_warning,
      // S2C3.12 metadata — null khi caller không truyền.
      p_exam_type: null,
      p_kind: null,
      p_task_number: null,
      p_exam_date: null,
      p_exam_class_code: null,
      p_cefr_level: null,
      p_unit_number: null,
      p_student_code: null,
      p_language_code: null,
    });
    expect(res).toEqual({ ok: true, kind: "success", data: NEW_LESSON_ID });
  });

  it("truyền metadata URL-import vào p_* khi input có .metadata", async () => {
    rpcMock.mockResolvedValueOnce({ data: NEW_LESSON_ID, error: null });
    const metadata: NonNullable<CreateLessonInput["metadata"]> = {
      exam_type: "vstep",
      kind: "result",
      task_number: 1,
      exam_date: "2026-09-30",
      exam_class_code: "CK1-51",
      cefr_level: null,
      unit_number: null,
      student_code: "A1",
      language_code: null,
    };
    await callCreateLesson({ ...BASE_INPUT, metadata });
    expect(rpcMock).toHaveBeenCalledWith(
      "create_lesson",
      expect.objectContaining({
        p_exam_type: "vstep",
        p_kind: "result",
        p_task_number: 1,
        p_exam_date: "2026-09-30",
        p_exam_class_code: "CK1-51",
        p_student_code: "A1",
      }),
    );
  });

  it("postgres 42501 → kind='denied'", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "denied" },
    });
    const res = await callCreateLesson(BASE_INPUT);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
  });

  it("unknown throw → kind='error' GENERIC", async () => {
    rpcMock.mockRejectedValueOnce(new Error("boom"));
    const res = await callCreateLesson(BASE_INPUT);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("error");
  });

  it("data không phải string → kind='error'", async () => {
    rpcMock.mockResolvedValueOnce({ data: 123 as unknown, error: null });
    const res = await callCreateLesson(BASE_INPUT);
    expect(res.ok).toBe(false);
  });
});

describe("callUpdateLesson", () => {
  it("gọi đúng rpc name + 3 param", async () => {
    const patch: UpdateLessonPatch = { title: "Sửa tiêu đề" };
    rpcMock.mockResolvedValueOnce({ data: TS_2, error: null });
    const res = await callUpdateLesson(LESSON_ID, TS_1, patch);
    expect(rpcMock).toHaveBeenCalledWith("update_lesson", {
      p_lesson_id: LESSON_ID,
      p_expected_updated_at: TS_1,
      p_patch: patch,
    });
    expect(res).toEqual({ ok: true, kind: "success", data: TS_2 });
  });

  it("55P03 → kind='conflict'", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "55P03", message: "Xung đột phiên bản" },
    });
    const res = await callUpdateLesson(LESSON_ID, TS_1, { title: "x" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("conflict");
  });
});

describe("callArchiveLesson", () => {
  it("gọi đúng rpc name + 1 param p_lesson_id", async () => {
    rpcMock.mockResolvedValueOnce({ data: LESSON_ID, error: null });
    const res = await callArchiveLesson(LESSON_ID);
    expect(rpcMock).toHaveBeenCalledWith("archive_lesson", { p_lesson_id: LESSON_ID });
    expect(res).toEqual({ ok: true, kind: "success", data: LESSON_ID });
  });

  it("P0002 → kind='not_found'", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "P0002", message: "no_data_found" },
    });
    const res = await callArchiveLesson(LESSON_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("not_found");
  });
});

describe("callGrantLessonToClass", () => {
  it("gọi đúng rpc name + 2 param", async () => {
    rpcMock.mockResolvedValueOnce({ data: NEW_LCP_ID, error: null });
    const res = await callGrantLessonToClass(LESSON_ID, CLASS_ID);
    expect(rpcMock).toHaveBeenCalledWith("grant_lesson_to_class", {
      p_lesson_id: LESSON_ID,
      p_class_id: CLASS_ID,
    });
    expect(res).toEqual({ ok: true, kind: "success", data: NEW_LCP_ID });
  });

  it("23514 → kind='validation_error'", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "23514", message: "Lớp không active." },
    });
    const res = await callGrantLessonToClass(LESSON_ID, CLASS_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("validation_error");
  });
});

describe("callRevokeLessonFromClass", () => {
  it("gọi đúng rpc name + trả string UUID success", async () => {
    rpcMock.mockResolvedValueOnce({ data: NEW_LCP_ID, error: null });
    const res = await callRevokeLessonFromClass(LESSON_ID, CLASS_ID);
    expect(rpcMock).toHaveBeenCalledWith("revoke_lesson_from_class", {
      p_lesson_id: LESSON_ID,
      p_class_id: CLASS_ID,
    });
    expect(res).toEqual({ ok: true, kind: "success", data: NEW_LCP_ID });
  });

  it("no-op idempotent → data: null vẫn ok=true", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    const res = await callRevokeLessonFromClass(LESSON_ID, CLASS_ID);
    expect(res).toEqual({ ok: true, kind: "success", data: null });
  });
});

describe("callGrantLessonToStudent", () => {
  it("gọi đúng rpc name + 2 param", async () => {
    rpcMock.mockResolvedValueOnce({ data: NEW_LUP_ID, error: null });
    const res = await callGrantLessonToStudent(LESSON_ID, STUDENT_ID);
    expect(rpcMock).toHaveBeenCalledWith("grant_lesson_to_student", {
      p_lesson_id: LESSON_ID,
      p_student_id: STUDENT_ID,
    });
    expect(res.ok).toBe(true);
  });
});

describe("callRevokeLessonFromStudent", () => {
  it("gọi đúng rpc name + no-op OK", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    const res = await callRevokeLessonFromStudent(LESSON_ID, STUDENT_ID);
    expect(rpcMock).toHaveBeenCalledWith("revoke_lesson_from_student", {
      p_lesson_id: LESSON_ID,
      p_student_id: STUDENT_ID,
    });
    expect(res).toEqual({ ok: true, kind: "success", data: null });
  });
});

describe("callRecordLessonView", () => {
  const ROW = {
    lesson_id: LESSON_ID,
    title: "Bài giảng",
    source_url: "https://example.com/lesson-1",
    is_public_warning: true,
  };

  it("chấp nhận array-of-one từ Postgres TABLE return", async () => {
    rpcMock.mockResolvedValueOnce({ data: [ROW], error: null });
    const res = await callRecordLessonView(LESSON_ID);
    expect(rpcMock).toHaveBeenCalledWith("record_lesson_view", { p_lesson_id: LESSON_ID });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual(ROW);
  });

  it("chấp nhận object (nếu client normalize khác) — vẫn parse OK", async () => {
    rpcMock.mockResolvedValueOnce({ data: ROW, error: null });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.source_url).toBe(ROW.source_url);
  });

  it("boolean true giữ nguyên true", async () => {
    rpcMock.mockResolvedValueOnce({ data: [{ ...ROW, is_public_warning: true }], error: null });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.is_public_warning).toBe(true);
  });

  it("boolean false giữ nguyên false (KHÔNG bị Boolean() ép thành true)", async () => {
    rpcMock.mockResolvedValueOnce({ data: [{ ...ROW, is_public_warning: false }], error: null });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.is_public_warning).toBe(false);
  });

  it("string 'false' bị từ chối — không phải typeof boolean → kind='error'", async () => {
    // Nếu wrapper dùng Boolean(x), x='false' sẽ ép nhầm sang true → sai
    // nghiệp vụ. Với strict typeof check, string bị reject.
    rpcMock.mockResolvedValueOnce({
      data: [{ ...ROW, is_public_warning: "false" as unknown as boolean }],
      error: null,
    });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("error");
  });

  it("string 'true' bị từ chối (cũng không phải boolean thật)", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ ...ROW, is_public_warning: "true" as unknown as boolean }],
      error: null,
    });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(false);
  });

  it("thiếu source_url → kind='error'", async () => {
    rpcMock.mockResolvedValueOnce({ data: [{ ...ROW, source_url: "" }], error: null });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("error");
  });

  it("lesson_id rỗng → kind='error'", async () => {
    rpcMock.mockResolvedValueOnce({ data: [{ ...ROW, lesson_id: "" }], error: null });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(false);
  });

  it("lesson_id sai kiểu (number) → kind='error'", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ ...ROW, lesson_id: 123 as unknown as string }],
      error: null,
    });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(false);
  });

  it("title rỗng → kind='error'", async () => {
    rpcMock.mockResolvedValueOnce({ data: [{ ...ROW, title: "" }], error: null });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(false);
  });

  it("title sai kiểu (null) → kind='error'", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ ...ROW, title: null as unknown as string }],
      error: null,
    });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(false);
  });

  it("array rỗng → kind='error'", async () => {
    rpcMock.mockResolvedValueOnce({ data: [], error: null });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("error");
  });

  it("42501 → kind='denied'", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "Không có quyền xem bài giảng này." },
    });
    const res = await callRecordLessonView(LESSON_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
  });
});

describe("cross-cutting: mọi wrapper trả object có key 'kind'", () => {
  it("success shape có kind='success'", async () => {
    rpcMock.mockResolvedValue({ data: NEW_LESSON_ID, error: null });
    const results = await Promise.all([
      callCreateLesson(BASE_INPUT),
      callArchiveLesson(LESSON_ID),
      callGrantLessonToClass(LESSON_ID, CLASS_ID),
      callGrantLessonToStudent(LESSON_ID, STUDENT_ID),
    ]);
    for (const r of results) {
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.kind).toBe("success");
    }
  });
});
