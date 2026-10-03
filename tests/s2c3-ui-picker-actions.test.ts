// @vitest-environment node
/**
 * S2C3.5 UI integration — server action tra cứu picker candidates.
 *
 * Verify:
 *  - Guard role: anonymous / student / inactive / invalid-role đều bị chặn
 *    với message tiếng Việt, KHÔNG rò stack.
 *  - Normalize: control char → validation_error message; limit clamp; UUID
 *    class_id invalid → validation_error.
 *  - Trả `ok: true, items` khi wrapper trả array.
 *  - Trả `ok: false, message` khi wrapper throw LessonQueryError.
 *  - Trả `ok: false, message` chung khi wrapper throw lỗi lạ (không rò
 *    stack).
 *  - Server action KHÔNG chạm Supabase trực tiếp — chỉ gọi wrapper.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sessionMock, searchClassMock, searchStudentMock } = vi.hoisted(() => ({
  sessionMock: vi.fn(),
  searchClassMock: vi.fn(),
  searchStudentMock: vi.fn(),
}));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionMock,
}));

// Chỉ mock 2 wrapper search; giữ normalize + LessonQueryError thực để
// bảo đảm picker-actions dùng đúng normalize (không duplicate validation).
vi.mock("@/lib/lessons/candidates", async () => {
  const actual = await vi.importActual<typeof import("@/lib/lessons/candidates")>(
    "@/lib/lessons/candidates",
  );
  return {
    ...actual,
    searchClassCandidatesForLesson: searchClassMock,
    searchStudentsInManagerScope: searchStudentMock,
  };
});

import {
  searchLessonClassCandidatesAction,
  searchLessonStudentCandidatesAction,
} from "@/app/(dashboard)/admin/lessons/picker-actions";
import { LessonQueryError } from "@/lib/lessons/queries";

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
const INACTIVE = { status: "inactive" as const, user: { id: "u-x" } };
const ANONYMOUS = { status: "anonymous" as const, user: null };
const INVALID_ROLE = { status: "invalid-role" as const, user: { id: "u-x" } };

const CLASS_UUID = "11111111-2222-4333-8444-555555555555";

beforeEach(() => {
  sessionMock.mockReset();
  searchClassMock.mockReset();
  searchStudentMock.mockReset();
});

describe("searchLessonClassCandidatesAction — guard role", () => {
  it("chặn anonymous với message tiếng Việt", async () => {
    sessionMock.mockResolvedValue(ANONYMOUS);
    const r = await searchLessonClassCandidatesAction({ search: "A1" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/Phiên đăng nhập/);
    expect(searchClassMock).not.toHaveBeenCalled();
  });

  it("chặn inactive", async () => {
    sessionMock.mockResolvedValue(INACTIVE);
    const r = await searchLessonClassCandidatesAction({ search: "" });
    expect(r.ok).toBe(false);
    expect(searchClassMock).not.toHaveBeenCalled();
  });

  it("chặn invalid-role", async () => {
    sessionMock.mockResolvedValue(INVALID_ROLE);
    const r = await searchLessonClassCandidatesAction({ search: "" });
    expect(r.ok).toBe(false);
    expect(searchClassMock).not.toHaveBeenCalled();
  });

  it("chặn student active với message quyền tiếng Việt", async () => {
    sessionMock.mockResolvedValue(STUDENT);
    const r = await searchLessonClassCandidatesAction({ search: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/quản trị|giáo viên/i);
    expect(searchClassMock).not.toHaveBeenCalled();
  });
});

describe("searchLessonClassCandidatesAction — happy path", () => {
  it("admin — trả items từ wrapper", async () => {
    sessionMock.mockResolvedValue(ADMIN);
    searchClassMock.mockResolvedValue([{ id: CLASS_UUID, code: "A1", name: "Lớp A1" }]);
    const r = await searchLessonClassCandidatesAction({ search: "a" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.items).toHaveLength(1);
      expect(r.items[0]).toEqual({ id: CLASS_UUID, code: "A1", name: "Lớp A1" });
    }
    expect(searchClassMock).toHaveBeenCalledWith({ search: "a", limit: 20 });
  });

  it("teacher — trả items từ wrapper", async () => {
    sessionMock.mockResolvedValue(TEACHER);
    searchClassMock.mockResolvedValue([]);
    const r = await searchLessonClassCandidatesAction({ search: "" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.items).toEqual([]);
  });
});

describe("searchLessonClassCandidatesAction — validation & error", () => {
  it("search chứa control char \\t → trả message validation_error, không gọi wrapper", async () => {
    sessionMock.mockResolvedValue(ADMIN);
    const r = await searchLessonClassCandidatesAction({ search: "a\tb" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/không hợp lệ/i);
    expect(searchClassMock).not.toHaveBeenCalled();
  });

  it("wrapper throw LessonQueryError 'denied' → trả message của wrapper", async () => {
    sessionMock.mockResolvedValue(TEACHER);
    searchClassMock.mockRejectedValue(
      new LessonQueryError("denied", "Giáo viên không có quyền với class này."),
    );
    const r = await searchLessonClassCandidatesAction({ search: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toBe("Giáo viên không có quyền với class này.");
  });

  it("wrapper throw Error lạ → trả message chung, KHÔNG rò chi tiết", async () => {
    sessionMock.mockResolvedValue(ADMIN);
    searchClassMock.mockRejectedValue(new Error("TCP connection reset at 10.0.0.1:5432 secret"));
    const r = await searchLessonClassCandidatesAction({ search: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).not.toContain("TCP");
      expect(r.message).not.toContain("5432");
      expect(r.message).not.toContain("secret");
      expect(r.message).toMatch(/Không tìm được danh sách/);
    }
  });
});

describe("searchLessonStudentCandidatesAction — guard role", () => {
  it("chặn anonymous", async () => {
    sessionMock.mockResolvedValue(ANONYMOUS);
    const r = await searchLessonStudentCandidatesAction({ search: "", classId: null });
    expect(r.ok).toBe(false);
    expect(searchStudentMock).not.toHaveBeenCalled();
  });

  it("chặn student active", async () => {
    sessionMock.mockResolvedValue(STUDENT);
    const r = await searchLessonStudentCandidatesAction({ search: "", classId: null });
    expect(r.ok).toBe(false);
    expect(searchStudentMock).not.toHaveBeenCalled();
  });
});

describe("searchLessonStudentCandidatesAction — happy path", () => {
  it("admin + search='Nguyễn' + classId=null → gọi wrapper, trả items", async () => {
    sessionMock.mockResolvedValue(ADMIN);
    searchStudentMock.mockResolvedValue([
      {
        student_id: "22222222-3333-4444-8555-666666666666",
        display_name: "Nguyễn Văn A",
        class_ids: [],
        class_codes: [],
      },
    ]);
    const r = await searchLessonStudentCandidatesAction({
      search: "Nguyễn",
      classId: null,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.items[0].display_name).toBe("Nguyễn Văn A");
    expect(searchStudentMock).toHaveBeenCalledWith({
      search: "Nguyễn",
      classId: null,
      limit: 20,
    });
  });

  it("teacher + search='' + classId=valid UUID → forward đúng param", async () => {
    sessionMock.mockResolvedValue(TEACHER);
    searchStudentMock.mockResolvedValue([]);
    const r = await searchLessonStudentCandidatesAction({ search: "", classId: CLASS_UUID });
    expect(r.ok).toBe(true);
    expect(searchStudentMock).toHaveBeenCalledWith({
      search: "",
      classId: CLASS_UUID,
      limit: 20,
    });
  });
});

describe("searchLessonStudentCandidatesAction — validation & error", () => {
  it("classId không phải UUID → trả validation message, không gọi wrapper", async () => {
    sessionMock.mockResolvedValue(ADMIN);
    const r = await searchLessonStudentCandidatesAction({
      search: "",
      classId: "not-a-uuid",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/không hợp lệ/i);
    expect(searchStudentMock).not.toHaveBeenCalled();
  });

  it("search có control char DEL (0x7F) → trả validation, không gọi wrapper", async () => {
    sessionMock.mockResolvedValue(ADMIN);
    const r = await searchLessonStudentCandidatesAction({
      search: `abc${String.fromCharCode(0x7f)}`,
      classId: null,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/không hợp lệ/i);
    expect(searchStudentMock).not.toHaveBeenCalled();
  });

  it("wrapper throw LessonQueryError denied → trả message wrapper", async () => {
    sessionMock.mockResolvedValue(TEACHER);
    searchStudentMock.mockRejectedValue(
      new LessonQueryError("denied", "Giáo viên không teach class này."),
    );
    const r = await searchLessonStudentCandidatesAction({
      search: "",
      classId: CLASS_UUID,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toBe("Giáo viên không teach class này.");
  });

  it("wrapper throw lỗi lạ → trả message chung, KHÔNG rò", async () => {
    sessionMock.mockResolvedValue(ADMIN);
    searchStudentMock.mockRejectedValue(new Error("RPC error at 192.168.1.1 token=abc"));
    const r = await searchLessonStudentCandidatesAction({ search: "", classId: null });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).not.toContain("192.168");
      expect(r.message).not.toContain("token");
      expect(r.message).toMatch(/Không tìm được danh sách/);
    }
  });
});
