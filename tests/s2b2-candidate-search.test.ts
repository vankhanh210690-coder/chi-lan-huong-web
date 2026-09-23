/**
 * Kiểm hành vi `searchCandidates()` sau khi Codex vòng 2 sửa mục I:
 *
 *   Việc loại người đã có membership active phải xảy ra TRƯỚC khi áp dụng
 *   giới hạn kết quả — nghĩa là `.not("id", "in", (...))` được đưa vào
 *   Postgres query, KHÔNG lọc client-side sau khi Postgres đã cắt.
 *
 * Chứng minh: mock supabase client, verify:
 *   1. `.not("id", "in", "(...)")` được gọi với chuỗi UUID hợp lệ khi có
 *      excluded > 0.
 *   2. Không có `.not(...)` nếu excluded = 0.
 *   3. Khi 25 tài khoản đầu bảng đã trong lớp, ứng viên tiếp theo vẫn
 *      xuất hiện trong kết quả (Postgres đã lọc rồi mới limit).
 *   4. Excluded > MAX_EXCLUDE_IDS → throw ClassQueryError với message
 *      thân thiện, không lộ chi tiết nội bộ.
 *   5. Chỉ UUID hợp lệ vào chuỗi `.in(...)` — chống injection ký tự lạ.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { serverClientMock } = vi.hoisted(() => ({ serverClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => serverClientMock(),
}));

import { searchCandidates } from "@/lib/classes/queries";
import { MAX_EXCLUDE_IDS } from "@/lib/classes/types";

/**
 * Builder for a chainable mock query. Records `.not(col, op, value)` calls
 * and returns the final row set from `.limit()`.
 */
function makeQueryBuilder(finalRows: Array<Record<string, unknown>>) {
  const calls: { method: string; args: unknown[] }[] = [];
  const q: Record<string, unknown> = {};
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push({ method, args });
      return q;
    };
  q.select = record("select");
  q.eq = record("eq");
  q.not = record("not");
  q.ilike = record("ilike");
  q.order = record("order");
  q.in = record("in");
  q.limit = async (n: number) => {
    calls.push({ method: "limit", args: [n] });
    return { data: finalRows, error: null };
  };
  return { q, calls };
}

function makeSupabase(activeMemUserIds: string[], finalProfiles: Array<Record<string, unknown>>) {
  const profilesBuilder = makeQueryBuilder(finalProfiles);
  const supabase = {
    _profiles: profilesBuilder,
    from(table: string) {
      if (table === "class_memberships") {
        // Đơn giản hóa: trả list active member ngay ở `.eq("status", "active")`.
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({
                data: activeMemUserIds.map((id) => ({ user_id: id })),
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "profiles") return profilesBuilder.q;
      throw new Error(`unexpected table ${table}`);
    },
  };
  return supabase;
}

const CLASS_ID = "11111111-2222-3333-4444-555555555555";

function mkUuid(n: number): string {
  const hex = n.toString(16).padStart(12, "0");
  return `00000000-0000-0000-0000-${hex}`;
}

beforeEach(() => {
  serverClientMock.mockReset();
});

describe("searchCandidates — exclude trước khi limit (mục I)", () => {
  it("25 UUID đầu đã trong lớp → vẫn tìm được ứng viên tiếp theo", async () => {
    // 25 người trong lớp; Postgres phải nhận `.not(id, in, list)` để bỏ qua
    // 25 người này rồi mới lấy 25 kế tiếp.
    const inClass = Array.from({ length: 25 }, (_, i) => mkUuid(i));
    // Postgres đã loại 25 này, trả 3 người tiếp theo (giả lập kết quả sau
    // exclude): các UUID cao hơn.
    const nextCandidates = [
      { id: mkUuid(1000), full_name: "Học viên A", role: "student", is_active: true },
      { id: mkUuid(1001), full_name: "Học viên B", role: "student", is_active: true },
      { id: mkUuid(1002), full_name: "Học viên C", role: "student", is_active: true },
    ];
    const supabase = makeSupabase(inClass, nextCandidates);
    serverClientMock.mockReturnValueOnce(supabase);

    const items = await searchCandidates({ classId: CLASS_ID, role: "student", search: "" });

    // 3 người trả về — CHỨNG MINH exclude → limit hoạt động đúng thứ tự.
    expect(items).toHaveLength(3);
    expect(items.map((i) => i.id)).toEqual([mkUuid(1000), mkUuid(1001), mkUuid(1002)]);

    // Verify `.not("id", "in", "(<25 UUID>)")` được gọi TRƯỚC `.limit`.
    const notCalls = supabase._profiles.calls.filter((c) => c.method === "not");
    expect(notCalls).toHaveLength(1);
    expect(notCalls[0].args[0]).toBe("id");
    expect(notCalls[0].args[1]).toBe("in");
    const inList = notCalls[0].args[2] as string;
    // 25 UUID đều xuất hiện trong list
    for (const uuid of inClass) {
      expect(inList).toContain(uuid);
    }
    // Phải wrap trong `(...)`
    expect(inList.startsWith("(")).toBe(true);
    expect(inList.endsWith(")")).toBe(true);

    const limitCalls = supabase._profiles.calls.filter((c) => c.method === "limit");
    expect(limitCalls).toHaveLength(1);
    expect(limitCalls[0].args[0]).toBe(25);

    // Thứ tự: .not phải trước .limit
    const notIdx = supabase._profiles.calls.findIndex((c) => c.method === "not");
    const limitIdx = supabase._profiles.calls.findIndex((c) => c.method === "limit");
    expect(notIdx).toBeLessThan(limitIdx);
  });

  it("Không có ai trong lớp → không gọi .not(id, in, ...)", async () => {
    const supabase = makeSupabase(
      [],
      [{ id: mkUuid(1), full_name: "A", role: "teacher", is_active: true }],
    );
    serverClientMock.mockReturnValueOnce(supabase);
    await searchCandidates({ classId: CLASS_ID, role: "teacher", search: "" });
    const notCalls = supabase._profiles.calls.filter((c) => c.method === "not");
    expect(notCalls).toHaveLength(0);
  });

  it("Chỉ UUID hợp lệ được đưa vào chuỗi .in — chống injection", async () => {
    // Giả sử migration bị corrupt trả về mã có ký tự lạ. Phòng vệ: filter ra.
    const dirty = [mkUuid(1), "not-a-uuid'; DROP TABLE profiles;--", mkUuid(2)];
    const supabase = makeSupabase(dirty, []);
    serverClientMock.mockReturnValueOnce(supabase);
    await searchCandidates({ classId: CLASS_ID, role: "student", search: "" });
    const notCalls = supabase._profiles.calls.filter((c) => c.method === "not");
    expect(notCalls).toHaveLength(1);
    const inList = notCalls[0].args[2] as string;
    expect(inList).not.toContain("DROP TABLE");
    expect(inList).not.toContain("'");
    // 2 UUID hợp lệ được giữ
    expect(inList).toContain(mkUuid(1));
    expect(inList).toContain(mkUuid(2));
  });

  it(`Excluded > MAX_EXCLUDE_IDS (${MAX_EXCLUDE_IDS}) → throw ClassQueryError thân thiện`, async () => {
    const tooMany = Array.from({ length: MAX_EXCLUDE_IDS + 1 }, (_, i) => mkUuid(i));
    const supabase = makeSupabase(tooMany, []);
    serverClientMock.mockReturnValueOnce(supabase);
    await expect(
      searchCandidates({ classId: CLASS_ID, role: "student", search: "" }),
    ).rejects.toThrow(/quá nhiều thành viên|đội kỹ thuật/i);
  });
});
