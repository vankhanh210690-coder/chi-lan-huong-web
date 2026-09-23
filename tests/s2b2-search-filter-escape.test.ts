/**
 * Kiểm hành vi escape/quote khi build chuỗi `.or()` cho tìm kiếm lớp — sau
 * khi Codex vòng 2 sửa mục II.
 *
 * Yêu cầu:
 *   - Không để `%`, `_`, `\`, `,`, `(`, `)`, `"`, `'` phá cấu trúc `.or()`.
 *   - Vẫn hỗ trợ tên/mã tiếng Việt và dấu cách bình thường.
 *   - Kiểm chuỗi filter thực tế đưa vào Supabase — không chỉ test normalize.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSearchOrFilter, escapeIlike, listClasses } from "@/lib/classes/queries";

describe("escapeIlike — escape SQL wildcard", () => {
  it("giữ nguyên chuỗi ASCII/tiếng Việt bình thường", () => {
    expect(escapeIlike("Lớp Toán 12A1")).toBe("Lớp Toán 12A1");
    expect(escapeIlike("hello world")).toBe("hello world");
  });
  it("escape % và _", () => {
    expect(escapeIlike("50% off")).toBe("50\\% off");
    expect(escapeIlike("under_score")).toBe("under\\_score");
  });
  it("escape backslash trước khi escape % (chống double-un-escape)", () => {
    expect(escapeIlike("\\%")).toBe("\\\\\\%");
  });
});

describe("buildSearchOrFilter — wrap giá trị trong dấu nháy đôi cho .or()", () => {
  it("chuỗi thường vẫn được wrap để phòng ngừa (mọi giá trị luôn wrap)", () => {
    const s = buildSearchOrFilter("Toán");
    expect(s).toBe('code.ilike."%Toán%",name.ilike."%Toán%"');
  });

  it("dấu phẩy trong search KHÔNG phá cú pháp .or()", () => {
    const s = buildSearchOrFilter("A,B");
    // Chuỗi filter chỉ có 1 dấu phẩy ngoài cùng để phân tách 2 điều kiện —
    // các dấu phẩy khác đều nằm trong `""`.
    expect(s).toBe('code.ilike."%A,B%",name.ilike."%A,B%"');
    // Đếm số dấu phẩy "thoát khỏi quotes" — chính xác 1 (phân tách hai
    // điều kiện code.ilike vs name.ilike).
    const outsideQuotes = countOutsideQuotes(s, ",");
    expect(outsideQuotes).toBe(1);
  });

  it("dấu ngoặc đơn/kép/nháy không thoát khỏi quotes", () => {
    const s = buildSearchOrFilter('(a"b)');
    // `"` bên trong search bị escape thành `\"`
    expect(s).toBe('code.ilike."%(a\\"b)%",name.ilike."%(a\\"b)%"');
    const parenOutside = countOutsideQuotes(s, "(");
    expect(parenOutside).toBe(0);
  });

  it("backslash trong search được double-escape (SQL) rồi lại escape (quote-string)", () => {
    // Người dùng gõ `\` (1 char). Pipeline 2 tầng:
    //  1. escapeIlike: `\` → `\\` (2 chars) để Postgres ilike coi là literal.
    //  2. wrapForOrValue: mỗi `\` → `\\` (nữa) → tổng 4 chars.
    // → chuỗi cuối `"%\\\\%"` (4 backslash chars trong quotes).
    // PostgREST parse quote → unescape `\\` → `\` → gửi `\%` (1 bs + %) xuống
    // Postgres → Postgres ilike coi `\%` là literal `%`.
    const s = buildSearchOrFilter("\\");
    // Actual string chứa 8 backslashes (4 mỗi pattern). Trong JS literal
    // dưới đây phải viết mỗi `\` là `\\`.
    expect(s).toBe('code.ilike."%\\\\\\\\%",name.ilike."%\\\\\\\\%"');
  });

  it("% và _ trong search bị escape trước khi wrap", () => {
    // Input `50%_test` — không có `\`.
    // 1. escapeIlike: `%` → `\%`, `_` → `\_` → `50\%\_test` (2 bs chars).
    // 2. wrapForOrValue: mỗi `\` → `\\` (nữa) → `50\\%\\_test` (4 bs chars).
    const s = buildSearchOrFilter("50%_test");
    // Actual chứa `"%50\\%\\_test%"` (4 bs chars trong quotes). JS literal:
    expect(s).toContain('"%50\\\\%\\\\_test%"');
  });

  it("chuỗi rỗng vẫn tạo filter hợp lệ (nhưng caller sẽ không gọi khi rỗng)", () => {
    const s = buildSearchOrFilter("");
    expect(s).toBe('code.ilike."%%",name.ilike."%%"');
  });
});

function countOutsideQuotes(input: string, char: string): number {
  let inside = false;
  let count = 0;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === "\\" && i + 1 < input.length) {
      // Bỏ qua ký tự escape kế tiếp
      i++;
      continue;
    }
    if (c === '"') {
      inside = !inside;
      continue;
    }
    if (!inside && c === char) count++;
  }
  return count;
}

/* -------------------------------------------------------------------------- */
/* listClasses integration — kiểm chuỗi thực tế được truyền vào .or()         */
/* -------------------------------------------------------------------------- */

const { serverClientMock } = vi.hoisted(() => ({ serverClientMock: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => serverClientMock(),
}));

function makeListClassesBuilder(finalRows: Array<Record<string, unknown>>, count = 0) {
  const orCalls: string[] = [];
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.eq = () => q;
  q.or = (arg: string) => {
    orCalls.push(arg);
    return q;
  };
  q.order = () => q;
  q.range = async () => ({ data: finalRows, error: null, count });
  return { q, orCalls };
}

beforeEach(() => {
  serverClientMock.mockReset();
});

describe("listClasses — chuỗi truyền vào .or() khi search có ký tự đặc biệt", () => {
  it("search 'A,B' → .or() nhận đúng chuỗi wrap trong quote (không phá cú pháp)", async () => {
    const b = makeListClassesBuilder([], 0);
    serverClientMock.mockReturnValueOnce({
      from: (table: string) => {
        if (table === "classes") return b.q;
        throw new Error(`unexpected table ${table}`);
      },
    });

    await listClasses({ status: "all", search: "A,B", page: 1, pageSize: 20 });
    expect(b.orCalls).toHaveLength(1);
    expect(b.orCalls[0]).toBe('code.ilike."%A,B%",name.ilike."%A,B%"');
  });

  it("search '50%' → % bị escape, chuỗi hợp lệ", async () => {
    const b = makeListClassesBuilder([], 0);
    serverClientMock.mockReturnValueOnce({
      from: () => b.q,
    });
    await listClasses({ status: "all", search: "50%", page: 1, pageSize: 20 });
    // 2 tầng escape (SQL + PostgREST quote) → actual chứa `50\\%` (2 bs chars).
    // JS literal `50\\\\%` = actual `50\\%`.
    expect(b.orCalls[0]).toContain("50\\\\%");
  });

  it("search có dấu ngoặc và dấu nháy → không phá cú pháp .or", async () => {
    const b = makeListClassesBuilder([], 0);
    serverClientMock.mockReturnValueOnce({ from: () => b.q });
    await listClasses({
      status: "all",
      search: '(A)"B',
      page: 1,
      pageSize: 20,
    });
    const s = b.orCalls[0];
    // `"` bên trong search bị escape thành `\"`; `(` và `)` nằm trong quotes
    expect(s).toBe('code.ilike."%(A)\\"B%",name.ilike."%(A)\\"B%"');
    // Chính xác 1 dấu phẩy phân tách 2 điều kiện, các ký tự khác đều
    // trong quote
    expect(countOutsideQuotes(s, ",")).toBe(1);
  });

  it("search tiếng Việt có dấu — giữ nguyên", async () => {
    const b = makeListClassesBuilder([], 0);
    serverClientMock.mockReturnValueOnce({ from: () => b.q });
    await listClasses({
      status: "all",
      search: "Ngữ pháp cơ bản",
      page: 1,
      pageSize: 20,
    });
    expect(b.orCalls[0]).toBe('code.ilike."%Ngữ pháp cơ bản%",name.ilike."%Ngữ pháp cơ bản%"');
  });

  it("search rỗng → không gọi .or() (không tìm kiếm)", async () => {
    const b = makeListClassesBuilder([], 0);
    serverClientMock.mockReturnValueOnce({ from: () => b.q });
    await listClasses({ status: "all", search: "", page: 1, pageSize: 20 });
    expect(b.orCalls).toHaveLength(0);
  });
});
