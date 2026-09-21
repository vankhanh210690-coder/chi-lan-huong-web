/**
 * Codex S1C vòng 2 — mục 1:
 * Module sử dụng service role KHÔNG được import vào client component.
 *
 * `lib/supabase/admin` phải bắt đầu bằng `import "server-only"`. Nếu bất kỳ
 * client component (`"use client"`) nào import module này (trực tiếp hay
 * gián tiếp qua session-context), Next.js build sẽ throw. Test này kiểm
 * source-level rằng không có import cấm ở client component + verify
 * session-context.ts KHÔNG có `"use client"`.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { glob } from "node:fs/promises";

const ROOT = process.cwd();

describe("Service-role module server-only (Codex vòng 2)", () => {
  it("lib/supabase/admin.ts có import 'server-only'", () => {
    const src = readFileSync(resolve(ROOT, "lib/supabase/admin.ts"), "utf8");
    expect(src).toMatch(/import\s+["']server-only["'];/);
  });

  it("lib/auth/session-context.ts có import 'server-only' (dùng admin)", () => {
    const src = readFileSync(resolve(ROOT, "lib/auth/session-context.ts"), "utf8");
    expect(src).toMatch(/import\s+["']server-only["'];/);
    expect(src).not.toMatch(/^\s*["']use client["']/m);
  });

  it("Không component client nào import @/lib/supabase/admin hoặc session-context", async () => {
    const patterns = ["components/**/*.tsx", "app/**/*.tsx"];
    for (const pat of patterns) {
      for await (const p of glob(pat, { cwd: ROOT })) {
        const full = resolve(ROOT, p);
        const src = readFileSync(full, "utf8");
        const isClient = /^\s*["']use client["'];/m.test(src);
        if (!isClient) continue;
        expect(
          src.includes("@/lib/supabase/admin"),
          `Client ${p} import cấm @/lib/supabase/admin`,
        ).toBe(false);
        expect(
          src.includes("@/lib/auth/session-context"),
          `Client ${p} import cấm @/lib/auth/session-context`,
        ).toBe(false);
        expect(
          src.includes("@/lib/auth/require-session"),
          `Client ${p} import cấm @/lib/auth/require-session`,
        ).toBe(false);
      }
    }
  });
});
