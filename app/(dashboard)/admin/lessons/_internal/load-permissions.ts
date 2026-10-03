import "server-only";

import { listClasses, ClassQueryError } from "@/lib/classes/queries";
import {
  getLessonClassPermissions,
  getLessonUserPermissions,
  LessonQueryError,
} from "@/lib/lessons/queries";
import type { LessonClassPermissionRow, LessonUserPermissionRow } from "@/lib/lessons/types";

/**
 * Load song song dữ liệu cho panel phân quyền:
 *  - classPermissions / userPermissions: 2 bảng quyền của bài giảng.
 *  - classDirectory: map `class_id → {code, name}` để hiển thị tên lớp trong
 *    danh sách "Lớp đang có quyền". Trước S2C3.5, directory này còn được
 *    dùng để pre-load picker lớp; từ S2C3.5 picker tự lazy-fetch qua
 *    `searchLessonClassCandidatesAction`, nên directory chỉ phục vụ hiển
 *    thị lịch sử.
 *
 * Dùng `Promise.allSettled` để lỗi một nguồn không biến các nguồn khác
 * thành danh sách rỗng. Dùng chung cho admin + teacher — RLS giới hạn
 * phạm vi theo session.
 */

const CLASS_DIRECTORY_MAX = 100;

export interface LessonPermissionsPanelData {
  classPermissions: LessonClassPermissionRow[] | null;
  classPermissionsError: string | null;
  userPermissions: LessonUserPermissionRow[] | null;
  userPermissionsError: string | null;
  classDirectory: Map<string, { code: string; name: string }>;
  classDirectoryError: string | null;
}

function friendlyError(reason: unknown, fallback: string): string {
  if (reason instanceof LessonQueryError || reason instanceof ClassQueryError) {
    return reason.message;
  }
  return fallback;
}

export async function loadLessonPermissionsPanelData(
  lessonId: string,
): Promise<LessonPermissionsPanelData> {
  const [classPermsRes, userPermsRes, classesRes] = await Promise.allSettled([
    getLessonClassPermissions(lessonId),
    getLessonUserPermissions(lessonId),
    listClasses({ status: "active", search: "", page: 1, pageSize: CLASS_DIRECTORY_MAX }),
  ]);

  const classPermissions = classPermsRes.status === "fulfilled" ? classPermsRes.value : null;
  const classPermissionsError =
    classPermsRes.status === "rejected"
      ? friendlyError(classPermsRes.reason, "Không tải được quyền theo lớp.")
      : null;

  const userPermissions = userPermsRes.status === "fulfilled" ? userPermsRes.value : null;
  const userPermissionsError =
    userPermsRes.status === "rejected"
      ? friendlyError(userPermsRes.reason, "Không tải được quyền theo học viên.")
      : null;

  const classesPage = classesRes.status === "fulfilled" ? classesRes.value : null;
  const classDirectoryError =
    classesRes.status === "rejected"
      ? friendlyError(classesRes.reason, "Không tải được tên lớp.")
      : null;

  const classDirectory = new Map<string, { code: string; name: string }>(
    (classesPage?.items ?? []).map((cls) => [cls.id, { code: cls.code, name: cls.name }]),
  );

  return {
    classPermissions,
    classPermissionsError,
    userPermissions,
    userPermissionsError,
    classDirectory,
    classDirectoryError,
  };
}
