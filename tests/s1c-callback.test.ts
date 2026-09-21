/**
 * Test hành vi callback route (Codex S1C vòng 2 — mục 5):
 *  - Có code + exchange thành công + flow=recovery → /reset-password
 *  - Có code + exchange thành công + không flow → dashboard theo role
 *  - Có code + exchange thất bại → /login?error=callback
 *  - Thiếu code → /login?error=callback (kể cả có flow=recovery)
 *  - next sai vai trò → fallback về home role
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { authMock, sessionCtxMock } = vi.hoisted(() => ({
  authMock: {
    exchangeCodeForSession: vi.fn(async (code: string) => {
      void code;
      return { error: null } as { error: null | { message: string } };
    }),
  },
  sessionCtxMock: vi.fn(
    async (): Promise<{
      status: string;
      user: object | null;
      role?: string;
      fullName?: string;
      isActive?: boolean;
    }> => ({ status: "anonymous", user: null }),
  ),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({ auth: authMock })),
}));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionCtxMock,
}));

vi.mock("@/lib/auth/site-origin", () => ({
  buildSiteUrl: (path: string) => new URL(path, "https://test.local"),
  SiteOriginConfigError: class extends Error {},
}));

import { NextRequest } from "next/server";
import { GET as callbackGET } from "@/app/auth/callback/route";

const buildReq = (search: string): NextRequest =>
  new NextRequest(new URL(`https://origin.example${search}`));

describe("Auth callback route", () => {
  beforeEach(() => {
    authMock.exchangeCodeForSession.mockClear();
    sessionCtxMock.mockClear();
  });

  it("thiếu code → /login?error=callback (không gọi exchange)", async () => {
    const res = await callbackGET(buildReq("/auth/callback"));
    expect(res.headers.get("location")).toBe("https://test.local/login?error=callback");
    expect(authMock.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("có code + exchange thất bại → /login?error=callback", async () => {
    authMock.exchangeCodeForSession.mockResolvedValueOnce({
      error: { message: "expired" },
    } as unknown as { error: null });

    const res = await callbackGET(buildReq("/auth/callback?code=abc&flow=recovery"));
    expect(res.headers.get("location")).toBe("https://test.local/login?error=callback");
  });

  it("có code + exchange OK + flow=recovery → /reset-password", async () => {
    const res = await callbackGET(buildReq("/auth/callback?code=abc&flow=recovery"));
    expect(res.headers.get("location")).toBe("https://test.local/reset-password");
    expect(authMock.exchangeCodeForSession).toHaveBeenCalledWith("abc");
  });

  it("flow=recovery nhưng thiếu code → /login?error=callback", async () => {
    const res = await callbackGET(buildReq("/auth/callback?flow=recovery"));
    expect(res.headers.get("location")).toBe("https://test.local/login?error=callback");
    expect(authMock.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("có code + exchange OK + không flow + role active → dashboard theo role", async () => {
    sessionCtxMock.mockResolvedValueOnce({
      status: "active",
      user: { id: "u", email: "a@b.co" },
      role: "student",
      fullName: "S",
      isActive: true,
    });
    const res = await callbackGET(buildReq("/auth/callback?code=abc"));
    expect(res.headers.get("location")).toBe("https://test.local/student");
  });

  it("có next=/admin cho student → fallback /student (cross-role bị chặn)", async () => {
    sessionCtxMock.mockResolvedValueOnce({
      status: "active",
      user: { id: "u" },
      role: "student",
      fullName: "S",
      isActive: true,
    });
    const res = await callbackGET(buildReq("/auth/callback?code=abc&next=%2Fadmin"));
    expect(res.headers.get("location")).toBe("https://test.local/student");
  });

  it("có next=/student/assignments cho student → chấp nhận", async () => {
    sessionCtxMock.mockResolvedValueOnce({
      status: "active",
      user: { id: "u" },
      role: "student",
      fullName: "S",
      isActive: true,
    });
    const res = await callbackGET(
      buildReq("/auth/callback?code=abc&next=%2Fstudent%2Fassignments"),
    );
    expect(res.headers.get("location")).toBe("https://test.local/student/assignments");
  });

  it("exchange OK nhưng inactive → /account-inactive", async () => {
    sessionCtxMock.mockResolvedValueOnce({ status: "inactive", user: {} });
    const res = await callbackGET(buildReq("/auth/callback?code=abc"));
    expect(res.headers.get("location")).toBe("https://test.local/account-inactive");
  });
});
