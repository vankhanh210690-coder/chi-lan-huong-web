/**
 * Nhãn tiếng Việt cho các mã action trong audit_logs. Nhãn mặc định nếu
 * action chưa có trong bảng này là chính mã action (giữ thông tin gốc).
 *
 * Danh sách action hiện có (từ migrations): class.*, lesson.*, membership.*,
 * profile.password_changed, admin_handle_deletion_request,
 * admin_update_profile_sensitive. Khi RPC mới thêm action, thêm nhãn ở đây.
 */
export const ACTION_LABELS: Record<string, string> = {
  "class.create": "Tạo lớp",
  "class.update": "Cập nhật lớp",
  "class.archive": "Lưu trữ lớp",
  "lesson.create": "Tạo bài giảng",
  "lesson.update": "Cập nhật bài giảng",
  "lesson.archive": "Lưu trữ bài giảng",
  "lesson.view": "Mở bài giảng",
  "lesson.permission.user.grant": "Cấp quyền cá nhân",
  "lesson.permission.user.revoke": "Thu hồi quyền cá nhân",
  "lesson.permission.class.grant": "Cấp quyền theo lớp",
  "lesson.permission.class.revoke": "Thu hồi quyền theo lớp",
  "membership.add_student": "Thêm học viên vào lớp",
  "membership.assign_teacher": "Gán giáo viên",
  "membership.end": "Kết thúc thành viên",
  "profile.password_changed": "Đổi mật khẩu",
  admin_update_profile_sensitive: "Cập nhật hồ sơ nhạy cảm (admin)",
  admin_handle_deletion_request: "Xử lý yêu cầu xoá dữ liệu",
  admin_create_account: "Tạo tài khoản",
  admin_reset_password: "Đặt lại mật khẩu",
  admin_update_setting: "Cập nhật cài đặt",
};

export function labelAction(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export const TARGET_LABELS: Record<string, string> = {
  class: "Lớp",
  lesson: "Bài giảng",
  class_membership: "Thành viên lớp",
  lesson_class_permission: "Quyền theo lớp",
  lesson_user_permission: "Quyền cá nhân",
  profile: "Tài khoản",
  data_deletion_request: "Yêu cầu xoá dữ liệu",
  system_setting: "Cài đặt hệ thống",
  membership: "Thành viên lớp",
};

export function labelTarget(targetType: string | null): string {
  if (!targetType) return "—";
  return TARGET_LABELS[targetType] ?? targetType;
}

export function labelRole(role: string | null): string {
  if (!role) return "—";
  const map: Record<string, string> = {
    admin: "Quản trị",
    teacher: "Giáo viên",
    student: "Học viên",
  };
  return map[role] ?? role;
}

/**
 * Nhãn tiếng Việt cho khoá trong `meta` (cột Chi tiết / panel chi tiết).
 * Khoá chưa có nhãn → giữ nguyên mã gốc.
 */
export const META_KEY_LABELS: Record<string, string> = {
  code: "Mã",
  name: "Tên",
  slug: "Slug",
  skill: "Kỹ năng",
  role: "Vai trò",
  key: "Khoá cấu hình",
  keys_updated: "Trường cập nhật",
  new_status: "Trạng thái mới",
  status: "Trạng thái",
  source_type: "Loại nguồn",
  lesson_id: "Bài giảng",
  class_id: "Lớp",
  user_id: "Người dùng",
  reason: "Lý do",
  student_code: "Mã học viên",
  membership_role: "Vai trò trong lớp",
};

export function labelMetaKey(key: string): string {
  return META_KEY_LABELS[key] ?? key;
}
