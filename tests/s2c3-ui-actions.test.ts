/**
 * S2C3 UI — kiểm server action:
 *  - Guard role (chỉ admin/teacher active gọi được management action).
 *  - Gọi đúng wrapper trong lib/lessons/rpc (KHÔNG bypass).
 *  - Trả LessonActionState với kind ổn định.
 *  - Không nhận trường hệ thống từ FormData.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  sessionMock,
  createMock,
  updateMock,
  archiveMock,
  grantClassMock,
  revokeClassMock,
  grantStudentMock,
  revokeStudentMock,
  recordViewMock,
  revalidateMock,
  redirectMock,
} = vi.hoisted(() => ({
  sessionMock: vi.fn(),
  createMock: vi.fn(),
  updateMock: vi.fn(),
  archiveMock: vi.fn(),
  grantClassMock: vi.fn(),
  revokeClassMock: vi.fn(),
  grantStudentMock: vi.fn(),
  revokeStudentMock: vi.fn(),
  recordViewMock: vi.fn(),
  revalidateMock: vi.fn(),
  redirectMock: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionMock,
}));

vi.mock("@/lib/lessons/rpc", () => ({
  callCreateLesson: createMock,
  callUpdateLesson: updateMock,
  callArchiveLesson: archiveMock,
  callGrantLessonToClass: grantClassMock,
  callRevokeLessonFromClass: revokeClassMock,
  callGrantLessonToStudent: grantStudentMock,
  callRevokeLessonFromStudent: revokeStudentMock,
  callRecordLessonView: recordViewMock,
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidateMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));

import {
  archiveLessonAction,
  createLessonAction,
  grantLessonToClassAction,
  grantLessonToStudentAction,
  revokeLessonFromClassAction,
  revokeLessonFromStudentAction,
  updateLessonAction,
} from "@/app/(dashboard)/admin/lessons/actions";
import { pathForRole } from "@/app/(dashboard)/admin/lessons/_internal/path-helpers";
import { recordLessonViewAction } from "@/app/(dashboard)/student/lessons/actions";

const ADMIN = {
  status: "active" as const,
  role: "admin" as const,
  user: { id: "u-admin" },
  fullName: "Admin",
  isActive: true as const,
};
const TEACHER = {
  status: "active" as const,
  role: "teacher" as const,
  user: { id: "u-teacher" },
  fullName: "Teacher",
  isActive: true as const,
};
const STUDENT = {
  status: "active" as const,
  role: "student" as const,
  user: { id: "u-student" },
  fullName: "Student",
  isActive: true as const,
};
const ANON = { status: "anonymous" as const, user: null };

const LESSON_ID = "00000000-0000-4000-8000-000000000010";
const CLASS_ID = "00000000-0000-4000-8000-000000000020";
const STUDENT_ID = "00000000-0000-4000-8000-000000000030";

function fdCreate(): FormData {
  const fd = new FormData();
  fd.set("title", "Bài viết mới");
  fd.set("slug", "bai-viet-moi");
  fd.set("skill", "writing");
  fd.set("source_url", "https://example.com/lesson-1");
  fd.set("is_public_warning", "true");
  fd.set("description", "Mô tả");
  return fd;
}

beforeEach(() => {
  sessionMock.mockReset();
  createMock.mockReset();
  updateMock.mockReset();
  archiveMock.mockReset();
  grantClassMock.mockReset();
  revokeClassMock.mockReset();
  grantStudentMock.mockReset();
  revokeStudentMock.mockReset();
  recordViewMock.mockReset();
  revalidateMock.mockReset();
  redirectMock.mockReset();
  redirectMock.mockImplementation((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  });
});

/* -------------------------------------------------------- create */

describe("createLessonAction", () => {
  it("student bị chặn — kind='denied', không gọi RPC", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    const res = await createLessonAction({ ok: false, kind: "error" }, fdCreate());
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
    expect(createMock).not.toHaveBeenCalled();
  });

  it("anonymous bị chặn — kind='denied'", async () => {
    sessionMock.mockResolvedValueOnce(ANON);
    const res = await createLessonAction({ ok: false, kind: "error" }, fdCreate());
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
    expect(createMock).not.toHaveBeenCalled();
  });

  it("admin active — gọi RPC callCreateLesson và redirect", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    createMock.mockResolvedValueOnce({ ok: true, kind: "success", data: LESSON_ID });
    await expect(createLessonAction({ ok: false, kind: "error" }, fdCreate())).rejects.toThrow(
      `REDIRECT:/admin/lessons/${LESSON_ID}`,
    );
    expect(createMock).toHaveBeenCalledTimes(1);
    const call = createMock.mock.calls[0][0];
    // Không chứa trường hệ thống
    expect(call).not.toHaveProperty("actor_id");
    expect(call).not.toHaveProperty("created_by");
    expect(call).not.toHaveProperty("updated_at");
    // Có trường whitelist
    expect(call.title).toBe("Bài viết mới");
    expect(call.slug).toBe("bai-viet-moi");
    expect(call.skill).toBe("writing");
    expect(call.is_public_warning).toBe(true);
  });

  it("teacher active — cũng gọi được VÀ redirect về /teacher/lessons (Codex vòng 2 mục 1)", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    createMock.mockResolvedValueOnce({ ok: true, kind: "success", data: LESSON_ID });
    await expect(createLessonAction({ ok: false, kind: "error" }, fdCreate())).rejects.toThrow(
      `REDIRECT:/teacher/lessons/${LESSON_ID}`,
    );
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("admin active → redirect /admin/lessons/{id}, KHÔNG /teacher/lessons", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    createMock.mockResolvedValueOnce({ ok: true, kind: "success", data: LESSON_ID });
    try {
      await createLessonAction({ ok: false, kind: "error" }, fdCreate());
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).toBe(`REDIRECT:/admin/lessons/${LESSON_ID}`);
      expect(msg).not.toContain("/teacher/lessons");
    }
  });

  it("validation error client-side — không gọi RPC", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const fd = fdCreate();
    fd.set("source_url", "http://not-https");
    const res = await createLessonAction({ ok: false, kind: "error" }, fd);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.kind).toBe("validation_error");
      expect(res.fieldErrors?.source_url).toBeDefined();
    }
    expect(createMock).not.toHaveBeenCalled();
  });

  it("slug regex sai → validation_error", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const fd = fdCreate();
    fd.set("slug", "Bai Viet Sai");
    const res = await createLessonAction({ ok: false, kind: "error" }, fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.fieldErrors?.slug).toBeDefined();
    expect(createMock).not.toHaveBeenCalled();
  });

  it("is_public_warning: 'false' chuỗi → checkbox không tick → false boolean", async () => {
    // FormData không set 'is_public_warning' = checkbox unchecked
    sessionMock.mockResolvedValueOnce(ADMIN);
    createMock.mockResolvedValueOnce({ ok: true, kind: "success", data: LESSON_ID });
    const fd = fdCreate();
    fd.delete("is_public_warning");
    await expect(createLessonAction({ ok: false, kind: "error" }, fd)).rejects.toThrow(/REDIRECT/);
    const call = createMock.mock.calls[0][0];
    expect(call.is_public_warning).toBe(false);
  });
});

/* -------------------------------------------------------- update */

describe("updateLessonAction", () => {
  it("student bị chặn", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    const fd = fdCreate();
    fd.set("expected_updated_at", "2026-09-30T00:00:00Z");
    const res = await updateLessonAction(LESSON_ID, { ok: false, kind: "error" }, fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("thiếu expected_updated_at → conflict", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const fd = fdCreate();
    // KHÔNG set expected_updated_at
    const res = await updateLessonAction(LESSON_ID, { ok: false, kind: "error" }, fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("conflict");
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("admin active — gọi RPC với đúng lessonId + expected_ts", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    updateMock.mockResolvedValueOnce({ ok: true, kind: "success", data: "2026-09-30T01:00:00Z" });
    const fd = fdCreate();
    const ts = "2026-09-30T00:00:00Z";
    fd.set("expected_updated_at", ts);
    const res = await updateLessonAction(LESSON_ID, { ok: false, kind: "error" }, fd);
    expect(updateMock).toHaveBeenCalledWith(LESSON_ID, ts, expect.any(Object));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.newUpdatedAt).toBe("2026-09-30T01:00:00Z");
  });
});

/* -------------------------------------------------------- archive/grant/revoke */

describe("archiveLessonAction", () => {
  it("student bị chặn", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    const res = await archiveLessonAction(LESSON_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
    expect(archiveMock).not.toHaveBeenCalled();
  });

  it("admin — gọi callArchiveLesson", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    archiveMock.mockResolvedValueOnce({ ok: true, kind: "success", data: LESSON_ID });
    const res = await archiveLessonAction(LESSON_ID);
    expect(archiveMock).toHaveBeenCalledWith(LESSON_ID);
    expect(res.ok).toBe(true);
  });
});

describe("grantLessonToClassAction", () => {
  it("class_id không phải UUID → validation_error, không gọi RPC", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const fd = new FormData();
    fd.set("lesson_id", LESSON_ID);
    fd.set("class_id", "not-uuid");
    const res = await grantLessonToClassAction({ ok: false, kind: "error" }, fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("validation_error");
    expect(grantClassMock).not.toHaveBeenCalled();
  });

  it("teacher UUID OK — gọi RPC đúng 2 param", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    grantClassMock.mockResolvedValueOnce({ ok: true, kind: "success", data: "lcp-1" });
    const fd = new FormData();
    fd.set("lesson_id", LESSON_ID);
    fd.set("class_id", CLASS_ID);
    const res = await grantLessonToClassAction({ ok: false, kind: "error" }, fd);
    expect(grantClassMock).toHaveBeenCalledWith(LESSON_ID, CLASS_ID);
    expect(res.ok).toBe(true);
  });
});

describe("revokeLessonFromClassAction", () => {
  it("student chặn", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    const res = await revokeLessonFromClassAction(LESSON_ID, CLASS_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
  });
  it("admin — gọi RPC", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    revokeClassMock.mockResolvedValueOnce({ ok: true, kind: "success", data: null });
    await revokeLessonFromClassAction(LESSON_ID, CLASS_ID);
    expect(revokeClassMock).toHaveBeenCalledWith(LESSON_ID, CLASS_ID);
  });
});

describe("grantLessonToStudentAction + revokeLessonFromStudentAction", () => {
  it("admin — gọi grantStudent", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    grantStudentMock.mockResolvedValueOnce({ ok: true, kind: "success", data: "lup-1" });
    const fd = new FormData();
    fd.set("lesson_id", LESSON_ID);
    fd.set("student_id", STUDENT_ID);
    await grantLessonToStudentAction({ ok: false, kind: "error" }, fd);
    expect(grantStudentMock).toHaveBeenCalledWith(LESSON_ID, STUDENT_ID);
  });
  it("admin — gọi revokeStudent", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    revokeStudentMock.mockResolvedValueOnce({ ok: true, kind: "success", data: null });
    await revokeLessonFromStudentAction(LESSON_ID, STUDENT_ID);
    expect(revokeStudentMock).toHaveBeenCalledWith(LESSON_ID, STUDENT_ID);
  });
});

/* -------------------------------------------------------- role-aware redirect */

describe("Role-aware redirect + chống open redirect (Codex vòng 2 mục 1)", () => {
  it("pathForRole allowlist chỉ 2 giá trị hợp lệ", () => {
    expect(pathForRole("admin")).toBe("/admin/lessons");
    expect(pathForRole("teacher")).toBe("/teacher/lessons");
    // Prefix giả không thể lọt qua vì TS chặn union type + runtime map chỉ 2 key.
    // Đây là bằng chứng runtime rằng hàm không nhận string tuỳ ý.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(pathForRole("administrator" as any)).toBe(undefined);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(pathForRole("/admin/lessons-evil" as any)).toBe(undefined);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(pathForRole("https://evil.com" as any)).toBe(undefined);
  });

  it("teacher create → redirect /teacher/lessons/{id}, KHÔNG /admin/lessons", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    createMock.mockResolvedValueOnce({ ok: true, kind: "success", data: LESSON_ID });
    try {
      await createLessonAction({ ok: false, kind: "error" }, fdCreate());
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).toBe(`REDIRECT:/teacher/lessons/${LESSON_ID}`);
      expect(msg).not.toContain("/admin/");
    }
  });

  it("teacher update → return success, KHÔNG throw REDIRECT (update trả state)", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    updateMock.mockResolvedValueOnce({ ok: true, kind: "success", data: "2026-09-30T01:00:00Z" });
    const fd = fdCreate();
    fd.set("expected_updated_at", "2026-09-30T00:00:00Z");
    const res = await updateLessonAction(LESSON_ID, { ok: false, kind: "error" }, fd);
    expect(res.ok).toBe(true);
  });

  it("teacher archive → revalidate cả 2 route, không phân biệt (RLS lọc)", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    archiveMock.mockResolvedValueOnce({ ok: true, kind: "success", data: LESSON_ID });
    revalidateMock.mockReset();
    await archiveLessonAction(LESSON_ID);
    // Cả /admin/lessons và /teacher/lessons đều được revalidate — RLS tự
    // filter khi render, không cần chọn route theo caller.
    const revalidatedPaths = revalidateMock.mock.calls.map((c) => c[0]);
    expect(revalidatedPaths).toContain("/admin/lessons");
    expect(revalidatedPaths).toContain("/teacher/lessons");
  });

  it("teacher grant class → revalidate detail của cả 2 route", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    grantClassMock.mockResolvedValueOnce({ ok: true, kind: "success", data: "lcp-1" });
    revalidateMock.mockReset();
    const fd = new FormData();
    fd.set("lesson_id", LESSON_ID);
    fd.set("class_id", CLASS_ID);
    await grantLessonToClassAction({ ok: false, kind: "error" }, fd);
    const paths = revalidateMock.mock.calls.map((c) => c[0]);
    expect(paths).toContain(`/admin/lessons/${LESSON_ID}`);
    expect(paths).toContain(`/teacher/lessons/${LESSON_ID}`);
  });

  it("teacher revoke student → revalidate cả 2 route detail", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    revokeStudentMock.mockResolvedValueOnce({ ok: true, kind: "success", data: null });
    revalidateMock.mockReset();
    await revokeLessonFromStudentAction(LESSON_ID, STUDENT_ID);
    const paths = revalidateMock.mock.calls.map((c) => c[0]);
    expect(paths).toContain(`/admin/lessons/${LESSON_ID}`);
    expect(paths).toContain(`/teacher/lessons/${LESSON_ID}`);
  });

  it("FormData chứa basePath giả (attacker injection) — server KHÔNG dùng", async () => {
    // Attacker inject basePath vào FormData. Server không đọc trường này —
    // chỉ dùng ctx.role. Xác nhận không có ".basePath" bị đọc.
    sessionMock.mockResolvedValueOnce(TEACHER);
    createMock.mockResolvedValueOnce({ ok: true, kind: "success", data: LESSON_ID });
    const fd = fdCreate();
    fd.set("basePath", "/administrator");
    fd.set("redirectTo", "https://evil.com/steal-token");
    fd.set("next", "/admin/lessons-evil");
    try {
      await createLessonAction({ ok: false, kind: "error" }, fd);
    } catch (err) {
      const msg = (err as Error).message;
      // Chỉ chấp nhận allowlist từ role.
      expect(msg).toBe(`REDIRECT:/teacher/lessons/${LESSON_ID}`);
      expect(msg).not.toContain("evil.com");
      expect(msg).not.toContain("administrator");
      expect(msg).not.toContain("lessons-evil");
    }
  });
});

/* -------------------------------------------------------- recordLessonView */

describe("recordLessonViewAction", () => {
  it("anonymous chặn — không gọi RPC", async () => {
    sessionMock.mockResolvedValueOnce(ANON);
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
    expect(recordViewMock).not.toHaveBeenCalled();
  });

  it("student — gọi RPC callRecordLessonView, trả viewResult", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    const viewResult = {
      lesson_id: LESSON_ID,
      title: "Bài giảng",
      source_url: "https://example.com/lesson-1",
      is_public_warning: true,
    };
    recordViewMock.mockResolvedValueOnce({ ok: true, kind: "success", data: viewResult });
    const res = await recordLessonViewAction(LESSON_ID);
    expect(recordViewMock).toHaveBeenCalledWith(LESSON_ID);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.viewResult).toEqual(viewResult);
  });

  it("lessonId không UUID → validation_error, không gọi RPC", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    const res = await recordLessonViewAction("bad-id");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("validation_error");
    expect(recordViewMock).not.toHaveBeenCalled();
  });

  // Codex vòng 2 mục V: teacher/admin KHÔNG được dùng recordLessonView —
  // họ có luồng quản lý riêng (`getLessonDetailForManagement`) đã có source_url
  // và không cần audit lượt xem thay học viên. Guard phải chặn TRƯỚC khi
  // gọi RPC, cũng tránh rò source_url cho role sai qua phản hồi mock.
  it("teacher active → denied, KHÔNG gọi RPC, không rò source_url", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
    expect(recordViewMock).not.toHaveBeenCalled();
    expect(JSON.stringify(res)).not.toContain("source_url");
    expect(JSON.stringify(res)).not.toContain("https://");
  });

  it("admin active → denied, KHÔNG gọi RPC, không rò source_url", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const res = await recordLessonViewAction(LESSON_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.kind).toBe("denied");
    expect(recordViewMock).not.toHaveBeenCalled();
    expect(JSON.stringify(res)).not.toContain("source_url");
    expect(JSON.stringify(res)).not.toContain("https://");
  });
});
