/**
 * Test hành vi `getSessionContext` (Codex S1C vòng 2 — mục 1):
 *  - Không có user → `anonymous`, không đụng database.
 *  - Có user + profile.is_active = false → `inactive` (dùng admin client
 *    để bypass RLS).
 *  - Có user + không có profile → `missing-profile`.
 *  - Có user + profile hợp lệ → `active` với role.
 *  - Có user + profile role không hợp lệ → `invalid-role`.
 *  - DB error → throw `SessionContextError`, KHÔNG rơi vào `missing-profile`.
 *  - Truy vấn admin gọi đúng `eq('id', <verified user id>)`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { getUserMock, adminEqMock, adminMaybeSingleMock, adminSelectMock, adminFromMock } =
  vi.hoisted(() => {
    const adminMaybeSingleMock = vi.fn();
    const adminEqMock = vi.fn(() => ({ maybeSingle: adminMaybeSingleMock }));
    const adminSelectMock = vi.fn(() => ({ eq: adminEqMock }));
    const adminFromMock = vi.fn(() => ({ select: adminSelectMock }));
    return {
      getUserMock: vi.fn(),
      adminEqMock,
      adminMaybeSingleMock,
      adminSelectMock,
      adminFromMock,
    };
  });

const adminClient = { from: adminFromMock };

import { getSessionContext, SessionContextError } from "@/lib/auth/session-context";

const buildDeps = () => ({
  getUser: getUserMock,
  createAdmin: () => adminClient,
});

const userFixture = { id: "u-1", email: "a@b.co" };

describe("getSessionContext — phân biệt 4 trạng thái + lỗi DB", () => {
  beforeEach(() => {
    getUserMock.mockReset();
    adminFromMock.mockClear();
    adminSelectMock.mockClear();
    adminEqMock.mockClear();
    adminMaybeSingleMock.mockReset();
  });

  it("không có user → anonymous, KHÔNG đụng admin.from", async () => {
    getUserMock.mockResolvedValueOnce(null);

    const ctx = await getSessionContext(buildDeps());
    expect(ctx.status).toBe("anonymous");
    expect(adminFromMock).not.toHaveBeenCalled();
  });

  it("user có + profile inactive → status 'inactive' (KHÔNG nhầm missing-profile)", async () => {
    getUserMock.mockResolvedValueOnce(userFixture);
    adminMaybeSingleMock.mockResolvedValueOnce({
      data: { id: "u-1", role: "student", is_active: false, full_name: "S" },
      error: null,
      status: 200,
    });

    const ctx = await getSessionContext(buildDeps());
    expect(ctx.status).toBe("inactive");
    expect(adminFromMock).toHaveBeenCalledWith("profiles");
  });

  it("user có + không có profile → 'missing-profile'", async () => {
    getUserMock.mockResolvedValueOnce(userFixture);
    adminMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null, status: 200 });

    const ctx = await getSessionContext(buildDeps());
    expect(ctx.status).toBe("missing-profile");
  });

  it("user có + profile role='student', is_active=true → 'active'", async () => {
    getUserMock.mockResolvedValueOnce(userFixture);
    adminMaybeSingleMock.mockResolvedValueOnce({
      data: { id: "u-1", role: "student", is_active: true, full_name: "Học viên" },
      error: null,
      status: 200,
    });

    const ctx = await getSessionContext(buildDeps());
    expect(ctx.status).toBe("active");
    if (ctx.status === "active") {
      expect(ctx.role).toBe("student");
      expect(ctx.fullName).toBe("Học viên");
    }
  });

  it("role không thuộc enum → 'invalid-role'", async () => {
    getUserMock.mockResolvedValueOnce(userFixture);
    adminMaybeSingleMock.mockResolvedValueOnce({
      data: { id: "u-1", role: "root", is_active: true, full_name: "X" },
      error: null,
      status: 200,
    });

    const ctx = await getSessionContext(buildDeps());
    expect(ctx.status).toBe("invalid-role");
  });

  it("DB error → throw SessionContextError (KHÔNG rơi vào missing-profile)", async () => {
    getUserMock.mockResolvedValueOnce(userFixture);
    adminMaybeSingleMock.mockResolvedValueOnce({
      data: null,
      error: { message: "connection lost" },
      status: 500,
    });

    await expect(getSessionContext(buildDeps())).rejects.toBeInstanceOf(SessionContextError);
  });

  it("Truy vấn admin dùng đúng ID user vừa được Auth server xác minh", async () => {
    getUserMock.mockResolvedValueOnce({ id: "u-verified", email: "x@y.co" });
    adminMaybeSingleMock.mockResolvedValueOnce({
      data: { id: "u-verified", role: "teacher", is_active: true, full_name: "T" },
      error: null,
      status: 200,
    });

    await getSessionContext(buildDeps());
    expect(adminEqMock).toHaveBeenCalledWith("id", "u-verified");
    // Select 5 cột (thêm must_change_password cho S2C3.12 first-login gate).
    expect(adminSelectMock).toHaveBeenCalledWith(
      "id, role, is_active, full_name, must_change_password",
    );
  });
});
