/**
 * Đảm bảo KHÔNG có route đăng ký tự do.
 * Hệ thống chỉ cấp tài khoản qua admin/giáo viên (spec §4.1, §6, Codex S1C VI).
 */
import { describe, it, expect } from "vitest";
import { readdirSync, existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const APP = resolve(process.cwd(), "app");
const AUTH = resolve(APP, "(auth)");

const FORBIDDEN_SEGMENTS = ["signup", "sign-up", "register", "dang-ky", "dang_ky"];

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = resolve(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    // Chuẩn hoá "\" → "/" để phép so `/${seg}/` bên dưới có hiệu lực trên Windows.
    else out.push(p.replaceAll("\\", "/"));
  }
  return out;
}

describe("S1C — không có route đăng ký tự do", () => {
  it("không có thư mục signup/register/dang-ky trong /app", () => {
    const all = walk(APP);
    for (const seg of FORBIDDEN_SEGMENTS) {
      const hit = all.find((p) => p.includes(`/${seg}/`) || p.endsWith(`/${seg}`));
      expect(hit, `Phát hiện đường dẫn cấm: ${hit}`).toBeUndefined();
    }
  });

  it("(auth) group không tạo trang signup", () => {
    const authFiles = walk(AUTH);
    for (const seg of FORBIDDEN_SEGMENTS) {
      const hit = authFiles.find((p) => p.includes(`/${seg}/`));
      expect(hit, `Phát hiện đường dẫn cấm: ${hit}`).toBeUndefined();
    }
  });

  it("landing page KHÔNG có Link/anchor trỏ tới signup-like route", () => {
    const content = readFileSync(resolve(APP, "page.tsx"), "utf8");
    // Không cho phép href tới các route đăng ký
    expect(content).not.toMatch(/href=["']\/(?:signup|sign-up|register|dang-ky)/i);
    // Không cho phép text "Đăng ký" đứng riêng làm CTA (ngoại lệ: "không cho phép đăng ký")
    expect(content).not.toMatch(/>\s*Đăng ký\s*</);
    expect(content).not.toMatch(/\bsign\s*up\b/i);
    expect(content).not.toMatch(/\bregister\b/i);
  });

  it("trang login KHÔNG có Link/anchor trỏ tới signup-like route", () => {
    const loginForm = readFileSync(resolve(AUTH, "login/login-form.tsx"), "utf8");
    expect(loginForm).not.toMatch(/href=["']\/(?:signup|sign-up|register|dang-ky)/i);
    expect(loginForm).not.toMatch(/>\s*Đăng ký\s*</);
    expect(loginForm).not.toMatch(/>\s*Tạo tài khoản\s*</i);
    expect(loginForm).not.toMatch(/\bsign\s*up\b/i);
    expect(loginForm).not.toMatch(/\bregister\b/i);
  });
});
