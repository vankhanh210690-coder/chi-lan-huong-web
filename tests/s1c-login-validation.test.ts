/**
 * Kiểm login action validation:
 *  - Field trống → fieldErrors; không gọi Supabase.
 *  - Email không đúng format → fieldError "email chưa hợp lệ".
 *  - Supabase báo lỗi → message trung tính, không lộ chi tiết.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { authMock, sessionCtxMock } = vi.hoisted(() => ({
  authMock: {
    signInWithPassword: vi.fn(async () => ({ error: null })),
  },
  sessionCtxMock: vi.fn(async () => ({ status: "anonymous", user: null })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({ auth: authMock })),
}));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionCtxMock,
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

import { signInAction } from "@/app/(auth)/login/actions";

const buildFormData = (fields: Record<string, string>): FormData => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
};

describe("signInAction — validation trước khi gọi Supabase", () => {
  beforeEach(() => {
    authMock.signInWithPassword.mockClear();
    sessionCtxMock.mockClear();
  });

  it("thiếu cả email và password → 2 lỗi trường, không gọi Supabase", async () => {
    const res = await signInAction({ ok: false }, buildFormData({ email: "", password: "" }));
    expect(res.ok).toBe(false);
    expect(res.fieldErrors?.email).toBeTruthy();
    expect(res.fieldErrors?.password).toBeTruthy();
    expect(authMock.signInWithPassword).not.toHaveBeenCalled();
  });

  it("email sai định dạng → fieldError email, không gọi Supabase", async () => {
    const res = await signInAction(
      { ok: false },
      buildFormData({ email: "khong-phai-email", password: "12345678" }),
    );
    expect(res.fieldErrors?.email).toBe("Địa chỉ email chưa hợp lệ.");
    expect(authMock.signInWithPassword).not.toHaveBeenCalled();
  });

  it("chỉ thiếu password → 1 lỗi, không gọi Supabase", async () => {
    const res = await signInAction({ ok: false }, buildFormData({ email: "a@b.co", password: "" }));
    expect(res.fieldErrors?.email).toBeFalsy();
    expect(res.fieldErrors?.password).toBeTruthy();
    expect(authMock.signInWithPassword).not.toHaveBeenCalled();
  });

  it("Supabase báo lỗi → message chung 'Thông tin đăng nhập chưa đúng', KHÔNG lộ chi tiết", async () => {
    authMock.signInWithPassword.mockResolvedValueOnce({
      error: { message: "invalid credentials" },
    } as unknown as { error: null });

    const res = await signInAction(
      { ok: false },
      buildFormData({ email: "a@b.c", password: "wrong" }),
    );
    expect(res.ok).toBe(false);
    expect(res.message).toBe("Thông tin đăng nhập chưa đúng. Vui lòng kiểm tra lại.");
    expect(res.message).not.toMatch(/invalid credentials/i);
    expect(res.message).not.toMatch(/user\s+not\s+found/i);
  });
});
