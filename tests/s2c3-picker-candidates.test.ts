/**
 * S2C3.5 Picker Platform — unit test cho candidates wrapper.
 *
 * Mock Supabase + session context. Verify:
 *  - Guard role (chỉ admin/teacher active).
 *  - Class picker gọi `.from("classes").select(id, code, name)` với RLS.
 *  - Student picker gọi RPC `search_lesson_student_candidates` với 3 param.
 *  - Normalize filter: search cap, control char reject, limit clamp [1,50],
 *    classId UUID validate.
 *  - KHÔNG trả shape sai (email/phone/role bị filter nếu RPC lỡ trả).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sessionMock, fromMock, rpcMock } = vi.hoisted(() => ({
  sessionMock: vi.fn(),
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
}));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    from: fromMock,
    rpc: rpcMock,
  }),
}));

import {
  CANDIDATE_LIMIT_DEFAULT,
  CANDIDATE_LIMIT_MAX,
  escapeIlikeLiteral,
  normalizeClassCandidateFilter,
  normalizeStudentCandidateFilter,
  searchClassCandidatesForLesson,
  searchStudentsInManagerScope,
} from "@/lib/lessons/candidates";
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
const ANON = { status: "anonymous" as const, user: null };

const CLASS_ID_1 = "00000000-0000-4000-8000-000000000a01";
const CLASS_ID_2 = "00000000-0000-4000-8000-000000000a02";
const STUDENT_ID = "00000000-0000-4000-8000-000000000b01";

function fakeClassChain(result: {
  data?: unknown;
  error?: { code?: string; message?: string } | null;
}) {
  const limit = vi.fn().mockResolvedValue({ data: result.data ?? [], error: result.error ?? null });
  const order2 = vi.fn().mockReturnValue({ limit });
  const order1 = vi.fn().mockReturnValue({ order: order2 });
  const or = vi.fn().mockReturnValue({ order: order1 });
  const eq = vi.fn().mockReturnValue({ or, order: order1 });
  const select = vi.fn().mockReturnValue({ eq });
  const chain = { select };
  return { chain, select, eq, or, order1, order2, limit };
}

beforeEach(() => {
  sessionMock.mockReset();
  fromMock.mockReset();
  rpcMock.mockReset();
});

/* -------------------------------------------------------- Normalize */

describe("normalizeClassCandidateFilter", () => {
  it("search null → ''", () => {
    expect(normalizeClassCandidateFilter({ search: null }).search).toBe("");
  });
  it("search btrim + cap 100 chars", () => {
    const long = "a".repeat(150);
    const f = normalizeClassCandidateFilter({ search: `  ${long}  ` });
    expect(f.search.length).toBe(100);
  });
  it("search chứa control char → throw validation_error", () => {
    expect(() => normalizeClassCandidateFilter({ search: "foo\x00bar" })).toThrow(LessonQueryError);
  });
  it("limit default = 20", () => {
    expect(normalizeClassCandidateFilter({ search: "" }).limit).toBe(CANDIDATE_LIMIT_DEFAULT);
  });
  it("limit > 50 → cap 50", () => {
    expect(normalizeClassCandidateFilter({ search: "", limit: 999 }).limit).toBe(
      CANDIDATE_LIMIT_MAX,
    );
  });
  it("limit < 1 → 1", () => {
    expect(normalizeClassCandidateFilter({ search: "", limit: -5 }).limit).toBe(1);
  });
});

describe("normalizeStudentCandidateFilter", () => {
  it("classId UUID → kept", () => {
    const f = normalizeStudentCandidateFilter({ search: "", classId: CLASS_ID_1 });
    expect(f.classId).toBe(CLASS_ID_1);
  });
  it("classId null → null", () => {
    expect(normalizeStudentCandidateFilter({ search: "", classId: null }).classId).toBeNull();
  });
  it("classId invalid → throw validation_error", () => {
    expect(() => normalizeStudentCandidateFilter({ search: "", classId: "not-uuid" })).toThrow(
      LessonQueryError,
    );
  });
});

describe("escapeIlikeLiteral", () => {
  it("escape %, _, \\ không đổi text thường", () => {
    expect(escapeIlikeLiteral("foo")).toBe("foo");
    expect(escapeIlikeLiteral("50%")).toBe("50\\%");
    expect(escapeIlikeLiteral("a_b")).toBe("a\\_b");
    expect(escapeIlikeLiteral("c\\d")).toBe("c\\\\d");
  });
  it("escape nhiều ký tự cùng lúc đúng thứ tự (backslash FIRST)", () => {
    expect(escapeIlikeLiteral("50%\\_")).toBe("50\\%\\\\\\_");
  });
});

/* -------------------------------------------------------- Class picker guard */

describe("searchClassCandidatesForLesson — guard role", () => {
  it("anonymous → denied, Supabase client KHÔNG tạo query", async () => {
    sessionMock.mockResolvedValueOnce(ANON);
    let caught: unknown;
    try {
      await searchClassCandidatesForLesson({ search: "", limit: 20 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(LessonQueryError);
    if (caught instanceof LessonQueryError) expect(caught.kind).toBe("denied");
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("student → denied", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    await expect(searchClassCandidatesForLesson({ search: "", limit: 20 })).rejects.toThrow(
      LessonQueryError,
    );
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("admin active → gọi .from('classes').select(id,code,name).eq(status,active)", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const { chain, select, eq, order1, order2, limit } = fakeClassChain({ data: [] });
    fromMock.mockReturnValueOnce(chain);
    await searchClassCandidatesForLesson({ search: "", limit: 20 });
    expect(fromMock).toHaveBeenCalledWith("classes");
    expect(select).toHaveBeenCalledWith("id, code, name");
    expect(eq).toHaveBeenCalledWith("status", "active");
    expect(order1).toHaveBeenCalledWith("code", { ascending: true });
    expect(order2).toHaveBeenCalledWith("id", { ascending: true });
    expect(limit).toHaveBeenCalledWith(20);
  });

  it("teacher active + search 'A' → .or() có escape wildcard", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    const { chain, or } = fakeClassChain({ data: [] });
    fromMock.mockReturnValueOnce(chain);
    await searchClassCandidatesForLesson({ search: "A%B", limit: 20 });
    const orArg = or.mock.calls[0][0] as string;
    // code.ilike."%A\%B%",name.ilike."%A\%B%"
    expect(orArg).toContain("code.ilike.");
    expect(orArg).toContain("name.ilike.");
    expect(orArg).toContain("\\%");
    // Không có wildcard không escaped lọt
    expect(orArg).not.toMatch(/[^\\]%B/);
  });

  it("admin — trả empty array OK", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const { chain } = fakeClassChain({ data: [] });
    fromMock.mockReturnValueOnce(chain);
    const result = await searchClassCandidatesForLesson({ search: "", limit: 20 });
    expect(result).toEqual([]);
  });

  it("admin — Postgres error → throw LessonQueryError", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const { chain } = fakeClassChain({
      error: { code: "42501", message: "insufficient_privilege" },
    });
    fromMock.mockReturnValueOnce(chain);
    await expect(searchClassCandidatesForLesson({ search: "", limit: 20 })).rejects.toThrow(
      LessonQueryError,
    );
  });
});

/* -------------------------------------------------------- Student picker guard */

describe("searchStudentsInManagerScope — guard role + RPC call", () => {
  it("anonymous → denied, KHÔNG gọi RPC", async () => {
    sessionMock.mockResolvedValueOnce(ANON);
    await expect(
      searchStudentsInManagerScope({ search: "", classId: null, limit: 20 }),
    ).rejects.toThrow(LessonQueryError);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("student → denied, KHÔNG gọi RPC", async () => {
    sessionMock.mockResolvedValueOnce(STUDENT);
    await expect(
      searchStudentsInManagerScope({ search: "", classId: null, limit: 20 }),
    ).rejects.toThrow(LessonQueryError);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("admin active → gọi RPC với 3 param (search, class_id, limit)", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({ data: [], error: null });
    await searchStudentsInManagerScope({ search: "nam", classId: null, limit: 20 });
    expect(rpcMock).toHaveBeenCalledWith("search_lesson_student_candidates", {
      p_search: "nam",
      p_class_id: null,
      p_limit: 20,
    });
  });

  it("teacher active + classId → RPC nhận class_id UUID", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    rpcMock.mockResolvedValueOnce({ data: [], error: null });
    await searchStudentsInManagerScope({
      search: "an",
      classId: CLASS_ID_1,
      limit: 10,
    });
    expect(rpcMock).toHaveBeenCalledWith("search_lesson_student_candidates", {
      p_search: "an",
      p_class_id: CLASS_ID_1,
      p_limit: 10,
    });
  });

  it("RPC trả hợp lệ → parse đúng shape", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          student_id: STUDENT_ID,
          display_name: "Nguyễn Văn A",
          class_ids: [CLASS_ID_1, CLASS_ID_2],
          class_codes: ["IELTS-01", "IELTS-02"],
        },
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    expect(result).toEqual([
      {
        student_id: STUDENT_ID,
        display_name: "Nguyễn Văn A",
        class_ids: [CLASS_ID_1, CLASS_ID_2],
        class_codes: ["IELTS-01", "IELTS-02"],
      },
    ]);
  });

  it("RPC trả row thiếu field → lọc bỏ (defense-in-depth)", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        { student_id: "not-uuid", display_name: "x", class_ids: [], class_codes: [] }, // UUID invalid
        { student_id: STUDENT_ID, display_name: "", class_ids: [], class_codes: [] }, // empty name
        { display_name: "x", class_ids: [], class_codes: [] }, // missing student_id
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    expect(result).toEqual([]);
  });

  it("RPC lỡ trả thừa field (email) → wrapper KHÔNG expose", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          student_id: STUDENT_ID,
          display_name: "A",
          class_ids: [CLASS_ID_1],
          class_codes: ["X"],
          email: "secret@example.com",
          phone: "+8411111111",
          role: "student",
        },
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("secret@example.com");
    expect(serialized).not.toContain("+8411111111");
    expect(serialized).not.toContain('"role"');
    // Shape chỉ 4 key
    expect(Object.keys(result[0]).sort()).toEqual(
      ["class_codes", "class_ids", "display_name", "student_id"].sort(),
    );
  });

  it("RPC error 42501 → throw LessonQueryError kind='denied'", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "Chỉ admin hoặc giáo viên mới tìm được học viên." },
    });
    let caught: unknown;
    try {
      await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(LessonQueryError);
    if (caught instanceof LessonQueryError) expect(caught.kind).toBe("denied");
  });

  it("RPC error 22023 (invalid param, teacher ngoài scope classId) → validation_error", async () => {
    sessionMock.mockResolvedValueOnce(TEACHER);
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "Giáo viên không phụ trách lớp này." },
    });
    let caught: unknown;
    try {
      await searchStudentsInManagerScope({ search: "", classId: CLASS_ID_1, limit: 20 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(LessonQueryError);
    if (caught instanceof LessonQueryError) expect(caught.kind).toBe("denied");
  });
});

/* -------------------------------------------------------- Codex vòng 2 mục 4 — strict parser */

describe("searchStudentsInManagerScope — strict row validation (Codex vòng 2 mục 4)", () => {
  it("class_ids và class_codes lệch độ dài → loại cả row", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          student_id: STUDENT_ID,
          display_name: "A",
          class_ids: [CLASS_ID_1, CLASS_ID_2], // 2 ids
          class_codes: ["X"], // 1 code
        },
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    expect(result).toEqual([]);
  });

  it("class_ids chứa phần tử UUID invalid → loại cả row", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          student_id: STUDENT_ID,
          display_name: "A",
          class_ids: [CLASS_ID_1, "not-uuid"], // 1 invalid
          class_codes: ["X", "Y"],
        },
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    expect(result).toEqual([]);
  });

  it("class_codes chứa string rỗng → loại cả row", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          student_id: STUDENT_ID,
          display_name: "A",
          class_ids: [CLASS_ID_1],
          class_codes: [""], // empty
        },
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    expect(result).toEqual([]);
  });

  it("display_name quá dài (>256 ký tự) → loại cả row", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          student_id: STUDENT_ID,
          display_name: "x".repeat(500),
          class_ids: [],
          class_codes: [],
        },
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    expect(result).toEqual([]);
  });

  it("class_code quá dài (>128) → loại cả row", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          student_id: STUDENT_ID,
          display_name: "A",
          class_ids: [CLASS_ID_1],
          class_codes: ["x".repeat(200)],
        },
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    expect(result).toEqual([]);
  });

  it("Admin student chưa có class (admin orphan case) — class_ids=[], class_codes=[]", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          student_id: STUDENT_ID,
          display_name: "Student chưa vào lớp",
          class_ids: [],
          class_codes: [],
        },
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    expect(result).toEqual([
      {
        student_id: STUDENT_ID,
        display_name: "Student chưa vào lớp",
        class_ids: [],
        class_codes: [],
      },
    ]);
  });

  it("Row hợp lệ sau nhiều row sai — chỉ giữ hợp lệ", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    rpcMock.mockResolvedValueOnce({
      data: [
        null, // skip
        { student_id: "bad", display_name: "x", class_ids: [], class_codes: [] }, // bad UUID
        {
          student_id: STUDENT_ID,
          display_name: "Hợp lệ",
          class_ids: [CLASS_ID_1],
          class_codes: ["X"],
        },
      ],
      error: null,
    });
    const result = await searchStudentsInManagerScope({ search: "", classId: null, limit: 20 });
    expect(result).toHaveLength(1);
    expect(result[0]?.display_name).toBe("Hợp lệ");
  });
});

/* -------------------------------------------------------- Codex vòng 2 mục 4 — class parser */

describe("searchClassCandidatesForLesson — runtime validation (Codex vòng 2 mục 4)", () => {
  it("row thiếu id → loại", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const { chain } = fakeClassChain({
      data: [{ code: "X", name: "Lớp X" }],
    });
    fromMock.mockReturnValueOnce(chain);
    const result = await searchClassCandidatesForLesson({ search: "", limit: 20 });
    expect(result).toEqual([]);
  });

  it("row id không phải UUID → loại", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const { chain } = fakeClassChain({
      data: [{ id: "not-uuid", code: "X", name: "Lớp X" }],
    });
    fromMock.mockReturnValueOnce(chain);
    const result = await searchClassCandidatesForLesson({ search: "", limit: 20 });
    expect(result).toEqual([]);
  });

  it("code quá dài → loại; name rỗng → loại", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const { chain } = fakeClassChain({
      data: [
        { id: CLASS_ID_1, code: "x".repeat(200), name: "ok" }, // code too long
        { id: CLASS_ID_2, code: "Y", name: "" }, // name empty
      ],
    });
    fromMock.mockReturnValueOnce(chain);
    const result = await searchClassCandidatesForLesson({ search: "", limit: 20 });
    expect(result).toEqual([]);
  });

  it("Mix hợp lệ + invalid — chỉ giữ hợp lệ", async () => {
    sessionMock.mockResolvedValueOnce(ADMIN);
    const { chain } = fakeClassChain({
      data: [
        { id: CLASS_ID_1, code: "IELTS-01", name: "Lớp IELTS A" },
        { id: "bad", code: "Y", name: "Y" },
      ],
    });
    fromMock.mockReturnValueOnce(chain);
    const result = await searchClassCandidatesForLesson({ search: "", limit: 20 });
    expect(result).toEqual([{ id: CLASS_ID_1, code: "IELTS-01", name: "Lớp IELTS A" }]);
  });
});

/* -------------------------------------------------------- Codex vòng 2 mục 6 — .or() escape class */

describe("Class search .or() escape — special chars (Codex vòng 2 mục 6)", () => {
  const scenarios: Array<{ input: string; label: string }> = [
    { input: "50%", label: "percent" },
    { input: "a_b", label: "underscore" },
    { input: "c\\d", label: "backslash" },
    { input: "foo,bar", label: "comma (PostgREST or separator)" },
    { input: 'quote"test', label: "double quote" },
    { input: "Nguyễn Văn", label: "Vietnamese diacritics" },
    { input: "A(B)C", label: "parentheses" },
  ];

  for (const sc of scenarios) {
    it(`search '${sc.label}' → .or() an toàn, giá trị wrap trong "..." quote`, async () => {
      sessionMock.mockResolvedValueOnce(ADMIN);
      const { chain, or } = fakeClassChain({ data: [] });
      fromMock.mockReturnValueOnce(chain);
      await searchClassCandidatesForLesson({ search: sc.input, limit: 20 });
      const orArg = or.mock.calls[0][0] as string;
      // PostgREST .or() format: code.ilike."...",name.ilike."..."
      // Giá trị bên trong phải nằm trong double quotes (wrapForOrValue).
      expect(orArg).toMatch(/^code\.ilike\.".+",name\.ilike\.".+"$/);
      // Comma phân tách phải nằm NGOÀI quote của value — giữa 2 ilike expression.
      // Đếm số dấu , ngoài quote = 1 (phân tách 2 condition).
      let inQuote = false;
      let escaped = false;
      let commaOutsideQuote = 0;
      for (const ch of orArg) {
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inQuote = !inQuote;
          continue;
        }
        if (ch === "," && !inQuote) commaOutsideQuote += 1;
      }
      expect(commaOutsideQuote).toBe(1);
    });
  }
});
