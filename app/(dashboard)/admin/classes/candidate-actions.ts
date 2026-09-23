"use server";

/**
 * Server action tìm ứng viên teacher/student cho lớp.
 *
 * Được form/dialog client gọi khi admin gõ tìm kiếm. KHÔNG trả email hoặc
 * thông tin ngoài mức cần cho UI chọn người. Luôn kiểm admin trước, và giới
 * hạn kết quả trong `searchCandidates` (tối đa 25).
 */

import { getSessionContext } from "@/lib/auth/session-context";
import { searchCandidates } from "@/lib/classes/queries";
import { mapUnknownError } from "@/lib/classes/errors";
import type { ProfileCandidate } from "@/lib/classes/types";

export type CandidateResult =
  { ok: true; items: ProfileCandidate[] } | { ok: false; message: string };

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export async function searchCandidatesAction(input: {
  classId: string;
  role: "teacher" | "student";
  search: string;
}): Promise<CandidateResult> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active" || ctx.role !== "admin") {
    return { ok: false, message: "Phiên đăng nhập không đủ quyền." };
  }
  if (!UUID_RE.test(input.classId)) {
    return { ok: false, message: "Mã lớp không hợp lệ." };
  }
  if (input.role !== "teacher" && input.role !== "student") {
    return { ok: false, message: "Vai trò tìm kiếm không hợp lệ." };
  }
  try {
    const items = await searchCandidates({
      classId: input.classId,
      role: input.role,
      search: input.search,
    });
    return { ok: true, items };
  } catch (err) {
    return { ok: false, message: mapUnknownError(err) };
  }
}
