import "server-only";

import { listClasses, ClassQueryError } from "@/lib/classes/queries";
import {
  getLessonClassPermissions,
  getLessonUserPermissions,
  LessonQueryError,
} from "@/lib/lessons/queries";
import type { LessonClassPermissionRow, LessonUserPermissionRow } from "@/lib/lessons/types";

import type { GrantClassOption } from "@/components/lessons/grant-permission-form";

/**
 * Codex vòng 2 mục I.1 + IV: tải song song 3 nguồn dữ liệu cho panel phân
 * quyền bài giảng, dùng `Promise.allSettled` để KHÔNG biến lỗi tải thành
 * danh sách rỗng. Mỗi nguồn có error state riêng để panel hiển thị Alert
 * đúng ngữ cảnh, giữ các panel còn lại hoạt động nếu chỉ một bị lỗi.
 *
 * Dùng chung cho admin + teacher — RLS tự giới hạn phạm vi theo session.
 * listClasses MVP tải tối đa 100 lớp active (đủ cho pilot nhỏ); nếu quy
 * mô tăng cần đổi sang picker dialog có server-side search riêng.
 */

const CLASS_PICKER_MAX = 100;

export interface LessonPermissionsPanelData {
  classPermissions: LessonClassPermissionRow[] | null;
  classPermissionsError: string | null;
  userPermissions: LessonUserPermissionRow[] | null;
  userPermissionsError: string | null;
  availableClasses: GrantClassOption[];
  availableClassesError: string | null;
  classDirectory: Map<string, { code: string; name: string }>;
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
    listClasses({ status: "active", search: "", page: 1, pageSize: CLASS_PICKER_MAX }),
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
  const availableClassesError =
    classesRes.status === "rejected"
      ? friendlyError(classesRes.reason, "Không tải được danh sách lớp.")
      : null;

  const availableClasses: GrantClassOption[] =
    classesPage?.items.map((cls) => ({
      id: cls.id,
      code: cls.code,
      name: cls.name,
    })) ?? [];

  const classDirectory = new Map<string, { code: string; name: string }>(
    availableClasses.map((cls) => [cls.id, { code: cls.code, name: cls.name }]),
  );

  return {
    classPermissions,
    classPermissionsError,
    userPermissions,
    userPermissionsError,
    availableClasses,
    availableClassesError,
    classDirectory,
  };
}
