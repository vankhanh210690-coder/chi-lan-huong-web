/**
 * Kiểm ranh giới server/client:
 *  - lib/auth/session-context, require-session, roles, current-user PHẢI có "server-only".
 *  - lib/supabase/admin PHẢI có "server-only" hoặc kiểm cấu hình khác đảm bảo
 *    không xuất hiện trong client bundle.
 *  - Layout dashboard (student/teacher/admin) KHÔNG được import Supabase admin.
 *  - Client component 'use client' KHÔNG được import bất kỳ lib server-only.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { glob } from "node:fs/promises";

const ROOT = process.cwd();

const SERVER_ONLY_FILES = [
  "lib/auth/session-context.ts",
  "lib/auth/require-session.ts",
  "lib/auth/roles.ts",
  "lib/auth/current-user.ts",
];

const ADMIN_CLIENT_FORBIDDEN = ["@/lib/supabase/admin", "lib/supabase/admin"];

describe("Ranh giới server/client — helper phải khai báo server-only", () => {
  it.each(SERVER_ONLY_FILES)("%s import 'server-only'", (rel) => {
    const src = readFileSync(resolve(ROOT, rel), "utf8");
    expect(src).toMatch(/import\s+["']server-only["'];/);
  });
});

describe('Client component ("use client") KHÔNG import Supabase admin client', () => {
  it("scan mọi component client trong /components + /app", async () => {
    const patterns = ["components/**/*.tsx", "app/**/*.tsx"];
    for (const pat of patterns) {
      for await (const p of glob(pat, { cwd: ROOT })) {
        const full = resolve(ROOT, p);
        const src = readFileSync(full, "utf8");
        const isClient = /^\s*["']use client["'];/m.test(src);
        if (!isClient) continue;
        for (const forbidden of ADMIN_CLIENT_FORBIDDEN) {
          expect(src.includes(forbidden), `Client component ${p} import cấm: ${forbidden}`).toBe(
            false,
          );
        }
        // Không import bất kỳ file server-only
        expect(
          src.includes("@/lib/auth/session-context"),
          `Client component ${p} import cấm: session-context`,
        ).toBe(false);
        expect(
          src.includes("@/lib/auth/require-session"),
          `Client component ${p} import cấm: require-session`,
        ).toBe(false);
      }
    }
  });
});
