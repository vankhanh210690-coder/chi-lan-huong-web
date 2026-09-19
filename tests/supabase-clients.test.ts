/**
 * Static tests cho Supabase client layer.
 *
 * Bảo đảm không rò service-role key vào browser bundle và không tin role
 * từ client (docs/SECURITY.md §4.2, §12).
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readFile = (rel: string): string => readFileSync(resolve(process.cwd(), rel), "utf8");

describe("Supabase clients — separation server vs client", () => {
  it("browser.ts chỉ dùng biến NEXT_PUBLIC_* (không import service-role)", () => {
    const src = readFile("lib/supabase/browser.ts");
    expect(src).toMatch(/createBrowserClient/);
    expect(src).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(src).not.toMatch(/service_role/i);
    expect(src).not.toMatch(/from\s+["']server-only["']/);
  });

  it("server.ts dùng createServerClient + cookies async, KHÔNG import service-role", () => {
    const src = readFile("lib/supabase/server.ts");
    expect(src).toMatch(/createServerClient/);
    expect(src).toMatch(/from\s+["']next\/headers["']/);
    expect(src).toMatch(/await\s+cookies\(\)/);
    expect(src).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it("server.ts KHÔNG dùng getSession() làm nguồn xác thực cuối", () => {
    const src = readFile("lib/supabase/server.ts");
    expect(src).not.toMatch(/\.auth\.getSession\(/);
  });

  it("admin.ts import 'server-only' + guard typeof window", () => {
    const src = readFile("lib/supabase/admin.ts");
    expect(src).toMatch(/import\s+["']server-only["']/);
    expect(src).toMatch(/typeof\s+window\s*!==\s*["']undefined["']/);
    expect(src).toMatch(/SUPABASE_SERVICE_ROLE_KEY|getSupabaseServiceRoleKey/);
    expect(src).toMatch(/persistSession:\s*false/);
    expect(src).toMatch(/autoRefreshToken:\s*false/);
  });

  it("proxy.ts (root) dùng updateSession và có config matcher loại trừ static", () => {
    const src = readFile("proxy.ts");
    expect(src).toMatch(/updateSession/);
    expect(src).toMatch(/export\s+const\s+config/);
    expect(src).toMatch(/matcher/);
    expect(src).toMatch(/_next\/static/);
  });

  it("proxy helper dùng getUser() (không dùng getSession() làm xác thực)", () => {
    const src = readFile("lib/supabase/proxy.ts");
    expect(src).toMatch(/supabase\.auth\.getUser\(/);
    expect(src).not.toMatch(/supabase\.auth\.getSession\(/);
  });
});

describe("Auth layer — không tin role client", () => {
  it("current-user.ts dùng getUser() để verify JWT", () => {
    const src = readFile("lib/auth/current-user.ts");
    expect(src).toMatch(/supabase\.auth\.getUser\(/);
    expect(src).not.toMatch(/\.auth\.getSession\(/);
    expect(src).toMatch(/import\s+["']server-only["']/);
  });

  it("roles.ts đọc role từ DB (bảng profiles) — không đọc từ JWT/user_metadata", () => {
    const src = readFile("lib/auth/roles.ts");
    expect(src).toMatch(/\.from\(["']profiles["']\)/);
    expect(src).toMatch(/import\s+["']server-only["']/);
    expect(src).not.toMatch(/user_metadata/);
    expect(src).not.toMatch(/app_metadata/);
    expect(src).not.toMatch(/raw_user_meta_data/);
  });
});

describe("Env layer — fail an toàn", () => {
  it("env.ts throw khi thiếu biến, KHÔNG in giá trị biến", () => {
    const src = readFile("lib/env.ts");
    expect(src).toMatch(/throw\s+new\s+Error/);
    // Không có template literal chèn ${value} vào thông báo
    expect(src).not.toMatch(/\$\{value\}/);
    // Có guard server-only cho readServer
    expect(src).toMatch(/typeof\s+window\s*!==\s*["']undefined["']/);
  });
});
