/**
 * Helper format cho hiển thị. Định dạng vi-VN, tzone Asia/Ho_Chi_Minh.
 * Không xử lý thời gian ở client — dùng server-safe API.
 */

const DATE_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const DATETIME_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return DATE_FORMATTER.format(d);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return DATETIME_FORMATTER.format(d);
}

export function labelClassStatus(status: string): string {
  if (status === "active") return "Đang hoạt động";
  if (status === "archived") return "Đã lưu trữ";
  return status;
}

export function labelMembershipStatus(status: string): string {
  if (status === "active") return "Đang tham gia";
  if (status === "inactive") return "Đã kết thúc";
  return status;
}

export function labelMembershipRole(role: string): string {
  if (role === "teacher") return "Giáo viên";
  if (role === "student") return "Học viên";
  return role;
}
