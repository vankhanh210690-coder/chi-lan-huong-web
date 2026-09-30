/**
 * Ánh xạ lỗi Postgres/PostgREST sang thông báo tiếng Việt an toàn cho module
 * quản lý bài giảng (S2C3 platform).
 *
 * Nguyên tắc:
 *  - KHÔNG lộ SQL, tên bảng, tên cột, stack, key hoặc chi tiết nội bộ ra UI.
 *  - Ưu tiên map theo `message` pattern (cụ thể hoá thông báo) trước, fallback
 *    theo `code` (SQLSTATE) sau. Không nhận diện được → GENERIC.
 *  - Trả về cả `kind: LessonActionKind` để UI switch trạng thái (denied /
 *    conflict / not_found / validation_error / error) mà không cần đọc SQL.
 *  - `mapUnknownError` chỉ nhận `unknown` — kiểm typeof + Object.hasOwn.
 *  - Không log message gốc ở đây; nơi gọi có thể `console.error` server-side
 *    nếu cần (không đưa vào response client).
 *
 * Bằng chứng SQLSTATE + message: đọc trực tiếp trong migration 007
 * (`supabase/migrations/20260924120000_lesson_management_rpcs.sql`) và
 * migration 006 (`20260923110000_create_lessons_and_permissions.sql`) trigger.
 * Chi tiết trong test `tests/s2c3-lessons-errors-map.test.ts`.
 */

import type { LessonActionKind, LessonFieldName } from "./types";

interface FriendlyError {
  kind: LessonActionKind;
  message: string;
  fieldErrors?: Partial<Record<LessonFieldName, string>>;
}

/* -------------------------------------------------------- SQLSTATE fallback */

/**
 * SQLSTATE thực tế RAISE bởi migration 006/007. Chỉ liệt kê những mã có
 * bằng chứng grep được.
 */
const SQLSTATE_FALLBACK: Record<string, FriendlyError> = {
  // 42501 insufficient_privilege — bảo mật / quyền
  //   Migration 007 dùng cho: chưa đăng nhập, tài khoản không active, không
  //   phải admin/teacher, giáo viên không phụ trách lớp/không cùng lớp học
  //   viên, chỉ người tạo hoặc admin, không có quyền xem bài giảng.
  "42501": {
    kind: "denied",
    message: "Bạn không có quyền thực hiện thao tác này.",
  },
  // 22023 invalid_parameter_value — thiếu tham số cơ bản (lesson_id/class_id/
  //   student_id/expected_updated_at/skill/patch).
  "22023": {
    kind: "validation_error",
    message: "Tham số truyền vào chưa hợp lệ. Vui lòng thử lại.",
  },
  // 23514 check_violation — validation nghiệp vụ (URL, title, slug, class
  //   active, lesson archived, patch key sai, patch rỗng…). Migration 006
  //   trigger cũng RAISE nhiều lần cho lifecycle immutable.
  "23514": {
    kind: "validation_error",
    message: "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại và thử lại.",
  },
  // 23505 unique_violation — slug đã tồn tại (không phân biệt hoa/thường).
  "23505": {
    kind: "validation_error",
    message: "Đã tồn tại bản ghi trùng. Vui lòng kiểm tra lại.",
  },
  // 23503 foreign_key_violation — trigger migration 006 dùng cho created_by
  //   hoặc user_id không tồn tại trong profiles.
  "23503": {
    kind: "not_found",
    message: "Đối tượng liên quan không tồn tại. Có thể đã bị xoá hoặc thay đổi.",
  },
  // 23502 not_null_violation — không xảy ra trực tiếp trong RPC nhưng có
  //   thể lên qua trigger nếu client bỏ sót trường bắt buộc.
  "23502": {
    kind: "validation_error",
    message: "Thiếu thông tin bắt buộc.",
  },
  // P0002 no_data_found — không tìm thấy lesson.
  P0002: {
    kind: "not_found",
    message: "Không tìm thấy bài giảng. Có thể đã bị lưu trữ hoặc xoá.",
  },
  // 55P03 lock_not_available — optimistic conflict.
  //   Bằng chứng: migration 007 dòng 509-510, 582-583 RAISE với đúng mã này
  //   khi expected_updated_at lệch với updated_at thực tế trên hàng bài giảng.
  "55P03": {
    kind: "conflict",
    message: "Bài giảng đã được người khác cập nhật. Vui lòng tải lại trang và thử lại.",
  },
};

/* -------------------------------------------------------- Message regex map */

/**
 * Regex khớp message tiếng Việt RAISE từ migration 006/007. Priority cao
 * hơn SQLSTATE fallback vì cụ thể hoá được cho UI form field-error.
 *
 * MỖI regex được validate bởi bằng chứng grep trong test:
 *   tests/s2c3-lessons-errors-map.test.ts
 */
const MESSAGE_RULES: Array<{ pattern: RegExp; result: FriendlyError }> = [
  /* --------- LCP/LUP validation phải đứng TRƯỚC rule "Tài khoản không active"
   * để tránh match nhầm — migration 006 dòng 451 RAISE
   * "Không cấp quyền cho tài khoản không active." là validation nghiệp vụ
   * (target account inactive), khác với migration 007 "Tài khoản không active."
   * (caller inactive → denied). --------- */
  {
    // Migration 006 dòng 337, 437.
    pattern: /Không cấp quyền cho bài giảng không active/i,
    result: {
      kind: "validation_error",
      message: "Không cấp quyền cho bài giảng đã lưu trữ.",
    },
  },
  {
    // Migration 006 dòng 342; migration 007 dòng 208.
    pattern: /Không cấp quyền cho lớp không active|Lớp không active/i,
    result: {
      kind: "validation_error",
      message: "Không cấp quyền cho lớp đã lưu trữ.",
    },
  },
  {
    // Migration 006 dòng 451.
    pattern: /Không cấp quyền cho tài khoản không active/i,
    result: {
      kind: "validation_error",
      message: "Không cấp quyền cho tài khoản đã bị khoá.",
    },
  },
  {
    // Migration 006 dòng 447.
    pattern: /Quyền cá nhân chỉ cấp cho student/i,
    result: {
      kind: "validation_error",
      message: "Chỉ có thể cấp quyền cá nhân cho học viên.",
    },
  },

  /* --------- Denied / auth --------- */
  {
    // Migration 007 dòng 104, 138, 186, 229, 961.
    pattern: /Chưa đăng nhập/i,
    result: {
      kind: "denied",
      message: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.",
    },
  },
  {
    // Migration 007 dòng 110, 197, 240, 969.
    pattern: /Tài khoản không active/i,
    result: {
      kind: "denied",
      message: "Tài khoản của bạn không còn hoạt động. Liên hệ quản trị viên.",
    },
  },
  {
    // Migration 007 dòng 114, 153.
    pattern: /Chỉ admin hoặc giáo viên đang hoạt động/i,
    result: {
      kind: "denied",
      message: "Chỉ quản trị viên hoặc giáo viên đang hoạt động mới thao tác được.",
    },
  },
  {
    // Migration 007 dòng 163, 679, 825, 892.
    pattern: /Chỉ người tạo bài giảng hoặc admin/i,
    result: {
      kind: "denied",
      message: "Chỉ người tạo bài giảng hoặc quản trị viên mới thao tác được.",
    },
  },
  {
    // Migration 007 dòng 201.
    pattern: /Giáo viên không phụ trách lớp/i,
    result: {
      kind: "denied",
      message: "Bạn không phụ trách lớp này nên không thao tác được.",
    },
  },
  {
    // Migration 007 dòng 244.
    pattern: /Giáo viên không cùng lớp với học viên/i,
    result: {
      kind: "denied",
      message: "Bạn không cùng lớp với học viên này nên không thao tác được.",
    },
  },
  {
    // Migration 007 dòng 761, 902.
    pattern: /Không có quyền thu hồi permission ngoài phạm vi/i,
    result: {
      kind: "denied",
      message: "Bạn không có quyền thu hồi phân quyền ngoài phạm vi phụ trách.",
    },
  },
  {
    // Migration 007 dòng 981.
    pattern: /Không có quyền xem bài giảng/i,
    result: {
      kind: "denied",
      message: "Bạn không có quyền xem bài giảng này.",
    },
  },

  /* --------- Conflict (optimistic lock) --------- */
  {
    // Migration 007 dòng 509, 582.
    pattern: /Xung đột phiên bản/i,
    result: {
      kind: "conflict",
      message: "Bài giảng đã được người khác cập nhật. Vui lòng tải lại trang và thử lại.",
      fieldErrors: {
        expected_updated_at: "Phiên bản không khớp. Tải lại trang để lấy phiên bản mới.",
      },
    },
  },

  /* --------- Not found --------- */
  {
    // Migration 007 dòng 159, 499, 622, 675, 821, 976; dòng 633 (không archive được).
    pattern: /Không tìm thấy bài giảng|Không archive được bài giảng/i,
    result: {
      kind: "not_found",
      message: "Không tìm thấy bài giảng. Có thể đã bị lưu trữ hoặc xoá.",
    },
  },

  /* --------- Validation: title/slug/skill --------- */
  {
    // Migration 007 dòng 526.
    pattern: /Tiêu đề bài giảng không được để trống/i,
    result: {
      kind: "validation_error",
      message: "Tiêu đề bài giảng không được để trống.",
      fieldErrors: { title: "Nhập tiêu đề bài giảng (tối đa 200 ký tự)." },
    },
  },
  {
    // Migration 007 dòng 416.
    pattern: /Slug đã tồn tại/i,
    result: {
      kind: "validation_error",
      message: "Slug này đã có bài giảng khác dùng. Chọn slug khác.",
      fieldErrors: { slug: "Slug đã tồn tại (không phân biệt hoa/thường)." },
    },
  },
  {
    // Migration 007 dòng 403, 544.
    pattern: /Thiếu skill|Skill không được để trống/i,
    result: {
      kind: "validation_error",
      message: "Vui lòng chọn kỹ năng (writing/vocabulary/grammar/listening/reading).",
      fieldErrors: { skill: "Chọn 1 trong 5 kỹ năng." },
    },
  },
  {
    // Migration 007 dòng 564.
    pattern: /is_public_warning không được để trống/i,
    result: {
      kind: "validation_error",
      message: "Vui lòng chọn cảnh báo công khai.",
      fieldErrors: { is_public_warning: "Chọn cảnh báo công khai (bật/tắt)." },
    },
  },

  /* --------- Validation: URL (10 nhánh, xem migration 007 dòng 283-360) --------- */
  {
    pattern: /source_url không được để trống/i,
    result: {
      kind: "validation_error",
      message: "Đường dẫn nguồn không được để trống.",
      fieldErrors: { source_url: "Nhập đường dẫn HTTPS công khai." },
    },
  },
  {
    pattern: /source_url phải có 12-2048 ký tự/i,
    result: {
      kind: "validation_error",
      message: "Đường dẫn nguồn phải có từ 12 đến 2048 ký tự.",
      fieldErrors: { source_url: "Kiểm tra độ dài đường dẫn (12–2048 ký tự)." },
    },
  },
  {
    pattern: /source_url chứa ký tự control/i,
    result: {
      kind: "validation_error",
      message: "Đường dẫn chứa ký tự điều khiển không hợp lệ.",
      fieldErrors: { source_url: "Loại bỏ ký tự điều khiển/xuống dòng." },
    },
  },
  {
    pattern: /source_url chứa khoảng trắng/i,
    result: {
      kind: "validation_error",
      message: "Đường dẫn không được chứa khoảng trắng.",
      fieldErrors: { source_url: "Bỏ khoảng trắng trong đường dẫn." },
    },
  },
  {
    pattern: /source_url chứa ký tự backslash/i,
    result: {
      kind: "validation_error",
      message: "Đường dẫn không được chứa dấu \\ (backslash).",
      fieldErrors: { source_url: "Dùng dấu / thay cho dấu \\." },
    },
  },
  {
    pattern: /source_url thiếu hostname/i,
    result: {
      kind: "validation_error",
      message: "Đường dẫn thiếu tên miền.",
      fieldErrors: { source_url: "Kiểm tra lại tên miền sau https://." },
    },
  },
  {
    pattern: /source_url không được chứa userinfo/i,
    result: {
      kind: "validation_error",
      message: "Đường dẫn không được chứa thông tin đăng nhập (user:pass@).",
      fieldErrors: { source_url: "Loại bỏ đoạn user:pass@ trong đường dẫn." },
    },
  },
  {
    pattern: /source_url phải là URL HTTPS hợp lệ/i,
    result: {
      kind: "validation_error",
      message: "Đường dẫn phải bắt đầu bằng https:// và đúng định dạng URL.",
      fieldErrors: { source_url: "Chỉ chấp nhận HTTPS công khai." },
    },
  },

  /* --------- Validation: patch --------- */
  {
    // Migration 007 dòng 473.
    pattern: /Thiếu lesson_id hoặc expected_updated_at/i,
    result: {
      kind: "validation_error",
      message: "Thiếu thông tin bắt buộc để cập nhật bài giảng.",
    },
  },
  {
    // Migration 007 dòng 477.
    pattern: /Patch phải là JSON object/i,
    result: {
      kind: "validation_error",
      message: "Dữ liệu cập nhật không đúng định dạng.",
      fieldErrors: { patch: "Định dạng cập nhật không hợp lệ." },
    },
  },
  {
    // Migration 007 dòng 486.
    pattern: /Không được cập nhật trường/i,
    result: {
      kind: "validation_error",
      message: "Có trường không được phép cập nhật trong yêu cầu.",
      fieldErrors: { patch: "Loại bỏ trường không được phép." },
    },
  },
  {
    // Migration 007 dòng 492.
    pattern: /Patch rỗng/i,
    result: {
      kind: "validation_error",
      message: "Chưa có trường nào được thay đổi.",
      fieldErrors: { patch: "Chỉnh ít nhất một trường trước khi lưu." },
    },
  },
  {
    // Migration 007 dòng 503.
    pattern: /Bài giảng đã lưu trữ/i,
    result: {
      kind: "validation_error",
      message: "Bài giảng đã lưu trữ — không thể sửa.",
    },
  },

  /* --------- Validation: thiếu id --------- */
  {
    // Migration 007 dòng 142, 190, 233, 615, 665-666, 743, 812, 883, 965.
    pattern: /Thiếu (lesson_id|class_id|student_id)/i,
    result: {
      kind: "validation_error",
      message: "Thiếu định danh cần thiết cho thao tác này.",
    },
  },

  /* Trigger migration 006 (LCP/LUP lifecycle) rules đã đặt ở đầu MESSAGE_RULES
   * để đảm bảo priority cao hơn "Tài khoản không active" (denied). */
];

/* -------------------------------------------------------- Public API */

const GENERIC: FriendlyError = {
  kind: "error",
  message: "Có lỗi xảy ra khi thực hiện thao tác. Vui lòng thử lại sau.",
};

interface SupabaseErrorLike {
  code: string | null;
  message: string | null;
  details: string | null;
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
 * Map lỗi từ supabase-js `.rpc()` hoặc `.from().select()` sang thông báo
 * tiếng Việt + kind. Priority: MESSAGE_RULES → SQLSTATE_FALLBACK → GENERIC.
 */
export function mapPostgresError(err: unknown): FriendlyError {
  const raw = toSupabaseError(err);
  if (!raw) return GENERIC;

  const message = raw.message ?? "";
  for (const rule of MESSAGE_RULES) {
    if (rule.pattern.test(message)) {
      return rule.result;
    }
  }

  if (raw.code && SQLSTATE_FALLBACK[raw.code]) {
    return SQLSTATE_FALLBACK[raw.code];
  }

  return GENERIC;
}

/**
 * Wrap cho error bất kỳ đến từ `throw` (session context, network, unknown).
 * Không lộ chi tiết.
 */
export function mapUnknownError(err: unknown): FriendlyError {
  const supa = toSupabaseError(err);
  if (supa) return mapPostgresError(supa);
  return GENERIC;
}
