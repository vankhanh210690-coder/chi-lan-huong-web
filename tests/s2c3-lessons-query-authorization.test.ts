// Codex S2C3 vòng 2 mục III — chứng minh manager guard:
//
//  - anonymous / missing-profile / inactive / invalid-role / active student
//    KHÔNG được đi qua getLessonListForManagement + getLessonDetailForManagement.
//    Supabase client KHÔNG được khởi tạo (createSupabaseServerClient chưa gọi
//    một lần) khi guard chặn.
//  - active teacher + active admin ĐƯỢC đi tiếp, Supabase client được tạo,
//    query chạy đúng bảng `lessons`.
//  - `getLessonDetail` (tên cũ) KHÔNG còn export.
//  - Cột student column set KHÔNG chứa source_url / slug / created_by /
//    updated_at / archived_at.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const { sessionMock, serverClientFactoryMock, rangeFinalMock, maybeSingleMock } = vi.hoisted(
  () => ({
    sessionMock: vi.fn(),
    serverClientFactoryMock: vi.fn(),
    rangeFinalMock: vi.fn(),
    maybeSingleMock: vi.fn(),
  }),
);

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: serverClientFactoryMock,
}));

import {
  getLessonListForManagement,
  getLessonDetailForManagement,
  LESSON_COLUMNS_FOR_STUDENT,
  LESSON_COLUMNS_FULL,
  LessonQueryError,
} from "@/lib/lessons/queries";
import type { LessonListFilter } from "@/lib/lessons/types";
import { DEFAULT_PAGE_SIZE } from "@/lib/lessons/types";

const FILTER: LessonListFilter = {
  status: "all",
  skill: "all",
  search: "",
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  category: { kind: "none" },
  kind: "all",
};

const LESSON_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";

/**
 * Fake chain builder cho `.from().select().eq().is().in().or().order().range()
 * .maybeSingle()`. Mỗi method trả về chính nó ngoại trừ `range` và
 * `maybeSingle` — 2 điểm terminal đọc từ `*Mock`. Đủ để cover
 * getLessonListForManagement, count queries và getLessonDetailForManagement.
 */
function fakeChain() {
  const chain: Record<string, unknown> = {};
  const passthrough = () => chain;
  chain.select = passthrough;
  chain.eq = passthrough;
  chain.is = passthrough;
  chain.in = passthrough;
  chain.or = passthrough;
  chain.order = passthrough;
  chain.range = (...args: unknown[]) => rangeFinalMock(...args);
  chain.maybeSingle = () => maybeSingleMock();
  return chain;
}

function fakeSupabaseClient() {
  const fromMock = vi.fn(() => fakeChain());
  const rpcMock = vi.fn();
  const client = { from: fromMock, rpc: rpcMock };
  return { client, fromMock, rpcMock };
}

beforeEach(() => {
  sessionMock.mockReset();
  serverClientFactoryMock.mockReset();
  rangeFinalMock.mockReset();
  maybeSingleMock.mockReset();
});

/* -------------------------------------------------------- Deny cases */

describe("getLessonListForManagement — chặn khi không phải admin/teacher active", () => {
  const denyCases: Array<{
    label: string;
    ctx: unknown;
  }> = [
    { label: "anonymous", ctx: { status: "anonymous", user: null } },
    { label: "missing-profile", ctx: { status: "missing-profile", user: null } },
    { label: "inactive", ctx: { status: "inactive", user: null } },
    { label: "invalid-role", ctx: { status: "invalid-role", user: null } },
    {
      label: "active student",
      ctx: {
        status: "active",
        user: { id: USER_ID },
        role: "student",
        fullName: "Học viên",
        isActive: true,
      },
    },
  ];

  for (const c of denyCases) {
    it(`${c.label} → LessonQueryError kind='denied', supabase client KHÔNG được tạo`, async () => {
      sessionMock.mockResolvedValueOnce(c.ctx);
      // Không setup serverClientFactoryMock — nếu bị gọi sẽ trả undefined và
      // test sẽ dễ dàng nhận ra (throw trước hoặc client=undefined). Nhưng
      // cách chắc chắn hơn: assert serverClientFactoryMock.mock.calls.length.

      let caught: unknown;
      try {
        await getLessonListForManagement(FILTER);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(LessonQueryError);
      if (caught instanceof LessonQueryError) {
        expect(caught.kind).toBe("denied");
      }
      expect(serverClientFactoryMock).not.toHaveBeenCalled();
    });
  }
});

describe("getLessonDetailForManagement — cùng manager guard", () => {
  const denyCases = [
    { label: "anonymous", ctx: { status: "anonymous", user: null } },
    {
      label: "active student",
      ctx: {
        status: "active",
        user: { id: USER_ID },
        role: "student",
        fullName: "Học viên",
        isActive: true,
      },
    },
  ];

  for (const c of denyCases) {
    it(`${c.label} → denied, supabase client KHÔNG được tạo`, async () => {
      sessionMock.mockResolvedValueOnce(c.ctx);

      let caught: unknown;
      try {
        await getLessonDetailForManagement(LESSON_ID);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(LessonQueryError);
      if (caught instanceof LessonQueryError) {
        expect(caught.kind).toBe("denied");
      }
      expect(serverClientFactoryMock).not.toHaveBeenCalled();
    });
  }
});

/* -------------------------------------------------------- Allow cases */

describe("Manager active → guard cho đi tiếp, tạo Supabase client, query lessons", () => {
  const allowCases = [
    {
      label: "active teacher",
      ctx: {
        status: "active",
        user: { id: USER_ID },
        role: "teacher",
        fullName: "Giáo viên",
        isActive: true,
      },
    },
    {
      label: "active admin",
      ctx: {
        status: "active",
        user: { id: USER_ID },
        role: "admin",
        fullName: "Quản trị",
        isActive: true,
      },
    },
  ];

  for (const c of allowCases) {
    it(`${c.label} — getLessonListForManagement gọi .rpc("get_lessons_for_management") và trả empty page an toàn`, async () => {
      sessionMock.mockResolvedValueOnce(c.ctx);
      const { client, rpcMock } = fakeSupabaseClient();
      serverClientFactoryMock.mockResolvedValueOnce(client);
      rpcMock.mockResolvedValueOnce({ data: [], error: null });

      const page = await getLessonListForManagement(FILTER);
      expect(serverClientFactoryMock).toHaveBeenCalledTimes(1);
      // S2C3.11 hardening: direct SELECT bị REVOKE → đọc qua SECURITY DEFINER RPC.
      expect(rpcMock).toHaveBeenCalledWith(
        "get_lessons_for_management",
        expect.objectContaining({
          p_status: FILTER.status,
          p_skill: FILTER.skill,
          p_category_null: false,
          p_category_program: null,
          p_limit: FILTER.pageSize,
        }),
      );
      expect(page.items).toEqual([]);
      expect(page.total).toBe(0);
    });

    it(`${c.label} — getLessonDetailForManagement gọi .rpc("get_lesson_for_management")`, async () => {
      sessionMock.mockResolvedValueOnce(c.ctx);
      const { client, rpcMock } = fakeSupabaseClient();
      serverClientFactoryMock.mockResolvedValueOnce(client);
      rpcMock.mockResolvedValueOnce({ data: [], error: null });

      const detail = await getLessonDetailForManagement(LESSON_ID);
      expect(serverClientFactoryMock).toHaveBeenCalledTimes(1);
      expect(rpcMock).toHaveBeenCalledWith("get_lesson_for_management", {
        p_lesson_id: LESSON_ID,
      });
      expect(detail).toBeNull();
    });
  }
});

/* -------------------------------------------------------- Rename check */

describe("Rename & export surface", () => {
  const queriesFilePath = resolve(process.cwd(), "lib/lessons/queries.ts");
  const source = readFileSync(queriesFilePath, "utf8");

  it("KHÔNG còn tên `getLessonDetail` (chỉ có `getLessonDetailForManagement`)", () => {
    // Tìm định danh chính xác — không phải substring của tên mới.
    // Regex: word boundary trước, không có 'For' theo sau.
    const orphan = /export\s+(?:async\s+)?function\s+getLessonDetail(?!For)\b/;
    expect(orphan.test(source)).toBe(false);
  });

  it("có export getLessonDetailForManagement", () => {
    expect(/export\s+async\s+function\s+getLessonDetailForManagement\b/.test(source)).toBe(true);
  });

  it("có export getLessonListForManagement", () => {
    expect(/export\s+async\s+function\s+getLessonListForManagement\b/.test(source)).toBe(true);
  });

  it("có export getLessonListForStudent (không cần rename)", () => {
    expect(/export\s+async\s+function\s+getLessonListForStudent\b/.test(source)).toBe(true);
  });
});

/* -------------------------------------------------------- Column protection */

describe("Cột student column set KHÔNG chứa trường nhạy cảm", () => {
  const forbiddenForStudent = [
    "source_url",
    "slug",
    "created_by",
    "updated_at",
    "archived_at",
  ] as const;

  for (const col of forbiddenForStudent) {
    it(`LESSON_COLUMNS_FOR_STUDENT không chứa "${col}"`, () => {
      const set = new Set(LESSON_COLUMNS_FOR_STUDENT.split(",").map((s) => s.trim()));
      expect(set.has(col)).toBe(false);
    });
  }

  it("LESSON_COLUMNS_FULL (management) có source_url — chỉ dùng sau manager guard", () => {
    const set = new Set(LESSON_COLUMNS_FULL.split(",").map((s) => s.trim()));
    expect(set.has("source_url")).toBe(true);
  });
});

/* -------------------------------------------------------- Static exports audit */

describe("Không có exported query student trả LessonRow đầy đủ (source_url leak path)", () => {
  const queriesFilePath = resolve(process.cwd(), "lib/lessons/queries.ts");
  const source = readFileSync(queriesFilePath, "utf8");

  it("sau S2C3.11 hardening: KHÔNG còn .select(LESSON_COLUMNS_FULL) — management đi qua SECURITY DEFINER RPC", () => {
    // Trước hardening: 2 call site (list + detail management) dùng LESSON_COLUMNS_FULL
    // trong .select(). Sau mig 20261020120000 + refactor: cả 2 chuyển sang
    // .rpc('get_lessons_for_management' / 'get_lesson_for_management') —
    // sensitive cols không còn flow qua PostgREST SELECT ở app code.
    const matches = source.match(/\.select\(\s*LESSON_COLUMNS_FULL/g) ?? [];
    expect(matches.length).toBe(0);
    // Nhưng const vẫn export như type reference / future RPC return typing.
    expect(/export\s+const\s+LESSON_COLUMNS_FULL/.test(source)).toBe(true);
    // Management phải có đúng 2 RPC call (list + detail).
    expect(/\.rpc\(\s*["']get_lessons_for_management["']/.test(source)).toBe(true);
    expect(/\.rpc\(\s*["']get_lesson_for_management["']/.test(source)).toBe(true);
  });

  it("chỉ có getLessonListForStudent dùng LESSON_COLUMNS_FOR_STUDENT", () => {
    const matches = source.match(/\.select\(\s*LESSON_COLUMNS_FOR_STUDENT/g) ?? [];
    expect(matches.length).toBe(1);
  });

  it("mọi hàm SELECT LESSON_COLUMNS_FULL phải có `await requireManagerSession()` trước đó", () => {
    // Tách theo function boundaries thô — mỗi hàm export async function ...
    const fnBlocks = source.split(/export\s+async\s+function\s+/g);
    for (const block of fnBlocks) {
      if (/\.select\(\s*LESSON_COLUMNS_FULL/.test(block)) {
        // Phần trước SELECT phải có requireManagerSession
        const idx = block.indexOf(".select(");
        const head = block.slice(0, idx);
        expect(
          /await\s+requireManagerSession\s*\(\s*\)/.test(head),
          `Hàm SELECT LESSON_COLUMNS_FULL thiếu manager guard:\n${block.slice(0, 400)}`,
        ).toBe(true);
      }
    }
  });
});
