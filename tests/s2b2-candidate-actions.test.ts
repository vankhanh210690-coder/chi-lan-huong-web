/**
 * Kiểm searchCandidatesAction — role gate + validate classId/role, và trả về
 * đúng danh sách ứng viên qua lớp query.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sessionMock } = vi.hoisted(() => ({ sessionMock: vi.fn() }));
const { searchMock } = vi.hoisted(() => ({ searchMock: vi.fn() }));

vi.mock("@/lib/auth/session-context", () => ({
  getSessionContext: sessionMock,
}));

vi.mock("@/lib/classes/queries", () => ({
  searchCandidates: searchMock,
}));

import { searchCandidatesAction } from "@/app/(dashboard)/admin/classes/candidate-actions";

const CLASS_ID = "11111111-2222-3333-4444-555555555555";

beforeEach(() => {
  sessionMock.mockReset();
  searchMock.mockReset();
});

describe("searchCandidatesAction", () => {
  it("teacher gọi → từ chối, không gọi queries", async () => {
    sessionMock.mockResolvedValueOnce({
      status: "active",
      role: "teacher",
      user: { id: "t" },
      fullName: "T",
      isActive: true,
    });
    const r = await searchCandidatesAction({ classId: CLASS_ID, role: "teacher", search: "" });
    expect(r.ok).toBe(false);
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("classId không UUID → từ chối", async () => {
    sessionMock.mockResolvedValueOnce({
      status: "active",
      role: "admin",
      user: { id: "a" },
      fullName: "A",
      isActive: true,
    });
    const r = await searchCandidatesAction({ classId: "abc", role: "teacher", search: "" });
    expect(r.ok).toBe(false);
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("role lạ → từ chối", async () => {
    sessionMock.mockResolvedValueOnce({
      status: "active",
      role: "admin",
      user: { id: "a" },
      fullName: "A",
      isActive: true,
    });
    const r = await searchCandidatesAction({
      classId: CLASS_ID,
      // @ts-expect-error kiểm phòng thủ chống input lạ
      role: "admin",
      search: "",
    });
    expect(r.ok).toBe(false);
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("admin + input hợp lệ → trả items từ queries", async () => {
    sessionMock.mockResolvedValueOnce({
      status: "active",
      role: "admin",
      user: { id: "a" },
      fullName: "A",
      isActive: true,
    });
    searchMock.mockResolvedValueOnce([
      { id: "u1", full_name: "Cô Mai", role: "teacher", is_active: true },
    ]);
    const r = await searchCandidatesAction({
      classId: CLASS_ID,
      role: "teacher",
      search: "Mai",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.items).toHaveLength(1);
      expect(r.items[0].full_name).toBe("Cô Mai");
    }
    expect(searchMock).toHaveBeenCalledWith({
      classId: CLASS_ID,
      role: "teacher",
      search: "Mai",
    });
  });

  it("queries throw → trả message thân thiện, không lộ stack", async () => {
    sessionMock.mockResolvedValueOnce({
      status: "active",
      role: "admin",
      user: { id: "a" },
      fullName: "A",
      isActive: true,
    });
    searchMock.mockRejectedValueOnce(new Error("internal stack trace at db.c:123"));
    const r = await searchCandidatesAction({
      classId: CLASS_ID,
      role: "teacher",
      search: "",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).not.toMatch(/stack|db\.c/);
    }
  });
});
