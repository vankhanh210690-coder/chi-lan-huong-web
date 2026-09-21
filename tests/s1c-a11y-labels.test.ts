/**
 * Kiểm accessible label cho các control quan trọng.
 *  - Password input có aria-label "Hiện/Ẩn mật khẩu".
 *  - Sign-out button có nhãn chữ, không icon-only.
 *  - Nav (sidebar + bottom nav) có aria-label "Điều hướng chính".
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = process.cwd();

describe("A11y — nhãn của control quan trọng", () => {
  it("password-input có aria-label và aria-pressed", () => {
    const src = readFileSync(resolve(ROOT, "components/ui/password-input.tsx"), "utf8");
    expect(src).toMatch(/aria-label=\{visible \?/);
    expect(src).toMatch(/aria-pressed=\{visible\}/);
    expect(src).toMatch(/Hiện mật khẩu/);
    expect(src).toMatch(/Ẩn mật khẩu/);
  });

  it("sign-out button hiển thị nhãn chữ 'Đăng xuất'", () => {
    const src = readFileSync(resolve(ROOT, "components/shell/sign-out-button.tsx"), "utf8");
    expect(src).toMatch(/Đăng xuất/);
  });

  it("sidebar khai báo aria-label 'Điều hướng chính'", () => {
    const src = readFileSync(resolve(ROOT, "components/shell/sidebar.tsx"), "utf8");
    expect(src).toMatch(/aria-label="Điều hướng chính"/);
  });

  it("bottom-nav khai báo aria-label 'Điều hướng chính'", () => {
    const src = readFileSync(resolve(ROOT, "components/shell/bottom-nav.tsx"), "utf8");
    expect(src).toMatch(/aria-label="Điều hướng chính"/);
  });

  it("form-field render label htmlFor gắn với input", () => {
    const src = readFileSync(resolve(ROOT, "components/ui/form-field.tsx"), "utf8");
    expect(src).toMatch(/<label\s+htmlFor=\{htmlFor\}/);
  });

  it("app-shell có 'skip to main content' link", () => {
    const src = readFileSync(resolve(ROOT, "components/shell/app-shell.tsx"), "utf8");
    expect(src).toMatch(/href="#main"/);
    expect(src).toMatch(/Bỏ qua điều hướng/);
  });

  it("app-shell dùng aria-current='page' để đánh dấu route active — kiểm ở sidebar và bottom-nav", () => {
    const sb = readFileSync(resolve(ROOT, "components/shell/sidebar.tsx"), "utf8");
    const bn = readFileSync(resolve(ROOT, "components/shell/bottom-nav.tsx"), "utf8");
    expect(sb).toMatch(/aria-current=\{isActive \? "page" : undefined\}/);
    expect(bn).toMatch(/aria-current=\{isActive \? "page" : undefined\}/);
  });
});
