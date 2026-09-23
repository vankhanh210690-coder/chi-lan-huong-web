/**
 * Ánh xạ lỗi Postgres/PostgREST sang thông báo tiếng Việt thân thiện.
 *
 * Nguyên tắc:
 *  - KHÔNG lộ SQL, tên bảng, tên cột, stack, service key hay chi tiết nội bộ.
 *  - Ưu tiên phân loại theo `code` (SQLSTATE). Nếu không nhận diện được, trả
 *    thông báo chung.
 *  - `mapUnknownError` chỉ nhận `unknown` — kiểm typeof + Object.hasOwn.
 *  - Không log message gốc ở đây; nơi gọi có thể `console.error` server-side
 *    nếu cần (không đưa vào response client).
 */

const SQLSTATE_MESSAGES: Record<string, string> = {
  // Lỗi quyền (từ _require_admin RAISE ERRCODE = insufficient_privilege)
  "42501": "Bạn không có quyền thực hiện thao tác này.",
  // check_violation — dùng cho validate business rule (name/description/date/status)
  "23514": "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại và thử lại.",
  // unique_violation — mã lớp trùng hoặc membership đã active
  "23505": "Đã tồn tại bản ghi trùng. Vui lòng kiểm tra lại.",
  // foreign_key_violation
  "23503": "Đối tượng liên quan không tồn tại. Có thể đã bị xoá hoặc thay đổi.",
  // not_null_violation
  "23502": "Thiếu thông tin bắt buộc.",
  // no_data_found — thường khi target không tồn tại
  P0002: "Không tìm thấy đối tượng cần thao tác. Có thể đã bị xoá hoặc thay đổi.",
  // invalid_parameter_value
  "22023": "Tham số truyền vào chưa hợp lệ.",
  // invalid_text_representation — ví dụ ép DATE không hợp lệ
  "22P02": "Định dạng dữ liệu chưa đúng.",
};

const MESSAGE_RULES: Array<{ pattern: RegExp; friendly: string }> = [
  {
    pattern: /Mã lớp đã tồn tại/i,
    friendly: "Mã lớp đã tồn tại. Vui lòng chọn mã khác (không phân biệt hoa/thường).",
  },
  {
    pattern: /Mã lớp phải có/i,
    friendly: "Mã lớp phải từ 1 đến 32 ký tự, không tính khoảng trắng đầu/cuối.",
  },
  {
    pattern: /Tên lớp phải có|Tên lớp không được để trống/i,
    friendly: "Tên lớp phải từ 1 đến 150 ký tự, không tính khoảng trắng đầu/cuối.",
  },
  {
    pattern: /Mô tả tối đa/i,
    friendly: "Mô tả tối đa 2000 ký tự.",
  },
  {
    pattern: /Ngày kết thúc phải sau/i,
    friendly: "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.",
  },
  {
    pattern: /Lớp không ở trạng thái active/i,
    friendly: "Lớp đã lưu trữ. Không thể thêm thành viên vào lớp đã lưu trữ.",
  },
  {
    pattern: /Không tìm thấy lớp/i,
    friendly: "Không tìm thấy lớp. Có thể lớp đã bị lưu trữ hoặc xoá.",
  },
  {
    pattern: /Không tìm thấy tài khoản đích/i,
    friendly: "Không tìm thấy tài khoản đích. Có thể tài khoản đã bị xoá.",
  },
  {
    pattern: /Không tìm thấy membership/i,
    friendly: "Không tìm thấy phân công/tư cách thành viên này.",
  },
  {
    pattern: /không phải giáo viên/i,
    friendly: "Tài khoản đích không phải giáo viên.",
  },
  {
    pattern: /không phải học viên/i,
    friendly: "Tài khoản đích không phải học viên.",
  },
  {
    pattern: /Tài khoản đích đang bị khoá/i,
    friendly: "Tài khoản đích đang bị khoá. Vui lòng chọn tài khoản khác.",
  },
  {
    pattern: /Đã có membership active/i,
    friendly: "Người này đã có phân công đang hoạt động trong lớp. Không thể thêm lần nữa.",
  },
  {
    pattern: /Chỉ admin đang hoạt động|Chưa đăng nhập/i,
    friendly: "Phiên đăng nhập không đủ quyền. Vui lòng đăng nhập lại bằng tài khoản quản trị.",
  },
  {
    pattern: /Không được cập nhật trường/i,
    friendly: "Có trường không được phép cập nhật trong yêu cầu. Vui lòng thử lại.",
  },
  {
    pattern: /Patch phải là JSON object/i,
    friendly: "Yêu cầu cập nhật không đúng định dạng.",
  },
];

const GENERIC = "Có lỗi xảy ra khi thực hiện thao tác. Vui lòng thử lại sau.";

interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const toSupabaseError = (err: unknown): SupabaseErrorLike | null => {
  if (!isRecord(err)) return null;
  const code = typeof err.code === "string" ? err.code : null;
  const message = typeof err.message === "string" ? err.message : null;
  const details = typeof err.details === "string" ? err.details : null;
  if (code === null && message === null) return null;
  return { code, message, details };
};

/**
 * Ánh xạ 1 error object bất kỳ (từ supabase-js `.rpc()` hoặc query) sang
 * message tiếng Việt an toàn.
 */
export function mapPostgresError(err: unknown): string {
  const raw = toSupabaseError(err);
  if (!raw) return GENERIC;

  const message = raw.message ?? "";
  for (const rule of MESSAGE_RULES) {
    if (rule.pattern.test(message)) return rule.friendly;
  }

  if (raw.code && SQLSTATE_MESSAGES[raw.code]) {
    return SQLSTATE_MESSAGES[raw.code];
  }

  return GENERIC;
}

/**
 * Dùng khi error đến từ `throw` không phải Supabase (ví dụ session context
 * throw). Không lộ chi tiết.
 */
export function mapUnknownError(err: unknown): string {
  const supa = toSupabaseError(err);
  if (supa) return mapPostgresError(supa);
  return GENERIC;
}
