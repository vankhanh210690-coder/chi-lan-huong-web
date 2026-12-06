/**
 * Đường ghi chính thức của S2B2 phải qua 6 RPC S2B1 — cấm client hay bất kỳ
 * file nào trong `app/(dashboard)/admin/classes/**` gọi `.from("classes")` /
 * `.from("class_memberships")` với `.insert/.update/.delete` (viết trực tiếp
 * bảng).
 *
 * Cấm import service-role client (createSupabaseAdminClient) trong module
 * "use client".
 *
 * Cấm dùng SUPABASE_SERVICE_ROLE_KEY trong client.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

const ADMIN_CLASSES_DIR = resolve(process.cwd(), "app/(dashboard)/admin/classes");
const LIB_CLASSES_DIR = resolve(process.cwd(), "lib/classes");
const COMPONENTS_DIR = resolve(process.cwd(), "components");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = resolve(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("S2B2 — không ghi trực tiếp bảng lớp/thành viên từ UI", () => {
  const files = [...walk(ADMIN_CLASSES_DIR), ...walk(LIB_CLASSES_DIR)];

  // Chỉ scan action/query/wrapper — bỏ file test/stubs (không có ở đây rồi).
  const patterns: Array<{ label: string; regex: RegExp }> = [
    {
      label: 'insert("classes"|"class_memberships")',
      regex: /\.from\(\s*['"](classes|class_memberships)['"]\s*\)\s*\.insert/,
    },
    {
      label: 'update("classes"|"class_memberships")',
      regex: /\.from\(\s*['"](classes|class_memberships)['"]\s*\)\s*\.update/,
    },
    {
      label: 'delete("classes"|"class_memberships")',
      regex: /\.from\(\s*['"](classes|class_memberships)['"]\s*\)\s*\.delete/,
    },
    {
      label: 'upsert("classes"|"class_memberships")',
      regex: /\.from\(\s*['"](classes|class_memberships)['"]\s*\)\s*\.upsert/,
    },
  ];

  for (const { label, regex } of patterns) {
    it(`không có ${label} trong S2B2 code`, () => {
      const offenders: string[] = [];
      for (const f of files) {
        const content = readFileSync(f, "utf8");
        if (regex.test(content)) offenders.push(f);
      }
      expect(offenders, `Có file dùng ${label}: ${offenders.join(", ")}`).toEqual([]);
    });
  }
});

describe("Không có service-role trong client bundle (S2B2)", () => {
  const candidateDirs = [ADMIN_CLASSES_DIR, LIB_CLASSES_DIR, COMPONENTS_DIR];
  const files: string[] = [];
  for (const d of candidateDirs) files.push(...walk(d));

  it('không có "use client" file nào import createSupabaseAdminClient', () => {
    const offenders: string[] = [];
    for (const f of files) {
      const content = readFileSync(f, "utf8");
      const isClient = /^\s*['"]use client['"]/m.test(content);
      if (isClient && /createSupabaseAdminClient/.test(content)) {
        offenders.push(f);
      }
    }
    expect(offenders, `Client component import admin client: ${offenders.join(", ")}`).toEqual([]);
  });

  it('không có "use client" file nào tham chiếu SUPABASE_SERVICE_ROLE_KEY', () => {
    const offenders: string[] = [];
    for (const f of files) {
      const content = readFileSync(f, "utf8");
      const isClient = /^\s*['"]use client['"]/m.test(content);
      if (isClient && /SUPABASE_SERVICE_ROLE_KEY/.test(content)) {
        offenders.push(f);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("6 RPC S2B1 được gọi qua wrapper — không rải chuỗi 'create_class' khắp UI", () => {
  const rpcNames = [
    "create_class",
    "update_class",
    "archive_class",
    "assign_teacher",
    "add_student",
    "end_membership",
  ];

  it("RPC name chỉ xuất hiện trong lib/classes/rpc.ts + audit_logs? kiểm tra tối thiểu", () => {
    // Không ép cứng "duy nhất trong 1 file" (test có thể tham chiếu tên).
    // Chỉ kiểm rằng KHÔNG có gọi supabase.rpc(<name>) trong file UI/client.
    const rpcCallers: Record<string, string[]> = {};
    for (const rpcName of rpcNames) {
      rpcCallers[rpcName] = [];
    }
    const files = [...walk(ADMIN_CLASSES_DIR), ...walk(LIB_CLASSES_DIR)];
    for (const f of files) {
      const content = readFileSync(f, "utf8");
      for (const rpcName of rpcNames) {
        const re = new RegExp(`\\.rpc\\(\\s*['"]${rpcName}['"]`);
        if (re.test(content)) rpcCallers[rpcName].push(f);
      }
    }
    for (const rpcName of rpcNames) {
      // Chỉ được gọi từ lib/classes/rpc.ts (1 nơi tập trung)
      expect(
        // Chuẩn hoá "\" → "/" để chạy đúng cả trên Windows.
        rpcCallers[rpcName].every((p) => p.replaceAll("\\", "/").endsWith("/lib/classes/rpc.ts")),
        `RPC ${rpcName} gọi ngoài lib/classes/rpc.ts: ${rpcCallers[rpcName].join(", ")}`,
      ).toBe(true);
    }
  });
});
