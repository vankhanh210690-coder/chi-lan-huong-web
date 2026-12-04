/**
 * System settings — danh sách key cho phép + schema mặc định.
 *
 * Chỉ các key được định nghĩa ở đây mới xuất hiện trong UI quản trị. Thêm
 * key mới = thêm 1 entry + đảm bảo migration/UI backward-compatible.
 */

export type SettingKey =
  | "site.display_name"
  | "site.support_email"
  | "site.hero_subtitle"
  | "maintenance.enabled"
  | "maintenance.message"
  | "policy.default_review_sla_hours";

export interface SettingSchema {
  key: SettingKey;
  label: string;
  description: string;
  kind: "text" | "textarea" | "boolean" | "integer";
  default: unknown;
  group: "site" | "maintenance" | "policy";
  maxLength?: number;
  min?: number;
  max?: number;
}

export const SETTINGS_SCHEMA: SettingSchema[] = [
  {
    key: "site.display_name",
    label: "Tên hiển thị",
    description: "Tên dự án hiển thị trên các trang (header, title).",
    kind: "text",
    default: "Lê Viên Lan Hương — Luyện Writing",
    group: "site",
    maxLength: 120,
  },
  {
    key: "site.support_email",
    label: "Email hỗ trợ",
    description: "Email hiển thị cho học viên khi gặp sự cố.",
    kind: "text",
    default: "lvlhhuong@gmail.com",
    group: "site",
    maxLength: 120,
  },
  {
    key: "site.hero_subtitle",
    label: "Khẩu hiệu phụ",
    description: "Dòng phụ hiển thị trên trang đăng nhập / landing.",
    kind: "textarea",
    default: "Học rõ nét · Viết tự tin.",
    group: "site",
    maxLength: 240,
  },
  {
    key: "maintenance.enabled",
    label: "Bật bảo trì",
    description:
      "Khi bật, học viên/giáo viên thấy thông báo bảo trì; admin vẫn vào được để xử lý.",
    kind: "boolean",
    default: false,
    group: "maintenance",
  },
  {
    key: "maintenance.message",
    label: "Thông điệp bảo trì",
    description: "Hiển thị khi chế độ bảo trì bật.",
    kind: "textarea",
    default: "Hệ thống đang bảo trì. Vui lòng quay lại sau ít phút.",
    group: "maintenance",
    maxLength: 500,
  },
  {
    key: "policy.default_review_sla_hours",
    label: "SLA duyệt bài mặc định (giờ)",
    description:
      "Số giờ tối đa cho một lượt chấm bài mới. Dùng làm mặc định khi tạo nhiệm vụ chấm.",
    kind: "integer",
    default: 48,
    group: "policy",
    min: 1,
    max: 24 * 30,
  },
];

export const SETTING_GROUP_LABELS: Record<SettingSchema["group"], string> = {
  site: "Cấu hình website",
  maintenance: "Bảo trì",
  policy: "Chính sách",
};
