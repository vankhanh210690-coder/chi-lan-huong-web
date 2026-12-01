/**
 * Kiểm server actions của S2B2:
 *  - Chặn khi caller không phải admin active (401/403 tương đương).
 *  - Gọi đúng RPC name + đúng tham số (không có key ngoài whitelist).
 *  - Ánh xạ lỗi thân thiện.
 *  - Idempotency của patch update_class (không truyền key không đổi).
 *  - Validate UUID cho class_id/membership_id.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sessionMock } = vi.hoisted(() => ({ sessionMock: vi.fn() }));
const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));
const { revalidatePathMock } = vi.hoisted(() => ({ revalidatePathMock: vi.fn() }));
const { redirectMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    rpc: rpcMock,
  }),
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

import {
  addStudentAction,
  archiveClassAction,
  assignTeacherAction,
  createClassAction,
  endMembershipAction,
  updateClassAction,
} from "@/app/(dashboard)/admin/classes/actions";

const ADMIN_SESSION = {
  status: "active" as const,
  user: { id: "admin-1", email: "a@a" },
  role: "admin" as const,
  fullName: "Admin One",
  isActive: true as const,
};

const NON_ADMIN_SESSION = {
  status: "active" as const,
  user: { id: "t-1", email: "t@t" },
  role: "teacher" as const,
  fullName: "Teacher",
  isActive: true as const,
};

const CLASS_ID = "11111111-2222-3333-4444-555555555555";
const TEACHER_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const STUDENT_ID = "cccccccc-dddd-eeee-ffff-000000000000";
const MEM_ID = "99999999-8888-7777-6666-555555555555";

function fd(data: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(data)) f.set(k, v);
  return f;
}

beforeEach(() => {
  sessionMock.mockReset();
  rpcMock.mockReset();
  revalidatePathMock.mockReset();
  redirectMock.mockClear();
});

/* -------------------------------------------------------------------------- */
/* Role guard                                                                 */
/* -------------------------------------------------------------------------- */

describe("Role guard — chỉ admin active", () => {
  it("createClassAction: teacher → từ chối, không gọi rpc", async () => {
    sessionMock.mockResolvedValueOnce(NON_ADMIN_SESSION);
    const state = await createClassAction({ ok: false }, fd({ code: "L1", name: "Lớp 1" }));
    expect(state.ok).toBe(false);
    expect(state.message).toMatch(/không đủ quyền/i);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("archiveClassAction: student → từ chối", async () => {
    sessionMock.mockResolvedValueOnce({
      ...NON_ADMIN_SESSION,
      role: "student",
    });
    const state = await archiveClassAction({ ok: false }, fd({ class_id: CLASS_ID }));
    expect(state.ok).toBe(false);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("assignTeacherAction: anonymous → từ chối", async () => {
    sessionMock.mockResolvedValueOnce({ status: "anonymous", user: null });
    const state = await assignTeacherAction(
      { ok: false },
      fd({ class_id: CLASS_ID, teacher_id: TEACHER_ID }),
    );
    expect(state.ok).toBe(false);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("addStudentAction: inactive → từ chối", async () => {
    sessionMock.mockResolvedValueOnce({
      ...NON_ADMIN_SESSION,
      status: "inactive",
    });
    const state = await addStudentAction(
      { ok: false },
      fd({ class_id: CLASS_ID, student_id: STUDENT_ID }),
    );
    expect(state.ok).toBe(false);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("endMembershipAction: role='admin' nhưng invalid-role/inactive vẫn từ chối", async () => {
    sessionMock.mockResolvedValueOnce({
      ...NON_ADMIN_SESSION,
      status: "invalid-role",
    });
    const state = await endMembershipAction(
      { ok: false },
      fd({ membership_id: MEM_ID, class_id: CLASS_ID }),
    );
    expect(state.ok).toBe(false);
    expect(rpcMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* create_class                                                                */
/* -------------------------------------------------------------------------- */

describe("createClassAction", () => {
  it("gọi RPC create_class với tham số chuẩn hoá + redirect", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    rpcMock.mockResolvedValueOnce({ data: CLASS_ID, error: null });
    await expect(
      createClassAction(
        { ok: false },
        fd({
          code: "  ABC  ",
          name: "  Lớp thử  ",
          description: "  Mô tả  ",
          start_date: "2026-10-01",
          end_date: "2027-01-01",
        }),
      ),
    ).rejects.toThrow(`REDIRECT:/admin/classes/${CLASS_ID}`);

    expect(rpcMock).toHaveBeenCalledTimes(1);
    const [name, args] = rpcMock.mock.calls[0];
    expect(name).toBe("create_class");
    expect(args).toEqual({
      p_code: "ABC",
      p_name: "Lớp thử",
      p_description: "Mô tả",
      p_start_date: "2026-10-01",
      p_end_date: "2027-01-01",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/classes");
  });

  it("field validation: thiếu code + name", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    const state = await createClassAction({ ok: false }, fd({}));
    expect(state.ok).toBe(false);
    expect(state.fieldErrors?.code).toBeTruthy();
    expect(state.fieldErrors?.name).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("field validation: end_date < start_date", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    const state = await createClassAction(
      { ok: false },
      fd({
        code: "L1",
        name: "Lớp",
        start_date: "2026-12-01",
        end_date: "2026-10-01",
      }),
    );
    expect(state.ok).toBe(false);
    expect(state.fieldErrors?.end_date).toMatch(/sau hoặc bằng/);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("RPC lỗi (23505) → thông báo thân thiện", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "23505",
        message: "Mã lớp đã tồn tại (không phân biệt hoa/thường).",
      },
    });
    const state = await createClassAction({ ok: false }, fd({ code: "DUP", name: "Lớp trùng" }));
    expect(state.ok).toBe(false);
    expect(state.message).toMatch(/Mã lớp đã tồn tại/);
    expect(state.message).not.toMatch(/23505/);
  });
});

/* -------------------------------------------------------------------------- */
/* update_class                                                                */
/* -------------------------------------------------------------------------- */

describe("updateClassAction", () => {
  it("chỉ đưa key có mặt trong FormData vào patch (JSONB whitelist)", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    // Chỉ đổi name; các trường khác không có trong fd
    const f = new FormData();
    f.set("name", "Tên mới");
    await expect(updateClassAction(CLASS_ID, { ok: false }, f)).rejects.toThrow(
      `REDIRECT:/admin/classes/${CLASS_ID}?updated=1`,
    );
    const [rpcName, args] = rpcMock.mock.calls[0];
    expect(rpcName).toBe("update_class");
    expect(args).toEqual({
      p_class_id: CLASS_ID,
      p_patch: { name: "Tên mới" },
    });
  });

  it("description rỗng → clear NULL (phân biệt absent vs null)", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    const f = new FormData();
    f.set("description", "");
    await expect(updateClassAction(CLASS_ID, { ok: false }, f)).rejects.toThrow(/REDIRECT/);
    const args = rpcMock.mock.calls[0][1];
    expect(args.p_patch).toEqual({ description: null });
  });

  it("patch rỗng khi FormData không có key nào → không gọi RPC, trả ok=true", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    const state = await updateClassAction(CLASS_ID, { ok: false }, new FormData());
    expect(state.ok).toBe(true);
    expect(state.message).toMatch(/Không có thay đổi/);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("class_id không phải UUID → từ chối", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    const state = await updateClassAction("not-uuid", { ok: false }, fd({ name: "X" }));
    expect(state.ok).toBe(false);
    expect(state.message).toMatch(/không hợp lệ/);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("date invalid → field error, không gọi RPC", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    const state = await updateClassAction(
      CLASS_ID,
      { ok: false },
      fd({ start_date: "01/01/2026" }),
    );
    expect(state.ok).toBe(false);
    expect(state.fieldErrors?.start_date).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* archive_class                                                               */
/* -------------------------------------------------------------------------- */

describe("archiveClassAction", () => {
  it("class_id UUID hợp lệ → gọi RPC archive_class + trả ok", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    const state = await archiveClassAction({ ok: false }, fd({ class_id: CLASS_ID }));
    expect(state.ok).toBe(true);
    expect(state.message).toMatch(/lưu trữ/);
    expect(rpcMock).toHaveBeenCalledWith("archive_class", { p_class_id: CLASS_ID });
  });

  it("class_id không UUID → từ chối", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    const state = await archiveClassAction({ ok: false }, fd({ class_id: "abc" }));
    expect(state.ok).toBe(false);
    expect(rpcMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* assign_teacher / add_student                                                */
/* -------------------------------------------------------------------------- */

describe("assignTeacherAction", () => {
  it("gọi RPC assign_teacher với đúng tham số", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    rpcMock.mockResolvedValueOnce({ data: MEM_ID, error: null });
    const state = await assignTeacherAction(
      { ok: false },
      fd({ class_id: CLASS_ID, teacher_id: TEACHER_ID }),
    );
    expect(state.ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledWith("assign_teacher", {
      p_class_id: CLASS_ID,
      p_teacher_id: TEACHER_ID,
    });
  });

  it("teacher_id không UUID → field error", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    const state = await assignTeacherAction(
      { ok: false },
      fd({ class_id: CLASS_ID, teacher_id: "x" }),
    );
    expect(state.ok).toBe(false);
    expect(state.fieldErrors?.teacher_id).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();
  });
});

describe("addStudentAction", () => {
  it("gọi RPC add_student với đúng tham số", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    rpcMock.mockResolvedValueOnce({ data: MEM_ID, error: null });
    const state = await addStudentAction(
      { ok: false },
      fd({ class_id: CLASS_ID, student_id: STUDENT_ID }),
    );
    expect(state.ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledWith("add_student", {
      p_class_id: CLASS_ID,
      p_student_id: STUDENT_ID,
      p_student_code: null,
    });
  });

  it("RPC lỗi 23505 (đã có membership active) → thông báo thân thiện", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "23505",
        message: "Đã có membership active cho cặp lớp/người dùng này.",
      },
    });
    const state = await addStudentAction(
      { ok: false },
      fd({ class_id: CLASS_ID, student_id: STUDENT_ID }),
    );
    expect(state.ok).toBe(false);
    expect(state.message).toMatch(/đã có phân công/);
  });
});

/* -------------------------------------------------------------------------- */
/* end_membership                                                              */
/* -------------------------------------------------------------------------- */

describe("endMembershipAction", () => {
  it("gọi RPC end_membership với membership_id", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    rpcMock.mockResolvedValueOnce({ data: MEM_ID, error: null });
    const state = await endMembershipAction(
      { ok: false },
      fd({ membership_id: MEM_ID, class_id: CLASS_ID }),
    );
    expect(state.ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledWith("end_membership", { p_membership_id: MEM_ID });
  });

  it("membership_id không UUID → từ chối", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN_SESSION);
    const state = await endMembershipAction({ ok: false }, fd({ membership_id: "not-uuid" }));
    expect(state.ok).toBe(false);
    expect(rpcMock).not.toHaveBeenCalled();
  });
});
