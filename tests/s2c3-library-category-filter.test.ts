// Codex S2C3.10 vòng 5 — category filter discriminated union + URL token spec.
//
// Hợp đồng kiểm thử:
//  (A) parseCategoryFilterToken: 3 branch + edge cases.
//  (B) serializeCategoryFilterToken: inverse — identity khi round-trip.
//  (C) getLessonListForManagement + getLessonListForStudent: switch(kind)
//      apply đúng `.is("program", null)` hoặc `.eq("program", value)` hoặc
//      không áp filter.
//  (D) URL round-trip: `buildCategoryHref` → URLSearchParams → parse về
//      cùng filter. Tiếng Việt, space, :, %, &, +, A_B ≠ A-B.
//  (E) buildCategoryHref preserve search/skill/status, reset page.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { sessionMock, serverClientFactoryMock, rangeFinalMock, lastChainCalls, lastRpcCalls } =
  vi.hoisted(() => ({
    sessionMock: vi.fn(),
    serverClientFactoryMock: vi.fn(),
    rangeFinalMock: vi.fn(),
    lastChainCalls: {
      eq: [] as Array<[string, unknown]>,
      is: [] as Array<[string, unknown]>,
    },
    lastRpcCalls: [] as Array<[string, Record<string, unknown>]>,
  }));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: serverClientFactoryMock,
}));

import {
  getLessonListForManagement,
  getLessonListForStudent,
  parseCategoryFilterToken,
  serializeCategoryFilterToken,
} from "@/lib/lessons/queries";
import { buildCategoryHref } from "@/lib/library/href";
import {
  CATEGORY_PROGRAM_VALUE_MAX,
  CATEGORY_TOKEN_NULL,
  DEFAULT_PAGE_SIZE,
  type LessonCategoryFilter,
  type LessonListFilter,
} from "@/lib/lessons/types";

function baseFilter(overrides: Partial<LessonListFilter> = {}): LessonListFilter {
  return {
    status: "all",
    skill: "all",
    search: "",
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    category: { kind: "none" },
    kind: "all",
    ...overrides,
  };
}

/**
 * Fake chain ghi lại mọi `.eq(col, val)` và `.is(col, val)` để assertion.
 */
function fakeChain() {
  const chain: Record<string, unknown> = {};
  const passthrough = () => chain;
  chain.select = passthrough;
  chain.eq = (col: string, val: unknown) => {
    lastChainCalls.eq.push([col, val]);
    return chain;
  };
  chain.is = (col: string, val: unknown) => {
    lastChainCalls.is.push([col, val]);
    return chain;
  };
  chain.in = passthrough;
  chain.or = passthrough;
  chain.order = passthrough;
  chain.range = (...args: unknown[]) => rangeFinalMock(...args);
  return chain;
}

function fakeSupabaseClient() {
  const fromMock = vi.fn(() => fakeChain());
  const rpcMock = vi.fn((name: string, params: Record<string, unknown>) => {
    lastRpcCalls.push([name, params]);
    return Promise.resolve({ data: [], error: null });
  });
  return { from: fromMock, rpc: rpcMock };
}

beforeEach(() => {
  lastChainCalls.eq = [];
  lastChainCalls.is = [];
  lastRpcCalls.length = 0;
  sessionMock.mockReset();
  serverClientFactoryMock.mockReset();
  rangeFinalMock.mockReset();
  sessionMock.mockResolvedValue({ status: "active", role: "admin", userId: "u1" });
  serverClientFactoryMock.mockResolvedValue(fakeSupabaseClient());
  rangeFinalMock.mockResolvedValue({ data: [], error: null, count: 0 });
});

/* ============== (A) parseCategoryFilterToken — 3 branch + edges ============== */

describe("parseCategoryFilterToken", () => {
  it("null / undefined / empty / whitespace → {kind:'none'}", () => {
    expect(parseCategoryFilterToken(null)).toEqual({ kind: "none" });
    expect(parseCategoryFilterToken(undefined)).toEqual({ kind: "none" });
    expect(parseCategoryFilterToken("")).toEqual({ kind: "none" });
    expect(parseCategoryFilterToken("   ")).toEqual({ kind: "none" });
    expect(parseCategoryFilterToken("\t\n")).toEqual({ kind: "none" });
  });

  it("'__null__' → {kind:'null'}", () => {
    expect(parseCategoryFilterToken(CATEGORY_TOKEN_NULL)).toEqual({ kind: "null" });
    expect(parseCategoryFilterToken("__null__")).toEqual({ kind: "null" });
    // Outer whitespace được trim trước match sentinel
    expect(parseCategoryFilterToken("  __null__  ")).toEqual({ kind: "null" });
  });

  it("'p:<value>' → {kind:'program', value}", () => {
    expect(parseCategoryFilterToken("p:CK1")).toEqual({ kind: "program", value: "CK1" });
    expect(parseCategoryFilterToken("p:VSTEP")).toEqual({ kind: "program", value: "VSTEP" });
  });

  it("Vietnamese / space / : / % / & / + giữ nguyên trong value", () => {
    expect(parseCategoryFilterToken("p:Giáo viên")).toEqual({
      kind: "program",
      value: "Giáo viên",
    });
    expect(parseCategoryFilterToken("p:Life Pre-Int")).toEqual({
      kind: "program",
      value: "Life Pre-Int",
    });
    // `:` thứ hai trong value được giữ (chỉ strip prefix 1 lần)
    expect(parseCategoryFilterToken("p:a:b:c")).toEqual({ kind: "program", value: "a:b:c" });
    // `%` KHÔNG decode lại
    expect(parseCategoryFilterToken("p:A%20B")).toEqual({ kind: "program", value: "A%20B" });
    expect(parseCategoryFilterToken("p:A&B")).toEqual({ kind: "program", value: "A&B" });
    expect(parseCategoryFilterToken("p:A+B")).toEqual({ kind: "program", value: "A+B" });
  });

  it("A_B ≠ A-B — underscore vs dash phân biệt (không slug)", () => {
    expect(parseCategoryFilterToken("p:A_B")).toEqual({ kind: "program", value: "A_B" });
    expect(parseCategoryFilterToken("p:A-B")).toEqual({ kind: "program", value: "A-B" });
    expect(parseCategoryFilterToken("p:A_B")).not.toEqual(parseCategoryFilterToken("p:A-B"));
  });

  it("'p:' với value rỗng → {kind:'none'} (fallback)", () => {
    expect(parseCategoryFilterToken("p:")).toEqual({ kind: "none" });
  });

  it("'p:<quá dài>' (>120 ký tự) → {kind:'none'} (fallback)", () => {
    const long = "a".repeat(CATEGORY_PROGRAM_VALUE_MAX + 1);
    expect(parseCategoryFilterToken(`p:${long}`)).toEqual({ kind: "none" });
    // Boundary: exactly 120 OK
    const exact = "a".repeat(CATEGORY_PROGRAM_VALUE_MAX);
    expect(parseCategoryFilterToken(`p:${exact}`)).toEqual({ kind: "program", value: exact });
  });

  it("[Finding B anchor] NULL sentinel KHÁC 'unassigned', '__unassigned__', '__null__' program literal", () => {
    // Chỉ '__null__' là sentinel; mọi literal khác → unknown token → {kind:'none'}
    expect(parseCategoryFilterToken("unassigned")).toEqual({ kind: "none" });
    expect(parseCategoryFilterToken("__unassigned__")).toEqual({ kind: "none" });
    // Nhưng program LITERAL "__null__" (qua `p:` prefix) → {kind:'program'}, không trùng sentinel
    expect(parseCategoryFilterToken("p:__null__")).toEqual({
      kind: "program",
      value: "__null__",
    });
    // → `p:__null__` tạo .eq("program", "__null__"), KHÁC .is(null) của `__null__` bare
  });

  it("Token unknown (slug cũ, random) → {kind:'none'} fallback an toàn", () => {
    expect(parseCategoryFilterToken("ck1")).toEqual({ kind: "none" });
    expect(parseCategoryFilterToken("random-stuff")).toEqual({ kind: "none" });
    expect(parseCategoryFilterToken(":CK1")).toEqual({ kind: "none" }); // missing `p`
    expect(parseCategoryFilterToken("P:CK1")).toEqual({ kind: "none" }); // uppercase P
  });
});

/* ============== (B) serializeCategoryFilterToken — inverse ============== */

describe("serializeCategoryFilterToken", () => {
  it("{kind:'none'} → null (không set URL param)", () => {
    expect(serializeCategoryFilterToken({ kind: "none" })).toBe(null);
  });

  it("{kind:'null'} → '__null__'", () => {
    expect(serializeCategoryFilterToken({ kind: "null" })).toBe("__null__");
  });

  it("{kind:'program', value} → 'p:<value>'", () => {
    expect(serializeCategoryFilterToken({ kind: "program", value: "CK1" })).toBe("p:CK1");
    expect(serializeCategoryFilterToken({ kind: "program", value: "Giáo viên" })).toBe(
      "p:Giáo viên",
    );
  });

  it("round-trip identity: parse ∘ serialize = id (và ngược lại cho non-none)", () => {
    const cases: LessonCategoryFilter[] = [
      { kind: "null" },
      { kind: "program", value: "CK1" },
      { kind: "program", value: "Life Pre-Int" },
      { kind: "program", value: "Giáo viên" },
      { kind: "program", value: "A_B" },
      { kind: "program", value: "A-B" },
      { kind: "program", value: "a:b:c" },
      { kind: "program", value: "A%20B" },
      { kind: "program", value: "A&B+C" },
      { kind: "program", value: "__null__" }, // literal "__null__" ≠ sentinel
      { kind: "program", value: "unassigned" },
    ];
    for (const f of cases) {
      const token = serializeCategoryFilterToken(f);
      expect(token).not.toBe(null);
      expect(parseCategoryFilterToken(token)).toEqual(f);
    }
  });
});

/* ============== (C) query apply — switch(kind) ============== */

describe("getLessonListForManagement — RPC params theo switch(filter.category.kind)", () => {
  // S2C3.11 hardening: management giờ gọi .rpc('get_lessons_for_management')
  // thay vì .from('lessons').select(...).eq()/.is()/.range(). Assertion đổi
  // sang kiểm RPC params (p_category_null + p_category_program) đúng với
  // kind của discriminated union.
  function rpcParams() {
    const call = lastRpcCalls.find(([name]) => name === "get_lessons_for_management");
    return call?.[1] ?? {};
  }

  it("{kind:'none'} → p_category_null=false, p_category_program=null", async () => {
    await getLessonListForManagement(baseFilter({ category: { kind: "none" } }));
    expect(rpcParams()).toMatchObject({ p_category_null: false, p_category_program: null });
  });

  it("{kind:'null'} → p_category_null=true, p_category_program=null", async () => {
    await getLessonListForManagement(baseFilter({ category: { kind: "null" } }));
    expect(rpcParams()).toMatchObject({ p_category_null: true, p_category_program: null });
  });

  it("{kind:'program', value:'CK1'} → p_category_null=false, p_category_program='CK1'", async () => {
    await getLessonListForManagement(baseFilter({ category: { kind: "program", value: "CK1" } }));
    expect(rpcParams()).toMatchObject({ p_category_null: false, p_category_program: "CK1" });
  });

  it("[Finding B] value='unassigned' literal → p_category_program='unassigned', p_category_null=false", async () => {
    await getLessonListForManagement(
      baseFilter({ category: { kind: "program", value: "unassigned" } }),
    );
    expect(rpcParams()).toMatchObject({
      p_category_null: false,
      p_category_program: "unassigned",
    });
  });

  it("value='__null__' literal → p_category_program='__null__' (string literal), p_category_null=false", async () => {
    await getLessonListForManagement(
      baseFilter({ category: { kind: "program", value: "__null__" } }),
    );
    expect(rpcParams()).toMatchObject({
      p_category_null: false,
      p_category_program: "__null__",
    });
  });

  it("Vietnamese value → p_category_program giữ nguyên tiếng Việt", async () => {
    await getLessonListForManagement(
      baseFilter({ category: { kind: "program", value: "Giáo viên" } }),
    );
    expect(rpcParams()).toMatchObject({ p_category_program: "Giáo viên" });
  });

  it("A_B vs A-B gọi RPC với giá trị DIFFERENT (không bị slug chung)", async () => {
    await getLessonListForManagement(baseFilter({ category: { kind: "program", value: "A_B" } }));
    const first = rpcParams().p_category_program;
    lastRpcCalls.length = 0;
    await getLessonListForManagement(baseFilter({ category: { kind: "program", value: "A-B" } }));
    const second = rpcParams().p_category_program;
    expect(first).toBe("A_B");
    expect(second).toBe("A-B");
    expect(first).not.toBe(second);
  });

  it("category + status + skill → RPC nhận cả 3 params, không che nhau", async () => {
    await getLessonListForManagement(
      baseFilter({
        category: { kind: "program", value: "VSTEP" },
        status: "active",
        skill: "writing",
      }),
    );
    expect(rpcParams()).toMatchObject({
      p_status: "active",
      p_skill: "writing",
      p_category_program: "VSTEP",
      p_category_null: false,
    });
  });
});

describe("getLessonListForStudent — switch(filter.category.kind)", () => {
  it("{kind:'none'} → không có program filter", async () => {
    await getLessonListForStudent(baseFilter({ category: { kind: "none" } }));
    expect(lastChainCalls.eq.filter(([c]) => c === "program")).toEqual([]);
    expect(lastChainCalls.is.filter(([c]) => c === "program")).toEqual([]);
  });

  it("{kind:'null'} → .is('program', null)", async () => {
    await getLessonListForStudent(baseFilter({ category: { kind: "null" } }));
    expect(lastChainCalls.is).toContainEqual(["program", null]);
  });

  it("{kind:'program', value:'CK1'} → .eq('program', 'CK1')", async () => {
    await getLessonListForStudent(baseFilter({ category: { kind: "program", value: "CK1" } }));
    expect(lastChainCalls.eq).toContainEqual(["program", "CK1"]);
  });

  it("[Finding B] value='unassigned' literal (student) → .eq, KHÔNG .is", async () => {
    await getLessonListForStudent(
      baseFilter({ category: { kind: "program", value: "unassigned" } }),
    );
    expect(lastChainCalls.eq).toContainEqual(["program", "unassigned"]);
    expect(lastChainCalls.is.filter(([c]) => c === "program")).toEqual([]);
  });

  it("student KHÔNG apply status (RLS mặc định active) dù filter.status khác 'all'", async () => {
    await getLessonListForStudent(
      baseFilter({ status: "archived", category: { kind: "program", value: "CK1" } }),
    );
    expect(lastChainCalls.eq.filter(([c]) => c === "status")).toEqual([]);
  });

  it("S2C3.12 — filter.kind='all' → KHÔNG apply .eq('kind')", async () => {
    await getLessonListForStudent(baseFilter({ kind: "all" }));
    expect(lastChainCalls.eq.filter(([c]) => c === "kind")).toEqual([]);
  });

  it("S2C3.12 — filter.kind='practice' → .eq('kind', 'practice')", async () => {
    await getLessonListForStudent(baseFilter({ kind: "practice" }));
    expect(lastChainCalls.eq).toContainEqual(["kind", "practice"]);
  });

  it("S2C3.12 — filter.kind='result' → .eq('kind', 'result')", async () => {
    await getLessonListForStudent(baseFilter({ kind: "result" }));
    expect(lastChainCalls.eq).toContainEqual(["kind", "result"]);
  });
});

/* ============== (D) URL round-trip với URLSearchParams ============== */

describe("URL round-trip: link → URLSearchParams decode → parser", () => {
  it("{kind:'program', value:'Life Pre-Int'} round-trip qua URLSearchParams", () => {
    const url = buildCategoryHref("/admin/lessons", "p:Life Pre-Int", {});
    // Simulate Next.js: parse query string
    const params = new URLSearchParams(url.split("?")[1]);
    const raw = params.get("category");
    expect(parseCategoryFilterToken(raw)).toEqual({
      kind: "program",
      value: "Life Pre-Int",
    });
  });

  it("Vietnamese program qua URL round-trip", () => {
    const url = buildCategoryHref("/teacher/lessons", "p:Giáo viên", {});
    const params = new URLSearchParams(url.split("?")[1]);
    expect(parseCategoryFilterToken(params.get("category"))).toEqual({
      kind: "program",
      value: "Giáo viên",
    });
  });

  it("Program có ký tự đặc biệt :/%/&/+ round-trip giữ nguyên", () => {
    for (const value of ["a:b:c", "A%20B", "A&B", "A+B", "x=y", "100%"]) {
      const url = buildCategoryHref("/student/lessons", `p:${value}`, {});
      const params = new URLSearchParams(url.split("?")[1]);
      expect(parseCategoryFilterToken(params.get("category"))).toEqual({
        kind: "program",
        value,
      });
    }
  });

  it("A_B và A-B round-trip giữ phân biệt", () => {
    const u1 = buildCategoryHref("/admin/lessons", "p:A_B", {});
    const u2 = buildCategoryHref("/admin/lessons", "p:A-B", {});
    const p1 = new URLSearchParams(u1.split("?")[1]).get("category");
    const p2 = new URLSearchParams(u2.split("?")[1]).get("category");
    expect(parseCategoryFilterToken(p1)).toEqual({ kind: "program", value: "A_B" });
    expect(parseCategoryFilterToken(p2)).toEqual({ kind: "program", value: "A-B" });
    expect(parseCategoryFilterToken(p1)).not.toEqual(parseCategoryFilterToken(p2));
  });

  it("{kind:'null'} round-trip qua URLSearchParams", () => {
    const url = buildCategoryHref("/admin/lessons", "__null__", {});
    const params = new URLSearchParams(url.split("?")[1]);
    expect(parseCategoryFilterToken(params.get("category"))).toEqual({ kind: "null" });
  });
});

/* ============== (E) buildCategoryHref — preserve + reset page ============== */

describe("buildCategoryHref — preserve filter + reset page", () => {
  it("basePath + category only khi params rỗng", () => {
    const url = buildCategoryHref("/admin/lessons", "p:CK1", {});
    const params = new URLSearchParams(url.split("?")[1]);
    expect(params.get("category")).toBe("p:CK1");
    expect(params.size).toBe(1);
  });

  it("preserve search", () => {
    const url = buildCategoryHref("/admin/lessons", "p:CK1", { search: "ielts" });
    const params = new URLSearchParams(url.split("?")[1]);
    expect(params.get("category")).toBe("p:CK1");
    expect(params.get("search")).toBe("ielts");
  });

  it("preserve skill + status (giá trị thực)", () => {
    const url = buildCategoryHref("/admin/lessons", "p:CK1", {
      status: "active",
      skill: "writing",
      search: "a",
    });
    const params = new URLSearchParams(url.split("?")[1]);
    expect(params.get("status")).toBe("active");
    expect(params.get("skill")).toBe("writing");
    expect(params.get("search")).toBe("a");
    expect(params.get("category")).toBe("p:CK1");
  });

  it("skill='all' / status='all' KHÔNG serialize", () => {
    const url = buildCategoryHref("/admin/lessons", "p:CK1", {
      status: "all",
      skill: "all",
    });
    expect(url).not.toContain("status=all");
    expect(url).not.toContain("skill=all");
  });

  it("KHÔNG kèm page (chọn category reset page 1)", () => {
    const url = buildCategoryHref("/admin/lessons", "p:CK1", { search: "writing" });
    expect(url).not.toContain("page=");
  });

  it("category='__null__' encode đúng (underscore unreserved RFC3986)", () => {
    const url = buildCategoryHref("/student/lessons", "__null__", {});
    const params = new URLSearchParams(url.split("?")[1]);
    expect(params.get("category")).toBe("__null__");
  });

  it("category code 'p:<value>' encode `:` thành %3A nhưng decode đúng", () => {
    const url = buildCategoryHref("/teacher/lessons", "p:CK1", { skill: "writing" });
    expect(url).toMatch(/^\/teacher\/lessons\?/);
    expect(url).toContain("category=p%3ACK1");
    expect(url).toContain("skill=writing");
    const params = new URLSearchParams(url.split("?")[1]);
    expect(params.get("category")).toBe("p:CK1"); // decode đúng
  });
});
