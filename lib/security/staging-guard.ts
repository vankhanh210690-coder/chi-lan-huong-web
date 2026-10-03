/**
 * Private staging HTTP Basic Authentication guard.
 *
 * Chỉ bật khi `STAGING_PROTECTION_ENABLED === "true"`. Mục tiêu: chặn
 * public truy cập staging preview Vercel (hoặc bất kỳ môi trường nào có
 * biến này) trước khi Supabase auth xử lý session. KHÔNG dùng cho
 * production thật — production để biến này không set hoặc đặt false.
 *
 * Pure logic (không import `next/server`) để test độc lập ở Node runtime
 * mà không cần Edge polyfill. `proxy.ts` sẽ bọc kết quả `GuardDenial` vào
 * `NextResponse` cụ thể cho Edge runtime.
 *
 * Nguyên tắc:
 *  - Fail-closed: bật nhưng thiếu user/password → luôn 401.
 *  - Không log credential. Không trả credential trong response body/header.
 *  - Timing-safe compare qua XOR byte-by-byte (TextEncoder + Uint8Array)
 *    — tương thích cả Edge Runtime (không có `node:crypto`) lẫn Node
 *    runtime; KHÔNG đổi runtime middleware chỉ để dùng `timingSafeEqual`.
 *  - Không short-circuit khi user sai: tính cả password compare rồi mới
 *    `&&` kết quả.
 *  - Decoded Basic payload: tách tại DẤU `:` ĐẦU TIÊN (password có thể
 *    chứa `:`). Không reject chỉ vì vài byte sai — mà vì compare thất bại.
 *  - Base64 decode via `atob` (có trong Edge + Node 24). Invalid base64 /
 *    non-UTF8 payload → 401 (không throw).
 */

export const STAGING_REALM = "Staging";
const DENIAL_BODY = "Authentication required.";
const ROBOTS_TAG = "noindex, nofollow, noarchive";

export interface StagingGuardConfig {
  enabled: boolean;
  user: string | null;
  password: string | null;
}

export interface GuardDenial {
  status: 401;
  headers: {
    "WWW-Authenticate": string;
    "X-Robots-Tag": string;
    "Cache-Control": string;
    "Content-Type": string;
  };
  body: string;
}

/* -------------------------------------------------------- Config */

/**
 * Protection chỉ coi là bật khi string literal `"true"` — tránh bật nhầm
 * do giá trị "false" / "0" / "" lọt vào.
 */
export function isStagingProtectionEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.STAGING_PROTECTION_ENABLED === "true";
}

export function readStagingConfig(env: NodeJS.ProcessEnv = process.env): StagingGuardConfig {
  const user = env.STAGING_BASIC_AUTH_USER;
  const password = env.STAGING_BASIC_AUTH_PASSWORD;
  return {
    enabled: isStagingProtectionEnabled(env),
    user: typeof user === "string" && user.length > 0 ? user : null,
    password: typeof password === "string" && password.length > 0 ? password : null,
  };
}

/* -------------------------------------------------------- Response shape */

function denial(): GuardDenial {
  return {
    status: 401,
    headers: {
      "WWW-Authenticate": `Basic realm="${STAGING_REALM}", charset="UTF-8"`,
      "X-Robots-Tag": ROBOTS_TAG,
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
    },
    body: DENIAL_BODY,
  };
}

export const STAGING_ROBOTS_TAG = ROBOTS_TAG;

/* -------------------------------------------------------- Timing-safe compare */

/**
 * Constant-time string compare qua XOR trên byte. Luôn xử lý
 * `max(a.length, b.length)` byte. Mismatch length cũng rơi vào `diff`
 * ngay từ XOR của length — không short-circuit.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBuf = enc.encode(a);
  const bBuf = enc.encode(b);
  const len = Math.max(aBuf.length, bBuf.length);
  let diff = aBuf.length ^ bBuf.length;
  for (let i = 0; i < len; i++) {
    const av = i < aBuf.length ? aBuf[i] : 0;
    const bv = i < bBuf.length ? bBuf[i] : 0;
    diff |= av ^ bv;
  }
  return diff === 0;
}

/* -------------------------------------------------------- Basic auth parse */

function decodeBase64Utf8(input: string): string | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(input)) return null;
  try {
    const binary = atob(input);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Kiểm Basic Authorization header. Trả `true` nếu khớp cả 2 field.
 *
 * Không throw. Mọi lỗi format (thiếu header, sai scheme, base64 invalid,
 * không có dấu `:`) đều trả `false`. Caller sẽ chuyển thành 401.
 */
export function checkBasicAuth(
  header: string | null | undefined,
  expectedUser: string,
  expectedPassword: string,
): boolean {
  if (typeof header !== "string" || header.length === 0) return false;
  // Case-sensitive scheme name per RFC 7617: "Basic" is canonical.
  // Nhưng trình duyệt gửi đúng "Basic" nên strict compare.
  const spaceIdx = header.indexOf(" ");
  if (spaceIdx <= 0) return false;
  const scheme = header.slice(0, spaceIdx);
  const payload = header.slice(spaceIdx + 1).trim();
  if (scheme !== "Basic") return false;
  if (payload.length === 0) return false;
  const decoded = decodeBase64Utf8(payload);
  if (decoded === null) return false;
  const sep = decoded.indexOf(":");
  if (sep < 0) return false;
  const providedUser = decoded.slice(0, sep);
  const providedPassword = decoded.slice(sep + 1);
  // Luôn tính cả 2 compare — không short-circuit để tránh timing leak
  // trên field user.
  const okUser = timingSafeEqualStr(providedUser, expectedUser);
  const okPassword = timingSafeEqualStr(providedPassword, expectedPassword);
  return okUser && okPassword;
}

/* -------------------------------------------------------- Main entry */

/**
 * Logic chính được `proxy.ts` gọi.
 *
 * Trả:
 *  - `null` nếu cho qua (protection off, hoặc auth thành công).
 *  - `GuardDenial` nếu chặn (401 với WWW-Authenticate + X-Robots-Tag).
 *
 * KHÔNG log, KHÔNG throw.
 */
export function evaluateStagingProtection(
  authorizationHeader: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): GuardDenial | null {
  const config = readStagingConfig(env);
  if (!config.enabled) return null;
  // Fail-closed: enabled nhưng thiếu credential config.
  if (config.user === null || config.password === null) return denial();
  if (!checkBasicAuth(authorizationHeader, config.user, config.password)) {
    return denial();
  }
  return null;
}
