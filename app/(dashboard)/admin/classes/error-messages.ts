/**
 * Thông báo lỗi client-side dùng chung cho các thao tác quản lý lớp.
 *
 * Dùng cho trường hợp action ném exception ngoài dự kiến (mạng, timeout,
 * server 500) — server đã có ánh xạ lỗi tiếng Việt trong `lib/classes/errors.ts`;
 * chuỗi ở đây chỉ dùng làm fallback client-side.
 *
 * Không lộ stack, SQL, schema, service key hoặc thông tin nội bộ.
 */

export const GENERIC_ACTION_ERROR =
  "Có lỗi xảy ra khi thực hiện thao tác. Vui lòng kiểm tra kết nối và thử lại.";

export const GENERIC_SEARCH_ERROR = "Không tải được danh sách. Vui lòng thử lại.";
