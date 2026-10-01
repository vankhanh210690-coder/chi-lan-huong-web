import { Alert } from "@/components/ui/alert";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type {
  LessonActionState,
  LessonClassPermissionRow,
  LessonUserPermissionRow,
} from "@/lib/lessons/types";

import { ConfirmActionButton } from "./confirm-action-button";
import { formatDateTime } from "./format";
import { GrantClassPermissionForm, type GrantClassOption } from "./grant-permission-form";

type GrantAction = (prev: LessonActionState, fd: FormData) => Promise<LessonActionState>;
type RevokeAction = () => Promise<LessonActionState>;

interface PermissionsPanelProps {
  lessonId: string;
  classPermissions: LessonClassPermissionRow[] | null;
  /** Lỗi khi tải quyền theo lớp — nếu khác null, panel hiện Alert thay cho EmptyState. */
  classPermissionsError: string | null;
  userPermissions: LessonUserPermissionRow[] | null;
  /** Lỗi khi tải quyền theo học viên — tương tự classPermissionsError. */
  userPermissionsError: string | null;
  grantClassAction: GrantAction;
  buildRevokeClassAction: (classId: string) => RevokeAction;
  /** Danh sách lớp active em được quản lý. Dùng cho picker tên lớp. */
  availableClasses: GrantClassOption[];
  /** Lỗi khi tải danh sách lớp (RLS/network). */
  availableClassesError: string | null;
  /**
   * Map `class_id` → `{code, name}` để hiển thị tên lớp thay cho UUID trong danh
   * sách "Lớp đang có quyền". Lớp không có trong map (đã archived hoặc ngoài
   * phạm vi RLS hiện tại) hiển thị fallback "Lớp không nằm trong danh sách quản lý".
   */
  classDirectory: Map<string, { code: string; name: string }>;
}

export function LessonPermissionsPanel({
  lessonId,
  classPermissions,
  classPermissionsError,
  userPermissions,
  userPermissionsError,
  grantClassAction,
  buildRevokeClassAction,
  availableClasses,
  availableClassesError,
  classDirectory,
}: PermissionsPanelProps) {
  const classItems = classPermissions ?? [];
  const userCount = userPermissions?.length ?? 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader
          title="Cấp cho lớp"
          description="Tất cả học viên trong lớp active sẽ thấy bài giảng này."
        />
        <GrantClassPermissionForm
          lessonId={lessonId}
          action={grantClassAction}
          availableClasses={availableClasses}
          availableClassesError={availableClassesError}
        />

        <div className="mt-6">
          <h3 className="text-[14px] font-semibold text-[color:var(--color-text-primary)]">
            {classPermissionsError
              ? "Lớp đang có quyền"
              : `Lớp đang có quyền (${classItems.length})`}
          </h3>
          {classPermissionsError ? (
            <Alert tone="danger" title="Không tải được quyền theo lớp" className="mt-3">
              <p>{classPermissionsError}</p>
              <p className="mt-1">
                Vui lòng tải lại trang. Thao tác thu hồi tạm thời không khả dụng cho đến khi tải lại
                thành công.
              </p>
            </Alert>
          ) : classItems.length === 0 ? (
            <EmptyState title="Chưa cấp cho lớp nào" />
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {classItems.map((p) => {
                const cls = classDirectory.get(p.class_id);
                const displayName = cls
                  ? `${cls.code} · ${cls.name}`
                  : "Lớp không nằm trong danh sách quản lý";
                return (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[color:var(--color-border)] px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className={
                          cls
                            ? "text-[14px] font-medium text-[color:var(--color-text-primary)]"
                            : "text-[14px] italic text-[color:var(--color-text-muted)]"
                        }
                      >
                        {displayName}
                      </p>
                      <p className="text-[12px] text-[color:var(--color-text-muted)]">
                        Cấp lúc {formatDateTime(p.granted_at)}
                      </p>
                    </div>
                    <ConfirmActionButton
                      label="Thu hồi"
                      buttonVariant="danger"
                      dialogTitle="Xác nhận thu hồi"
                      dialogDescription="Sau khi thu hồi, học viên thuộc lớp này sẽ không còn xem được bài giảng qua đường lớp. Có thể cấp lại sau."
                      confirmLabel="Thu hồi"
                      action={buildRevokeClassAction(p.class_id)}
                      successMessage="Đã thu hồi quyền cho lớp."
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Cấp riêng cho học viên"
          description="Cấp quyền ngoài lớp cho từng học viên cụ thể."
        />

        {/*
         * Codex vòng 2 mục I.2: platform hiện CHƯA có query tìm học viên trong
         * phạm vi giáo viên. Ẩn form "Cấp cho học viên" ở vòng UI này để tránh
         * ép dán UUID. RPC nền tảng vẫn giữ nguyên — chức năng chỉ bị ẩn khỏi
         * UI, không bị xoá.
         */}
        <Alert tone="info" title="Chức năng đang được bổ sung">
          <p>
            Cấp riêng cho từng học viên sẽ được bổ sung sau. Hiện tại, hãy cấp bài giảng theo lớp.
          </p>
        </Alert>

        <div className="mt-6">
          <h3 className="text-[14px] font-semibold text-[color:var(--color-text-primary)]">
            {userPermissionsError
              ? "Học viên đang có quyền riêng"
              : `Học viên đang có quyền riêng (${userCount})`}
          </h3>
          {userPermissionsError ? (
            <Alert tone="danger" title="Không tải được quyền theo học viên" className="mt-3">
              <p>{userPermissionsError}</p>
            </Alert>
          ) : userCount === 0 ? (
            <EmptyState title="Chưa cấp riêng cho học viên nào" />
          ) : (
            <Alert
              tone="info"
              title={`Có ${userCount} học viên đang có quyền riêng`}
              className="mt-3"
            >
              <p>
                Danh sách chi tiết sẽ hiển thị trong khu vực quản trị viên ở phiên bản sau. UI hiện
                tại không hiển thị mã học viên để tránh lộ dữ liệu cá nhân.
              </p>
            </Alert>
          )}
        </div>
      </Card>
    </div>
  );
}
