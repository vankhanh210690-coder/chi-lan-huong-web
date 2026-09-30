// Guardrail S2C3 platform — cấm ghi trực tiếp 3 bảng bài giảng từ mọi
// module lesson-related.
//
// Scope scan (tự mở rộng khi thư mục xuất hiện — hoạt động dù chưa có):
//  - lib/lessons (platform layer, phiên này tạo)
//  - app/(dashboard)/<role>/lessons (UI layer, phiên UI tạo sau)
//  - components/lessons (UI layer, phiên UI tạo sau)
//
// Cấm: `.from("<lesson_table>")` + phía sau (cùng statement) có
//   `.insert|.update|.delete|.upsert(`. KHÔNG cấm SELECT hợp lệ.
//
// Codex vòng 2 mục II:
//   - Bỏ cờ `g` trong regex — cờ global giữ lastIndex, có thể bỏ sót
//     vi phạm khi tái sử dụng qua nhiều `.test(content)`.
//   - Không giới hạn `{0,200}` (né được bằng chain dài). Thay bằng cách
//     split content theo `;` hoặc dòng trống để lấy statement — chain
//     multi-line trong cùng statement vẫn khớp; chain sang statement
//     khác không khớp nhầm.
//   - Detector bắt: cùng dòng, xuống dòng, generic `.from<T>(...)`,
//     nháy đơn/kép/backtick, chain dài > 200 ký tự.
//   - Detector KHÔNG false-positive `.select(...)` hoặc `.rpc(...)`.
//
// Cấm thêm:
//  - Import createSupabaseAdminClient từ bất kỳ file lesson-related nào.
//  - Chuỗi SUPABASE_SERVICE_ROLE_KEY xuất hiện trong lesson-related.
//
// Đường ghi chính thức DUY NHẤT là 8 RPC S2C2 gọi qua lib/lessons/rpc.ts.

import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = process.cwd();

const SCAN_DIRS: string[] = [
  resolve(ROOT, "lib/lessons"),
  resolve(ROOT, "app/(dashboard)/admin/lessons"),
  resolve(ROOT, "app/(dashboard)/teacher/lessons"),
  resolve(ROOT, "app/(dashboard)/student/lessons"),
  resolve(ROOT, "components/lessons"),
];

const LESSON_TABLES = ["lessons", "lesson_class_permissions", "lesson_user_permissions"] as const;

const WRITE_VERBS = ["insert", "update", "delete", "upsert"] as const;

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  const stat = statSync(dir);
  if (!stat.isDirectory()) return out;
  for (const name of readdirSync(dir)) {
    const p = resolve(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

function collectFiles(): string[] {
  const files: string[] = [];
  for (const dir of SCAN_DIRS) walk(dir, files);
  return files;
}

/**
 * Split content thành các statement rời để mỗi lần scan chỉ nằm trong
 * cùng một chain fluent. Ngăn tách:
 *  - `;` (kết thúc statement TS/JS chuẩn).
 *  - Dòng trống (`\n\s*\n`) — style chuẩn tách logical block.
 * Không split bên trong string literal — chấp nhận đơn giản hoá: các
 * file lesson-related không có `;` trong string lớn để nhầm.
 */
export function splitStatements(content: string): string[] {
  return content.split(/;\s*(?=\S)|\n[ \t]*\n+/);
}

const TABLE_PATTERN = LESSON_TABLES.join("|");
const VERB_PATTERN = WRITE_VERBS.join("|");

/**
 * Match `.from(<generic>?)("<table>"|'<table>'|\`<table>\`)`.
 * KHÔNG cờ `g` — chỉ cần tìm sự tồn tại đầu tiên trong 1 statement.
 */
const FROM_TABLE_RE = new RegExp(
  `\\.from(?:\\s*<[^>]+>)?\\s*\\(\\s*(['"\`])(${TABLE_PATTERN})\\1\\s*\\)`,
);

/**
 * Match `.<verb>(<generic>?)(` — verb write. Không cờ `g`.
 */
const WRITE_VERB_RE = new RegExp(`\\.(${VERB_PATTERN})\\s*(?:<[^>]+>)?\\s*\\(`);

export interface LessonWriteHit {
  table: string;
  verb: string;
}

/**
 * Trả về danh sách vi phạm trong `content`. Với mỗi statement:
 *   - Tìm `.from("<lesson_table>")` (nếu có).
 *   - Kiểm phần sau `from(...)` có `.<verb>(` không.
 * Nếu cả 2 khớp → 1 hit `{ table, verb }`.
 *
 * Không dùng cờ `g` → không tồn tại lastIndex leak giữa các lần test.
 */
export function findLessonWriteViolations(content: string): LessonWriteHit[] {
  const hits: LessonWriteHit[] = [];
  for (const stmt of splitStatements(content)) {
    const fromMatch = FROM_TABLE_RE.exec(stmt);
    if (!fromMatch) continue;
    const rest = stmt.slice(fromMatch.index + fromMatch[0].length);
    const verbMatch = WRITE_VERB_RE.exec(rest);
    if (verbMatch) {
      hits.push({ table: fromMatch[2], verb: verbMatch[1] });
    }
  }
  return hits;
}

/* -------------------------------------------------------- Repo scan */

describe("S2C3 — không ghi trực tiếp bảng bài giảng từ module lesson-related", () => {
  const files = collectFiles();

  it("có ít nhất 1 file được scan (lib/lessons phải tồn tại ở phiên platform)", () => {
    // Sau khi UI branch merge, các thư mục UI cũng sẽ được cover mà không
    // cần sửa test.
    expect(files.length).toBeGreaterThan(0);
  });

  it("không có file nào vi phạm insert/update/delete/upsert trực tiếp trên 3 bảng lesson", () => {
    const violations: Array<{ file: string; hits: LessonWriteHit[] }> = [];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      const hits = findLessonWriteViolations(content);
      if (hits.length > 0) {
        violations.push({ file: file.replace(ROOT + "/", ""), hits });
      }
    }
    expect(violations, `File vi phạm:\n${JSON.stringify(violations, null, 2)}`).toEqual([]);
  });

  it("không import createSupabaseAdminClient từ module lesson-related", () => {
    const hits: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      if (/createSupabaseAdminClient|@\/lib\/supabase\/admin/.test(content)) {
        hits.push(file.replace(ROOT + "/", ""));
      }
    }
    expect(hits).toEqual([]);
  });

  it("không nhắc SUPABASE_SERVICE_ROLE_KEY trong module lesson-related", () => {
    const hits: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      if (/SUPABASE_SERVICE_ROLE_KEY/.test(content)) {
        hits.push(file.replace(ROOT + "/", ""));
      }
    }
    expect(hits).toEqual([]);
  });
});

/* -------------------------------------------------------- Detector self-tests */

/**
 * Codex vòng 2 mục II: chứng minh detector đúng bằng chuỗi mẫu, độc lập
 * với việc file thật có vi phạm hay không. Bao phủ:
 *  - Cùng dòng, xuống dòng, chain > 200 ký tự.
 *  - Generic `.from<T>(...)`.
 *  - Nháy đơn / kép / backtick.
 *  - `.select` và `.rpc` không bị flag nhầm.
 *  - Nhiều lần scan liên tiếp không bị lastIndex leak (side-effect test).
 */
describe("S2C3 — detector self-tests", () => {
  const T = "lessons";
  const T2 = "lesson_class_permissions";
  const T3 = "lesson_user_permissions";

  it("bắt insert/update/delete/upsert trên cả 3 bảng — cùng dòng", () => {
    for (const tbl of [T, T2, T3]) {
      for (const verb of ["insert", "update", "delete", "upsert"] as const) {
        const src = `supabase.from("${tbl}").${verb}({ x: 1 })`;
        const hits = findLessonWriteViolations(src);
        expect(hits, `case ${tbl}.${verb}`).toEqual([{ table: tbl, verb }]);
      }
    }
  });

  it("bắt khi chain trải qua nhiều dòng", () => {
    const src = `
      const q = supabase
        .from("lessons")
        .insert({ x: 1 })
        .select()
    `;
    const hits = findLessonWriteViolations(src);
    expect(hits).toEqual([{ table: "lessons", verb: "insert" }]);
  });

  it("bắt chain dài hơn 200 ký tự", () => {
    const filler = ".foo()".repeat(60); // ~360 ký tự
    const src = `supabase.from("lessons")${filler}.update({ x: 1 })`;
    expect(src.length).toBeGreaterThan(200);
    const hits = findLessonWriteViolations(src);
    expect(hits).toEqual([{ table: "lessons", verb: "update" }]);
  });

  it("bắt khi có generic type: .from<T>(...) và .update<T>(...)", () => {
    const src = `supabase.from<Row>("lesson_class_permissions").update<Patch>({ x: 1 })`;
    expect(findLessonWriteViolations(src)).toEqual([
      { table: "lesson_class_permissions", verb: "update" },
    ]);
  });

  it("bắt với backtick literal", () => {
    const src = "supabase.from(`lessons`).delete()";
    expect(findLessonWriteViolations(src)).toEqual([{ table: "lessons", verb: "delete" }]);
  });

  it("bắt với single quote", () => {
    const src = `supabase.from('lesson_user_permissions').upsert({ y: 2 })`;
    expect(findLessonWriteViolations(src)).toEqual([
      { table: "lesson_user_permissions", verb: "upsert" },
    ]);
  });

  it("KHÔNG bắt .select() hợp lệ", () => {
    const src = `supabase.from("lessons").select("id,title").eq("id", x)`;
    expect(findLessonWriteViolations(src)).toEqual([]);
  });

  it("KHÔNG bắt .rpc() hợp lệ (dù có tên bảng trong param string khác)", () => {
    const src = `supabase.rpc("create_lesson", { p_title: "x", p_slug: "lessons" })`;
    expect(findLessonWriteViolations(src)).toEqual([]);
  });

  it("KHÔNG bắt bảng ngoài lesson (ví dụ classes.insert vẫn allowed ở đây)", () => {
    const src = `supabase.from("classes").insert({ x: 1 })`;
    expect(findLessonWriteViolations(src)).toEqual([]);
  });

  it("statement khác nhau: read xong ; write bảng khác — KHÔNG nhầm", () => {
    const src = `supabase.from("lessons").select("id"); supabase.from("classes").insert({})`;
    expect(findLessonWriteViolations(src)).toEqual([]);
  });

  it("statement khác nhau: read lesson xong ; write lesson thật sự — VẪN bắt được write", () => {
    const src = `supabase.from("lessons").select("id"); supabase.from("lessons").delete().eq("id", x)`;
    const hits = findLessonWriteViolations(src);
    expect(hits).toEqual([{ table: "lessons", verb: "delete" }]);
  });

  it("nhiều lần scan liên tiếp KHÔNG bị ảnh hưởng lastIndex", () => {
    const bad = `supabase.from("lessons").insert({})`;
    const good = `supabase.from("lessons").select("id")`;
    // Chạy đan xen nhiều lần — nếu regex có cờ g và lastIndex leak, kết
    // quả sẽ dao động giữa các lần.
    for (let i = 0; i < 5; i += 1) {
      expect(findLessonWriteViolations(bad)).toEqual([{ table: "lessons", verb: "insert" }]);
      expect(findLessonWriteViolations(good)).toEqual([]);
    }
  });

  it("splitStatements chia đúng theo ; và dòng trống", () => {
    const src = `a();\nb();\n\nc()`;
    const parts = splitStatements(src);
    expect(parts.length).toBeGreaterThanOrEqual(3);
  });
});
