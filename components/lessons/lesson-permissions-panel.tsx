import { EmptyState, PanelHead } from "@/components/shell/v3-ui";
import { Alert } from "@/components/ui/alert";
import type {
  LessonActionState,
  LessonClassPermissionRow,
  LessonUserPermissionRow,
} from "@/lib/lessons/types";

import { ConfirmActionButton } from "./confirm-action-button";
import { formatDateTime } from "./format";
import { GrantClassPermissionForm, GrantStudentPermissionForm } from "./grant-permission-form";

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
  grantStudentAction: GrantAction;
  buildRevokeStudentAction: (studentId: string) => RevokeAction;
  /**
   * Map `class_id` → `{code, name}` để hiển thị tên lớp thay cho UUID trong danh
   * sách "Lớp đang có quyền". Lớp không có trong map (đã archived hoặc ngoài
   * phạm vi RLS hiện tại) hiển thị fallback "Lớp không nằm trong danh sách quản lý".
   */
  classDirectory: Map<string, { code: string; name: string }>;
  /** Lỗi tải directory tên lớp — hiển thị inline, không chặn form (form dùng picker tự lazy). */
  classDirectoryError: string | null;
}

/** Hàng quyền đang hiệu lực: thẻ kem viền lavender + nút "Thu hồi" viền đỏ. */
const permissionRowClass = "a-card-item flex flex-wrap items-center justify-between gap-3";

/** Tiêu đề danh sách quyền — ngăn với form cấp quyền bằng vạch vàng. */
const listTitleClass =
  "border-t border-[color:var(--a-gold-line)] pt-5 text-[15px] font-semibold text-[color:var(--a-text-on-cream)]";

/**
 * Panel phân quyền bài giảng (admin · giáo viên) — skin V3: hai panel kem
 * `a-panel` (Cấp cho lớp · Cấp riêng cho học viên), tiêu đề có icon + vạch
 * vàng, danh sách quyền dạng thẻ `a-card-item`. Desktop (lg) hai cột,
 * mobile xếp chồng.
 */
export function LessonPermissionsPanel({
  lessonId,
  classPermissions,
  classPermissionsError,
  userPermissions,
  userPermissionsError,
  grantClassAction,
  buildRevokeClassAction,
  grantStudentAction,
  buildRevokeStudentAction,
  classDirectory,
  classDirectoryError,
}: PermissionsPanelProps) {
  const classItems = classPermissions ?? [];
  const userItems = userPermissions ?? [];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
      <section className="a-panel a-panel--pad flex flex-col">
        <PanelHead icon="users">Cấp cho lớp</PanelHead>
        <p className="a-muted -mt-2 mb-4 text-[14px]">
          Tất cả học viên trong lớp active sẽ thấy bài giảng này.
        </p>
        <GrantClassPermissionForm lessonId={lessonId} action={grantClassAction} />

        <div className="mt-6">
          <h3 className={listTitleClass}>
            {classPermissionsError
              ? "Lớp đang có quyền"
              : `Lớp đang có quyền (${classItems.length})`}
          </h3>
          {classDirectoryError && (
            <Alert tone="warning" title="Chưa tải được tên lớp" className="mt-3">
              <p>{classDirectoryError}</p>
              <p className="mt-1">
                Danh sách bên dưới có thể hiển thị &quot;Lớp không nằm trong danh sách quản lý&quot;
                cho đến khi tải lại trang.
              </p>
            </Alert>
          )}
          {classPermissionsError ? (
            <Alert tone="danger" title="Không tải được quyền theo lớp" className="mt-3">
              <p>{classPermissionsError}</p>
              <p className="mt-1">
                Vui lòng tải lại trang. Thao tác thu hồi tạm thời không khả dụng cho đến khi tải lại
                thành công.
              </p>
            </Alert>
          ) : classItems.length === 0 ? (
            <EmptyState illustration="clipboard" title="Chưa cấp cho lớp nào" compact />
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {classItems.map((p) => {
                const cls = classDirectory.get(p.class_id);
                const displayName = cls
                  ? `${cls.code} · ${cls.name}`
                  : "Lớp không nằm trong danh sách quản lý";
                return (
                  <li key={p.id} className={permissionRowClass}>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cls ? "text-[15px] font-semibold" : "a-muted text-[14px] italic"}
                      >
                        {displayName}
                      </p>
                      <p className="a-muted text-[13px]">Cấp lúc {formatDateTime(p.granted_at)}</p>
                    </div>
                    <ConfirmActionButton
                      label="Thu hồi"
                      buttonVariant="danger-outline"
                      size="sm"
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
      </section>

      <section className="a-panel a-panel--pad flex flex-col">
        <PanelHead icon="user">Cấp riêng cho học viên</PanelHead>
        <p className="a-muted -mt-2 mb-4 text-[14px]">
          Cấp quyền ngoài lớp cho từng học viên cụ thể.
        </p>

        <GrantStudentPermissionForm lessonId={lessonId} action={grantStudentAction} />

        <div className="mt-6">
          <h3 className={listTitleClass}>
            {userPermissionsError
              ? "Học viên đang có quyền riêng"
              : `Học viên đang có quyền riêng (${userItems.length})`}
          </h3>
          {userPermissionsError ? (
            <Alert tone="danger" title="Không tải được quyền theo học viên" className="mt-3">
              <p>{userPermissionsError}</p>
            </Alert>
          ) : userItems.length === 0 ? (
            <EmptyState illustration="inbox" title="Chưa cấp riêng cho học viên nào" compact />
          ) : (
            // Danh sách này chỉ hiển thị thời gian cấp + nút thu hồi — chưa
            // hiển thị tên học viên vì contract chưa có batch resolve
            // display_name theo student_id (sẽ bổ sung ở vòng platform
            // tiếp). Không hiện UUID để tránh lộ định danh cho vai trò
            // không cần biết.
            <ul className="mt-3 flex flex-col gap-2">
              {userItems.map((p) => (
                <li key={p.id} className={permissionRowClass}>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold">Quyền cá nhân đang hiệu lực</p>
                    <p className="a-muted text-[13px]">Cấp lúc {formatDateTime(p.granted_at)}</p>
                  </div>
                  <ConfirmActionButton
                    label="Thu hồi"
                    buttonVariant="danger-outline"
                    size="sm"
                    dialogTitle="Xác nhận thu hồi"
                    dialogDescription="Sau khi thu hồi, học viên này sẽ không còn xem được bài giảng qua đường cá nhân. Có thể cấp lại sau."
                    confirmLabel="Thu hồi"
                    action={buildRevokeStudentAction(p.user_id)}
                    successMessage="Đã thu hồi quyền cho học viên."
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
