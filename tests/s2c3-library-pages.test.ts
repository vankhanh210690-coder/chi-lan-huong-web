// @vitest-environment node
/**
 * Regression test S2C3.10 vòng 2 — Shared Library UI cho 3 role.
 *
 * Codex vòng 1 bị FAIL vì chỉ `/student/lessons` dùng Library UI;
 * vòng 2 bắt buộc cả 3 route (admin / teacher / student) phải render
 * component chung với href + basePath đúng vai trò.
 *
 * Test chia 2 phần:
 *  (A) Static scan 3 page.tsx → verify import + basePath + href role-correct.
 *  (B) Unit test `getLibraryViewForCurrentUser()` với mock Supabase →
 *      verify program=NULL map "Chưa phân loại", stats không hard-code,
 *      sort group ổn định, counts chính xác.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = process.cwd();

const PAGES: { role: "admin" | "teacher" | "student"; path: string; basePath: string }[] = [
  {
    role: "admin",
    path: resolve(ROOT, "app/(dashboard)/admin/lessons/page.tsx"),
    basePath: "/admin/lessons",
  },
  {
    role: "teacher",
    path: resolve(ROOT, "app/(dashboard)/teacher/lessons/page.tsx"),
    basePath: "/teacher/lessons",
  },
  {
    role: "student",
    path: resolve(ROOT, "app/(dashboard)/student/lessons/page.tsx"),
    basePath: "/student/lessons",
  },
];

/* ===================== (A) STATIC SCAN ===================== */

/**
 * Vòng S2C3.11: student page redesign — dùng `LibraryHeroCompact` +
 * `CategoryChipStrip` + `CategoryChip` + `StudentLessonCardV2` thay cho
 * shared `LibraryShell` v2.
 *
 * Vòng S2C3.13 (04/12/2026): Admin bỏ shared LibraryShell → chuyển sang
 * `AdminShellV2` theo mockup cô Hương (logo kem, panel kem, button vàng).
 * Teacher vẫn dùng shared library UI vì chưa có mockup redesign riêng.
 *
 * Static scan dưới chia 3 nhánh:
 *  - Admin: dùng AdminShellV2 + category pills riêng; KHÔNG import LibraryShell.
 *  - Teacher: giữ `LibraryShell` + friends như vòng 3.
 *  - Student: bộ component redesign + ẩn nhóm giáo viên khỏi chip strip.
 */

const SHARED_PAGES = PAGES.filter((p) => p.role === "teacher");

describe("Shared Library UI — admin + teacher giữ LibraryShell (vòng 3 contract)", () => {
  for (const { role, path, basePath } of SHARED_PAGES) {
    describe(`/${role}/lessons`, () => {
      const src = readFileSync(path, "utf8");

      it("import LibraryShell từ components/library", () => {
        expect(src).toMatch(/from\s+["']@\/components\/library\/library-shell["']/);
        expect(src).toMatch(/\bLibraryShell\b/);
      });

      it("import LibraryHero", () => {
        expect(src).toMatch(/from\s+["']@\/components\/library\/library-hero["']/);
        expect(src).toMatch(/\bLibraryHero\b/);
      });

      it("import CategoryCard", () => {
        expect(src).toMatch(/from\s+["']@\/components\/library\/category-card["']/);
        expect(src).toMatch(/\bCategoryCard\b/);
      });

      it("import CategoryGroup", () => {
        expect(src).toMatch(/from\s+["']@\/components\/library\/category-group["']/);
        expect(src).toMatch(/\bCategoryGroup\b/);
      });

      it("import StatsBar", () => {
        expect(src).toMatch(/from\s+["']@\/components\/library\/stats-bar["']/);
        expect(src).toMatch(/\bStatsBar\b/);
      });

      it("import getLibraryViewForCurrentUser từ lib/library/queries", () => {
        expect(src).toMatch(/from\s+["']@\/lib\/library\/queries["']/);
        expect(src).toMatch(/\bgetLibraryViewForCurrentUser\b/);
      });

      it("render <LibraryShell>", () => {
        expect(src).toMatch(/<LibraryShell[\s\n]/);
      });

      it("href category trỏ đúng route của role (buildCategoryHref với basePath đúng)", () => {
        expect(src).toMatch(
          new RegExp(`buildCategoryHref\\(\\s*["']${basePath}["']\\s*,\\s*cat\\.code`),
        );
        for (const other of PAGES) {
          if (other.role === role) continue;
          const leak = new RegExp(`buildCategoryHref\\(\\s*["']${other.basePath}["']`);
          expect(src).not.toMatch(leak);
        }
      });

      it("groupLabels có 'Chưa phân loại' cho group 'khac'", () => {
        expect(src).toMatch(/khac:\s*["']Chưa phân loại["']/);
      });

      it("render tất cả 4 group theo đúng thứ tự: lop-hoc, on-thi, giao-vien, khac", () => {
        expect(src).toMatch(
          /\[\s*["']lop-hoc["']\s*,\s*["']on-thi["']\s*,\s*["']giao-vien["']\s*,\s*["']khac["']\s*\]/,
        );
      });

      it("preserve state phân trang (page + totalPages + basePath)", () => {
        expect(src).toMatch(/<LessonsPagination[\s\S]*?basePath=["']/);
        expect(src).toMatch(new RegExp(`basePath=["']${basePath}["']`));
      });
    });
  }
});

describe("Student redesign S2C3.11 — chip strip + lesson card v2", () => {
  const { path, basePath } = PAGES.find((p) => p.role === "student")!;
  const src = readFileSync(path, "utf8");

  it("import LibraryHeroCompact (banner full-width thay sidebar)", () => {
    expect(src).toMatch(/from\s+["']@\/components\/library\/library-hero-compact["']/);
    expect(src).toMatch(/\bLibraryHeroCompact\b/);
  });

  it("import CategoryChipStrip + CategoryChip", () => {
    expect(src).toMatch(/from\s+["']@\/components\/library\/category-chip-strip["']/);
    expect(src).toMatch(/from\s+["']@\/components\/library\/category-chip["']/);
    expect(src).toMatch(/\bCategoryChipStrip\b/);
    expect(src).toMatch(/\bCategoryChip\b/);
  });

  it("import StudentLessonCardV2 (bỏ card v1)", () => {
    expect(src).toMatch(/from\s+["']@\/components\/lessons\/student-lesson-card-v2["']/);
    expect(src).toMatch(/\bStudentLessonCardV2\b/);
  });

  it("KHÔNG còn import LibraryShell / CategoryGroup / CategoryCard / StatsBar / LibraryHero", () => {
    expect(src).not.toMatch(/\bLibraryShell\b/);
    expect(src).not.toMatch(/\bCategoryGroup\b/);
    expect(src).not.toMatch(/\bCategoryCard\b/);
    expect(src).not.toMatch(/\bStatsBar\b/);
    expect(src).not.toMatch(/from\s+["']@\/components\/library\/library-hero["']/);
  });

  it("Ẩn nhóm 'giao-vien' khỏi student chip strip (contract RLS)", () => {
    // Student order chỉ 3 nhóm: lop-hoc / on-thi / khac
    expect(src).toMatch(/\[\s*["']lop-hoc["']\s*,\s*["']on-thi["']\s*,\s*["']khac["']\s*\]/);
  });

  it("Vẫn dùng getLibraryViewForCurrentUser (data layer giữ nguyên)", () => {
    expect(src).toMatch(/\bgetLibraryViewForCurrentUser\b/);
  });

  it("href category trỏ đúng /student/lessons", () => {
    expect(src).toMatch(
      new RegExp(`buildCategoryHref\\(\\s*["']${basePath}["']\\s*,\\s*cat\\.code`),
    );
    expect(src).not.toMatch(/buildCategoryHref\(\s*["']\/admin\/lessons["']/);
    expect(src).not.toMatch(/buildCategoryHref\(\s*["']\/teacher\/lessons["']/);
  });

  it("preserve state phân trang (basePath=/student/lessons)", () => {
    expect(src).toMatch(/<LessonsPagination[\s\S]*?basePath=["']\/student\/lessons["']/);
  });
});

describe("Admin + Teacher giữ chức năng quản lý (vòng 2 không được rút gọn)", () => {
  for (const { role, path } of PAGES.filter((p) => p.role !== "student")) {
    const src = readFileSync(path, "utf8");
    it(`/${role}/lessons: còn nút "+ Tạo bài giảng"`, () => {
      expect(src).toMatch(/\+ Tạo bài giảng/);
    });
    it(`/${role}/lessons: render LessonsFilterBar variant="management"`, () => {
      expect(src).toMatch(/<LessonsFilterBar[\s\S]*?variant=["']management["']/);
    });
    it(`/${role}/lessons: dùng ManagementLessonCard cho CRUD/archive link`, () => {
      expect(src).toMatch(/<ManagementLessonCard\b/);
    });
    it(`/${role}/lessons: giữ Alert cho loadError`, () => {
      expect(src).toMatch(/<Alert[\s\S]*?loadError\.kind\s*===\s*["']denied["']/);
    });
    it(`/${role}/lessons: có nhánh empty state khi list rỗng`, () => {
      // Admin V2 dùng inline panel kem; teacher giữ <EmptyState>. Kiểm cả hai.
      const hasEmpty =
        /<EmptyState\b/.test(src) ||
        /page\.items\.length\s*===\s*0/.test(src);
      expect(hasEmpty).toBe(true);
    });
  }
});

describe("Admin V2 (S2C3.13) — /admin/lessons tách khỏi shared LibraryShell", () => {
  const src = readFileSync(
    resolve(ROOT, "app/(dashboard)/admin/lessons/page.tsx"),
    "utf8",
  );

  it("KHÔNG import LibraryShell / LibraryHero / CategoryCard / CategoryGroup / StatsBar", () => {
    expect(src).not.toMatch(/\bLibraryShell\b/);
    expect(src).not.toMatch(/\bLibraryHero\b/);
    expect(src).not.toMatch(/\bCategoryCard\b/);
    expect(src).not.toMatch(/\bCategoryGroup\b/);
    expect(src).not.toMatch(/\bStatsBar\b/);
  });

  it("dùng AdminPageHeader của AdminShellV2", () => {
    expect(src).toMatch(/\bAdminPageHeader\b/);
    expect(src).toMatch(/from\s+["']@\/components\/shell\/admin-shell-v2["']/);
  });

  it("href category vẫn trỏ /admin/lessons (buildCategoryHref basePath đúng)", () => {
    expect(src).toMatch(/buildCategoryHref\(\s*["']\/admin\/lessons["']/);
    expect(src).not.toMatch(/buildCategoryHref\(\s*["']\/teacher\/lessons["']/);
    expect(src).not.toMatch(/buildCategoryHref\(\s*["']\/student\/lessons["']/);
  });

  it("vẫn dùng getLibraryViewForCurrentUser để lấy stats + categories", () => {
    expect(src).toMatch(/\bgetLibraryViewForCurrentUser\b/);
  });
});

describe("Student giữ ràng buộc audience + RLS scope", () => {
  const src = readFileSync(PAGES[2].path, "utf8");
  it("dùng getLessonListForStudent (RLS student scope)", () => {
    expect(src).toMatch(/\bgetLessonListForStudent\b/);
  });
  it("KHÔNG dùng getLessonListForManagement (admin/teacher scope)", () => {
    expect(src).not.toMatch(/\bgetLessonListForManagement\b/);
  });
  it("dùng StudentLessonCardV2 (vòng 11), KHÔNG ManagementLessonCard", () => {
    expect(src).toMatch(/\bStudentLessonCardV2\b/);
    expect(src).not.toMatch(/\bManagementLessonCard\b/);
  });
  it("LessonsFilterBar variant='student' (không có status filter)", () => {
    expect(src).toMatch(/variant=["']student["']/);
  });
});

/* ===================== (B) QUERY UNIT TEST ===================== */

// S2C3.11 hardening v2: `getLibraryViewForCurrentUser` dùng cả `.from("lessons").select("program")`
// (column grant) + `.rpc("library_view_stats_for_current_user")` (SECURITY DEFINER).
// Mock bây giờ serve 2 kênh: program rows + stats row.
type MockProgramRow = { program: string | null };
type MockStatsRow = {
  total_resources: number;
  teacher_only: number;
  total_links: number;
};

function mockSupabaseWithRows(
  rows: Array<{ program: string | null; source_url_present?: boolean | null }>,
  error: unknown = null,
) {
  // Legacy adapter: tests pass rows với `source_url_present` để tính total_links.
  // v2 implementation lấy total_links từ RPC → derive stats row từ fixture.
  const programRows: MockProgramRow[] = rows.map((r) => ({ program: r.program }));
  const statsRow: MockStatsRow = {
    total_resources: rows.length,
    teacher_only: 0,
    total_links: rows.filter((r) => r.source_url_present === true).length,
  };
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockResolvedValue({ data: programRows, error }),
  };
  const rpc = vi.fn().mockResolvedValue({
    data: error ? [] : [statsRow],
    error: error ?? null,
  });
  return {
    from: vi.fn().mockReturnValue(builder),
    rpc,
  };
}

describe("getLibraryViewForCurrentUser — program=NULL + sort + stats", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("program=NULL → category 'Chưa phân loại' group 'khac' với count đúng", async () => {
    const client = mockSupabaseWithRows([
      { program: null, source_url_present: false },
      { program: null, source_url_present: true },
      { program: "CK1", source_url_present: false },
    ]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    const unassigned = view.categories.find((c) => c.code === "__null__");
    expect(unassigned).toBeDefined();
    expect(unassigned!.display_name).toBe("Chưa phân loại");
    expect(unassigned!.group).toBe("khac");
    expect(unassigned!.count).toBe(2);
  });

  it("sort group theo thứ tự lop-hoc → on-thi → giao-vien → khac", async () => {
    const client = mockSupabaseWithRows([
      { program: null, source_url_present: false },
      { program: "Giáo viên", source_url_present: false },
      { program: "VSTEP", source_url_present: false },
      { program: "CK1", source_url_present: false },
    ]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    const groups = view.categories.map((c) => c.group);
    expect(groups).toEqual(["lop-hoc", "on-thi", "giao-vien", "khac"]);
  });

  it("stats.total_resources = số row, total_links = row có source_url_present=true", async () => {
    const client = mockSupabaseWithRows([
      { program: "CK1", source_url_present: true },
      { program: "CK1", source_url_present: true },
      { program: "CH", source_url_present: false },
      { program: null, source_url_present: true },
    ]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    expect(view.stats.total_resources).toBe(4);
    expect(view.stats.total_links).toBe(3);
  });

  it("stats.teacher_only = 0 vòng này (chưa có audience column — chưa migration 009)", async () => {
    const client = mockSupabaseWithRows([{ program: "CK1", source_url_present: false }]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    expect(view.stats.teacher_only).toBe(0);
  });

  it("empty rows → categories = [], stats toàn 0", async () => {
    const client = mockSupabaseWithRows([]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    expect(view.categories).toEqual([]);
    expect(view.stats).toEqual({ total_resources: 0, teacher_only: 0, total_links: 0 });
  });

  it("Supabase error → fail-closed, trả empty (không throw)", async () => {
    const client = mockSupabaseWithRows([], { message: "RLS denied" });
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    expect(view.categories).toEqual([]);
    expect(view.stats.total_resources).toBe(0);
  });

  it("[Vòng 5] program có space giữ nguyên trong code (không slug lossy)", async () => {
    const client = mockSupabaseWithRows([{ program: "Life Pre-Int", source_url_present: false }]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    const cat = view.categories[0];
    expect(cat.code).toBe("p:Life Pre-Int");
    expect(cat.display_name).toBe("Life Pre-Int");
    expect(cat.group).toBe("lop-hoc");
  });

  it("[Finding B vòng 5] program literally='unassigned' → code 'p:unassigned' KHÁC sentinel '__null__'", async () => {
    const client = mockSupabaseWithRows([
      { program: "unassigned", source_url_present: false },
      { program: null, source_url_present: false },
    ]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    const literal = view.categories.find((c) => c.display_name === "unassigned");
    const nullBucket = view.categories.find((c) => c.code === "__null__");
    expect(literal).toBeDefined();
    expect(nullBucket).toBeDefined();
    expect(literal!.code).toBe("p:unassigned");
    expect(literal!.code).not.toBe("__null__");
    expect(nullBucket!.display_name).toBe("Chưa phân loại");
    expect(literal!.count).toBe(1);
    expect(nullBucket!.count).toBe(1);
  });

  it("[Vòng 5] program có underscore KHÔNG bị slug — giữ nguyên để .eq exact match", async () => {
    const client = mockSupabaseWithRows([{ program: "my_program_v1", source_url_present: false }]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    // Vòng 5 bỏ slugify — code = `p:${program_raw}`.
    expect(view.categories[0].code).toBe("p:my_program_v1");
    expect(view.categories[0].display_name).toBe("my_program_v1");
  });

  it("[Vòng 5] A_B và A-B là 2 program distinct — không bị slug chung", async () => {
    const client = mockSupabaseWithRows([
      { program: "A_B", source_url_present: false },
      { program: "A-B", source_url_present: false },
    ]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    const codes = view.categories.map((c) => c.code).sort();
    expect(codes).toContain("p:A_B");
    expect(codes).toContain("p:A-B");
    expect(view.categories.length).toBe(2); // 2 bucket distinct
  });

  it("[Vòng 5] Vietnamese program giữ nguyên trong code", async () => {
    const client = mockSupabaseWithRows([{ program: "Giáo viên", source_url_present: false }]);
    vi.doMock("@/lib/supabase/server", () => ({
      createSupabaseServerClient: async () => client,
    }));
    const mod = await import("@/lib/library/queries");
    const view = await mod.getLibraryViewForCurrentUser();

    expect(view.categories[0].code).toBe("p:Giáo viên");
    expect(view.categories[0].display_name).toBe("Giáo viên");
  });

  it("[Vòng 5] categoryCodeForNullProgram = '__null__' export được dùng", async () => {
    const mod = await import("@/lib/library/queries");
    expect(mod.categoryCodeForNullProgram).toBe("__null__");
    expect(mod.categoryCodeForProgram("CK1")).toBe("p:CK1");
  });
});
