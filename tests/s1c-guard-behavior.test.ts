/**
 * Kiểm hành vi requireRole với các trạng thái session khác nhau.
 * Không dùng Supabase thật — mock getSessionContext + next/navigation.redirect.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { sessionMock } = vi.hoisted(() => ({ sessionMock: vi.fn() }));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionMock,
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

import { requireRole } from "@/lib/auth/require-session";

const withRedirect = async (
  fn: () => Promise<unknown>,
): Promise<{ path: string | null; returned: unknown }> => {
  try {
    const returned = await fn();
    return { path: null, returned };
  } catch (err) {
    const msg = (err as Error).message;
    if (msg.startsWith("REDIRECT:")) return { path: msg.slice("REDIRECT:".length), returned: null };
    throw err;
  }
};

describe("requireRole — điều hướng theo trạng thái session", () => {
  beforeEach(() => {
    sessionMock.mockReset();
  });

  it("anonymous → /login?next=<encoded>", async () => {
    sessionMock.mockResolvedValueOnce({ status: "anonymous", user: null });
    const r = await withRedirect(() => requireRole(["student"], "/student/account"));
    expect(r.path).toBe("/login?next=%2Fstudent%2Faccount");
  });

  it("missing-profile → /missing-profile", async () => {
    sessionMock.mockResolvedValueOnce({ status: "missing-profile", user: {} });
    const r = await withRedirect(() => requireRole(["student"], "/student"));
    expect(r.path).toBe("/missing-profile");
  });

  it("inactive → /account-inactive", async () => {
    sessionMock.mockResolvedValueOnce({ status: "inactive", user: {} });
    const r = await withRedirect(() => requireRole(["student"], "/student"));
    expect(r.path).toBe("/account-inactive");
  });

  it("invalid-role → /invalid-role", async () => {
    sessionMock.mockResolvedValueOnce({ status: "invalid-role", user: {} });
    const r = await withRedirect(() => requireRole(["student"], "/student"));
    expect(r.path).toBe("/invalid-role");
  });

  it("student mở /admin → /unauthorized", async () => {
    sessionMock.mockResolvedValueOnce({
      status: "active",
      user: { id: "s" },
      role: "student",
      fullName: "S",
      isActive: true,
    });
    const r = await withRedirect(() => requireRole(["admin"], "/admin"));
    expect(r.path).toBe("/unauthorized");
  });

  it("teacher mở /admin → /unauthorized", async () => {
    sessionMock.mockResolvedValueOnce({
      status: "active",
      user: { id: "t" },
      role: "teacher",
      fullName: "T",
      isActive: true,
    });
    const r = await withRedirect(() => requireRole(["admin"], "/admin"));
    expect(r.path).toBe("/unauthorized");
  });

  it("student vào /student → trả ActiveSession, không redirect", async () => {
    sessionMock.mockResolvedValueOnce({
      status: "active",
      user: { id: "s" },
      role: "student",
      fullName: "S",
      isActive: true,
    });
    const r = await withRedirect(() => requireRole(["student"], "/student"));
    expect(r.path).toBeNull();
    expect((r.returned as { role: string }).role).toBe("student");
  });

  it("admin vào /admin/accounts → trả ActiveSession", async () => {
    sessionMock.mockResolvedValueOnce({
      status: "active",
      user: { id: "a" },
      role: "admin",
      fullName: "A",
      isActive: true,
    });
    const r = await withRedirect(() => requireRole(["admin"], "/admin/accounts"));
    expect(r.path).toBeNull();
    expect((r.returned as { role: string }).role).toBe("admin");
  });
});
