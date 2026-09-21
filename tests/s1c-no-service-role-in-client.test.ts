/**
 * Đảm bảo:
 *  - Không component client hoặc trang trong /app import SUPABASE_SERVICE_ROLE_KEY hoặc
 *    lib/supabase/admin.
 *  - Chỉ được import trong Route Handler (server) hoặc Server Component.
 *  - lib/supabase/admin phải mở đầu bằng "server-only".
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { glob } from "node:fs/promises";

const ROOT = process.cwd();

describe("Service-role key không lộ ra client", () => {
  it("lib/supabase/admin.ts khai báo 'server-only'", () => {
    const src = readFileSync(resolve(ROOT, "lib/supabase/admin.ts"), "utf8");
    expect(src).toMatch(/import\s+["']server-only["'];/);
  });

  it("Không component client nào import lib/supabase/admin", async () => {
    const patterns = ["components/**/*.tsx", "app/**/*.tsx"];
    for (const pat of patterns) {
      for await (const p of glob(pat, { cwd: ROOT })) {
        const full = resolve(ROOT, p);
        const src = readFileSync(full, "utf8");
        const isClient = /^\s*["']use client["'];/m.test(src);
        if (!isClient) continue;
        expect(
          src.includes("@/lib/supabase/admin"),
          `Client component ${p} import cấm @/lib/supabase/admin`,
        ).toBe(false);
        expect(
          src.includes("SUPABASE_SERVICE_ROLE_KEY"),
          `Client component ${p} tham chiếu SUPABASE_SERVICE_ROLE_KEY`,
        ).toBe(false);
      }
    }
  });
});
