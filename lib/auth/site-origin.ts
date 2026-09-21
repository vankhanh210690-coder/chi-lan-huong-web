/**
 * Server-only helper: origin chuẩn của site cho auth callback + password
 * recovery redirect (Codex S1C vòng 2 + vòng 3).
 *
 * Nguồn: biến môi trường `NEXT_PUBLIC_SITE_URL`.
 * Chỉ chấp nhận URL tuyệt đối dùng `http:` hoặc `https:`.
 *
 * - Production (`NODE_ENV === "production"`): thiếu biến hoặc URL không hợp
 *   lệ → ném `SiteOriginConfigError` (fail-closed). KHÔNG tự rơi về localhost.
 * - Development / test: nếu thiếu, dùng fallback `http://localhost:3000` rõ ràng.
 *
 * `buildSiteUrl(path)` chỉ chấp nhận đường path nội bộ tuyệt đối và xác
 * minh URL kết quả có `origin === getSiteOrigin()`. Chặn `//evil.example`,
 * `/\evil.example`, control char, URL tuyệt đối và mọi input có thể đổi
 * scheme/host/port.
 */

import "server-only";

export class SiteOriginConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SiteOriginConfigError";
  }
}

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const DEV_FALLBACK = "http://localhost:3000";
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;

function normalize(raw: string): string {
  const url = new URL(raw);
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    throw new SiteOriginConfigError("NEXT_PUBLIC_SITE_URL phải dùng giao thức http hoặc https.");
  }
  // `url.origin` không có trailing slash, không path.
  return url.origin;
}

export function getSiteOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.NEXT_PUBLIC_SITE_URL?.trim();
  const isProduction = env.NODE_ENV === "production";

  if (raw && raw.length > 0) {
    try {
      return normalize(raw);
    } catch (err) {
      if (err instanceof SiteOriginConfigError) throw err;
      throw new SiteOriginConfigError("NEXT_PUBLIC_SITE_URL không phải URL hợp lệ.");
    }
  }

  if (isProduction) {
    throw new SiteOriginConfigError("Thiếu NEXT_PUBLIC_SITE_URL trong môi trường production.");
  }
  return DEV_FALLBACK;
}

/**
 * Tạo URL tuyệt đối cho một đường path nội bộ, dùng `new URL(path, origin)`.
 * Codex S1C vòng 3 — mục 3:
 *  - Chỉ nhận path bắt đầu bằng đúng một `/`.
 *  - Từ chối `//`, backslash, control char, URL tuyệt đối.
 *  - Sau khi build, verify `result.origin === getSiteOrigin(env)`. Nếu input
 *    làm URL kết quả trỏ origin khác → throw.
 */
export function buildSiteUrl(path: string, env: NodeJS.ProcessEnv = process.env): URL {
  if (typeof path !== "string" || path.length === 0) {
    throw new SiteOriginConfigError("Path phải là chuỗi không rỗng.");
  }
  if (CONTROL_CHARS.test(path)) {
    throw new SiteOriginConfigError("Path chứa ký tự điều khiển không hợp lệ.");
  }
  if (!path.startsWith("/")) {
    throw new SiteOriginConfigError("Path phải bắt đầu bằng '/'.");
  }
  if (path.startsWith("//")) {
    throw new SiteOriginConfigError("Path không được bắt đầu bằng '//'.");
  }
  if (path.includes("\\")) {
    throw new SiteOriginConfigError("Path không được chứa backslash.");
  }
  // Cấm scheme sau dấu / đầu (bắt các dạng như "/http://" — vô nghĩa nhưng
  // an toàn dư).
  if (/^[a-z][a-z0-9+.-]*:/i.test(path.slice(1))) {
    throw new SiteOriginConfigError("Path chứa scheme không hợp lệ.");
  }

  const origin = getSiteOrigin(env);
  const result = new URL(path, origin);
  if (result.origin !== origin) {
    throw new SiteOriginConfigError(
      "URL kết quả không thuộc site origin — input làm thay đổi origin.",
    );
  }
  return result;
}
