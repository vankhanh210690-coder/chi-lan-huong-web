/**
 * Test hành vi sign-out route (Codex S1C vòng 2 — mục 7):
 *  - Supabase báo lỗi → response 502, không lộ chi tiết.
 *  - Supabase OK → response 200, không lộ token.
 *  - Exception → response 502.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { signOutMock } = vi.hoisted(() => ({
  signOutMock: vi.fn(async () => ({ error: null })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({ auth: { signOut: signOutMock } })),
}));

import { POST as signOut } from "@/app/api/auth/sign-out/route";

describe("Sign-out route", () => {
  beforeEach(() => {
    signOutMock.mockReset();
  });

  it("Supabase OK → 200 ok:true", async () => {
    signOutMock.mockResolvedValueOnce({ error: null });
    const res = await signOut();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true });
  });

  it("Supabase báo lỗi → 502 ok:false, không lộ chi tiết", async () => {
    signOutMock.mockResolvedValueOnce({
      error: { message: "network fail" },
    } as unknown as { error: null });
    const res = await signOut();
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body).toEqual({ ok: false });
    expect(JSON.stringify(body)).not.toMatch(/network fail/i);
  });

  it("Supabase throw exception → 502 ok:false", async () => {
    signOutMock.mockRejectedValueOnce(new Error("timeout"));
    const res = await signOut();
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body).toEqual({ ok: false });
  });
});
