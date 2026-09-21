/**
 * Validate `next` URL query — chống open redirect và chống chuyển hướng
 * sai vai trò (Codex S1C vòng 2 + vòng 3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * `safeRedirect(input, fallback)` — chỉ chấp nhận đường dẫn nội bộ tuyệt đối:
 *  - Bắt đầu bằng đúng một "/" (không phải "//").
 *  - Không chứa scheme, backslash, control char, không quá 512 ký tự.
 *
 * `safeRedirectForRole(input, role, fallback?)` — bổ sung:
 *  - Chuẩn hoá URL trước khi kiểm tra vai trò để chặn traversal
 *    (`/student/../admin`, `/student/%2e%2e/admin`, `/student/%5c../admin`, …).
 *  - Reject bất kỳ percent-encoding nào trong path (route S1C không cần).
 *  - Parse với dummy internal origin, verify origin của kết quả === dummy
 *    (đảm bảo input không có tác dụng đổi origin).
 *  - Kiểm tra `pathname` sau chuẩn hoá theo vùng role. Chỉ chấp nhận
 *    `pathname === home` hoặc `pathname.startsWith(home + "/")`.
 *  - Giữ nguyên `search` và `hash` hợp lệ sau khi pathname đã được xác nhận.
 *
 * Nguồn mapping role → home: `homeForRole` trong `lib/auth/redirect-role.ts`
 * (Codex S1C vòng 3 — mục 2: chỉ 1 nguồn, không nhân bản).
 */

import type { Role } from "./roles";
import { homeForRole } from "./redirect-role";

const MAX_LEN = 512;
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;

// Dummy origin dùng để normalize path. Không tồn tại như một site thật —
// chỉ để `new URL(input, DUMMY_ORIGIN)` có origin cụ thể để so sánh.
const DUMMY_ORIGIN = "https://internal.local";

export function safeRedirect(input: string | null | undefined, fallback: string): string {
  if (typeof input !== "string") return fallback;
  if (input.length === 0 || input.length > MAX_LEN) return fallback;
  if (CONTROL_CHARS.test(input)) return fallback;

  // Chỉ chấp nhận đường tương đối bắt đầu bằng "/" duy nhất.
  if (!input.startsWith("/")) return fallback;
  if (input.startsWith("//")) return fallback;
  if (input.startsWith("/\\")) return fallback;

  // Ngăn backslash và scheme.
  if (input.includes("\\")) return fallback;
  if (/^[a-z][a-z0-9+.-]*:/i.test(input.slice(1))) return fallback;

  return input;
}

/**
 * Trả về URL an toàn thuộc khu vực role. Nếu `input` không hợp lệ hoặc trỏ
 * ra ngoài khu vực role hiện tại thì trả về `fallback` (mặc định = home role).
 *
 * KHÔNG chấp nhận traversal (dot segment, encoded dot/slash/backslash) —
 * WHATWG URL chuẩn hoá `/student/../admin` thành `/admin`, sau đó kiểm
 * vùng role sẽ từ chối.
 */
export function safeRedirectForRole(
  input: string | null | undefined,
  role: Role,
  fallback: string = homeForRole(role),
): string {
  const home = homeForRole(role);

  // Bước 1: kiểm tra thô — chặn scheme, //, backslash, control char, quá dài.
  const raw = safeRedirect(input, "");
  if (raw === "") return fallback;

  // Bước 2: tách path/query/hash trước khi kiểm percent-encoding, để không
  // đụng phần query (nơi có thể chứa `%` hợp lệ, ví dụ giá trị filter).
  const hashIdx = raw.indexOf("#");
  const queryIdx = raw.indexOf("?");
  const pathEnd =
    hashIdx === -1 && queryIdx === -1
      ? raw.length
      : Math.min(...[hashIdx, queryIdx].filter((i) => i !== -1));
  const pathRaw = raw.slice(0, pathEnd);

  // Route S1C không dùng percent-encoding trong path. Bất kỳ `%` trong path
  // đều là dấu hiệu traversal/obfuscation → reject sớm.
  if (pathRaw.includes("%")) return fallback;

  // Bước 3: parse với dummy origin. Nếu parse fail hoặc origin của URL sau
  // parse KHÔNG khớp dummy → input có tác dụng đổi origin → reject.
  let normalized: URL;
  try {
    normalized = new URL(raw, DUMMY_ORIGIN);
  } catch {
    return fallback;
  }
  if (normalized.origin !== DUMMY_ORIGIN) return fallback;

  // Bước 4: `pathname` sau parse đã được WHATWG URL chuẩn hoá cho `..`, `.`.
  // Ví dụ: `/student/../admin` → `/admin`.
  const pathname = normalized.pathname;

  // Bước 5: chống prefix bug (`/student-evil` khi role = student).
  const match = pathname === home || pathname.startsWith(`${home}/`);
  if (!match) return fallback;

  // Bước 6: dựng lại URL nội bộ, giữ nguyên query/hash sau khi pathname đã
  // xác nhận. Không dùng chuỗi ban đầu để tránh ẩn ký tự khác thường.
  return `${pathname}${normalized.search}${normalized.hash}`;
}
