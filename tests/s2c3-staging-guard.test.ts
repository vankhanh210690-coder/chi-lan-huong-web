/**
 * Private staging guard — unit + integration regression test.
 *
 * Bao các kịch bản Codex yêu cầu (25 case). Mục tiêu:
 *  - Kiểm fail-closed + 401 + WWW-Authenticate + X-Robots-Tag.
 *  - Không short-circuit timing leak.
 *  - Không bypass bằng query/trailing slash/encoded path.
 *  - Không phá Supabase proxy khi tắt (snapshot header + status).
 *  - Không rò credential ra response/log.
 *  - Client bundle sau `pnpm build` không chứa giá trị test.
 *  - Production mặc định (biến tắt) không bị khóa và không bị noindex.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";

const TEST_USER = "staging-test-user-REPLACE";
const TEST_PASSWORD = "fake-staging-pw-TEST-ONLY";
const TEST_CREDENTIAL = Buffer.from(`${TEST_USER}:${TEST_PASSWORD}`).toString("base64");

type EnvMap = Record<string, string | undefined>;

function withEnv(env: EnvMap) {
  const original = { ...process.env };
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return () => {
    process.env = original;
  };
}

/* -------------------- Unit tests on pure logic -------------------- */

describe("staging guard — pure logic (lib/security/staging-guard.ts)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("[1] protection tắt → evaluateStagingProtection trả null (không chặn)", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: undefined,
      STAGING_BASIC_AUTH_USER: undefined,
      STAGING_BASIC_AUTH_PASSWORD: undefined,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    expect(evaluateStagingProtection(null)).toBe(null);
    expect(evaluateStagingProtection(`Basic ${TEST_CREDENTIAL}`)).toBe(null);
    restore();
  });

  it('[1b] STAGING_PROTECTION_ENABLED="false" → tắt (chỉ "true" literal bật)', async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "false",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    expect(evaluateStagingProtection(null)).toBe(null);
    restore();
  });

  it("[2] protection bật + credential đúng → cho qua (null)", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    expect(evaluateStagingProtection(`Basic ${TEST_CREDENTIAL}`)).toBe(null);
    restore();
  });

  it("[3] Thiếu Authorization header → 401 với WWW-Authenticate", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    const d = evaluateStagingProtection(null);
    expect(d).not.toBe(null);
    expect(d!.status).toBe(401);
    expect(d!.headers["WWW-Authenticate"]).toMatch(/^Basic realm="Staging"/);
    restore();
  });

  it("[4] Sai username → 401", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    const wrong = Buffer.from(`WRONG:${TEST_PASSWORD}`).toString("base64");
    expect(evaluateStagingProtection(`Basic ${wrong}`)?.status).toBe(401);
    restore();
  });

  it("[5] Sai password → 401", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    const wrong = Buffer.from(`${TEST_USER}:WRONG`).toString("base64");
    expect(evaluateStagingProtection(`Basic ${wrong}`)?.status).toBe(401);
    restore();
  });

  it("[6] Malformed Basic header (base64 invalid) → 401", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    expect(evaluateStagingProtection("Basic !!!not@base64!!!")?.status).toBe(401);
    expect(evaluateStagingProtection("Basic ")?.status).toBe(401);
    restore();
  });

  it("[7] Scheme không phải Basic → 401 (reject khác-5-ký-tự + prefix giống)", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    expect(evaluateStagingProtection(`Bearer ${TEST_CREDENTIAL}`)?.status).toBe(401);
    // scheme = "Basics" (6 ký tự) KHÔNG được chấp nhận
    expect(evaluateStagingProtection(`Basics ${TEST_CREDENTIAL}`)?.status).toBe(401);
    // scheme = "BasicX" (6 ký tự) KHÔNG được chấp nhận
    expect(evaluateStagingProtection(`BasicX ${TEST_CREDENTIAL}`)?.status).toBe(401);
    // missing scheme entirely
    expect(evaluateStagingProtection(TEST_CREDENTIAL)?.status).toBe(401);
    restore();
  });

  it("[7b] Scheme case-INSENSITIVE theo RFC 7235 — 'Basic'/'basic'/'BASIC'/'bAsIc' đều hợp lệ nếu credential đúng (QA L1 fix)", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    for (const scheme of ["Basic", "basic", "BASIC", "bAsIc", "BaSiC", "basIC"]) {
      expect(
        evaluateStagingProtection(`${scheme} ${TEST_CREDENTIAL}`),
        `scheme "${scheme}" phải được accept khi credential đúng`,
      ).toBe(null);
    }
    restore();
  });

  it("[7c] Scheme case-insensitive KHÔNG nới lỏng payload — vẫn phải credential đúng", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    const wrong = Buffer.from(`${TEST_USER}:XX`).toString("base64");
    // lowercase scheme + sai password → vẫn 401
    expect(evaluateStagingProtection(`basic ${wrong}`)?.status).toBe(401);
    // uppercase scheme + sai username → vẫn 401
    const wrongUser = Buffer.from(`XX:${TEST_PASSWORD}`).toString("base64");
    expect(evaluateStagingProtection(`BASIC ${wrongUser}`)?.status).toBe(401);
    restore();
  });

  it("[7d] Scheme case-insensitive KHÔNG dùng locale (Turkish I) — 'BASİC' với dotted-I (U+0130) phải REJECT", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    // U+0130 LATIN CAPITAL LETTER I WITH DOT ABOVE lowercase bằng locale
    // Turkish là "i" (U+0069) — nhưng ta dùng byte-code lowercase, KHÔNG
    // locale → "BASİC" (6 code-point, length ASCII khác 5) reject.
    expect(evaluateStagingProtection(`BASİC ${TEST_CREDENTIAL}`)?.status).toBe(401);
    restore();
  });

  it("[8] Basic payload không có dấu `:` → 401", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    const noColon = Buffer.from("just-user-no-separator").toString("base64");
    expect(evaluateStagingProtection(`Basic ${noColon}`)?.status).toBe(401);
    restore();
  });

  it("[9] Protection bật nhưng thiếu STAGING_BASIC_AUTH_USER → fail-closed 401", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: undefined,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    // Dù credential header "đúng" theo giá trị test, không có user config
    // thì guard vẫn 401 — không bao giờ cho qua khi thiếu config.
    expect(evaluateStagingProtection(`Basic ${TEST_CREDENTIAL}`)?.status).toBe(401);
    expect(evaluateStagingProtection(null)?.status).toBe(401);
    restore();
  });

  it("[10] Protection bật nhưng thiếu STAGING_BASIC_AUTH_PASSWORD → fail-closed 401", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: undefined,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    expect(evaluateStagingProtection(`Basic ${TEST_CREDENTIAL}`)?.status).toBe(401);
    restore();
  });

  it("[10b] USER/PASSWORD rỗng string → coi như thiếu (fail-closed)", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: "",
      STAGING_BASIC_AUTH_PASSWORD: "",
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    const empty = Buffer.from(":").toString("base64");
    expect(evaluateStagingProtection(`Basic ${empty}`)?.status).toBe(401);
    restore();
  });

  it("[11] Response 401 có WWW-Authenticate + X-Robots-Tag + Cache-Control: no-store", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    const d = evaluateStagingProtection(null)!;
    expect(d.headers["WWW-Authenticate"]).toBe('Basic realm="Staging", charset="UTF-8"');
    expect(d.headers["X-Robots-Tag"]).toBe("noindex, nofollow, noarchive");
    expect(d.headers["Cache-Control"]).toBe("no-store");
    restore();
  });

  it("[20] Response không chứa giá trị credential (user/pass) trong body hoặc header", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    const d = evaluateStagingProtection(null)!;
    const dump = JSON.stringify(d);
    expect(dump).not.toContain(TEST_USER);
    expect(dump).not.toContain(TEST_PASSWORD);
    expect(dump).not.toContain(TEST_CREDENTIAL);
    restore();
  });

  it("[20b] Response không log credential — guard pure function, không gọi console.*", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const spyErr = vi.spyOn(console, "error").mockImplementation(() => {});
    const spyWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const { evaluateStagingProtection } = await import("@/lib/security/staging-guard");
    evaluateStagingProtection(null);
    evaluateStagingProtection(`Basic ${TEST_CREDENTIAL}`);
    const wrong = Buffer.from(`${TEST_USER}:XX`).toString("base64");
    evaluateStagingProtection(`Basic ${wrong}`);
    expect(spy).not.toHaveBeenCalled();
    expect(spyErr).not.toHaveBeenCalled();
    expect(spyWarn).not.toHaveBeenCalled();
    spy.mockRestore();
    spyErr.mockRestore();
    spyWarn.mockRestore();
    restore();
  });
});

/* -------------------- Timing-safe compare -------------------- */

describe("timingSafeEqualStr — không short-circuit", () => {
  it("khớp exact → true", async () => {
    const { timingSafeEqualStr } = await import("@/lib/security/staging-guard");
    expect(timingSafeEqualStr("abc", "abc")).toBe(true);
    expect(timingSafeEqualStr("", "")).toBe(true);
    expect(timingSafeEqualStr("Nguyễn Văn A", "Nguyễn Văn A")).toBe(true);
  });

  it("khác length → false (không throw)", async () => {
    const { timingSafeEqualStr } = await import("@/lib/security/staging-guard");
    expect(timingSafeEqualStr("abc", "abcd")).toBe(false);
    expect(timingSafeEqualStr("", "x")).toBe(false);
  });

  it("cùng length nhưng khác byte → false", async () => {
    const { timingSafeEqualStr } = await import("@/lib/security/staging-guard");
    expect(timingSafeEqualStr("abc", "abd")).toBe(false);
    expect(timingSafeEqualStr("Xbc", "abc")).toBe(false);
  });
});

/* -------------------- Integration via proxy.ts (bypass test) -------------------- */

describe("proxy.ts integration — guard chạy TRƯỚC Supabase", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  async function withMockedUpdateSession() {
    const { NextResponse } = await import("next/server");
    const updateSessionMock = vi.fn(async (req: { url: string }) => {
      const res = new NextResponse("downstream-ok", { status: 200 });
      res.headers.set("X-Downstream", "yes");
      void req;
      return res;
    });
    vi.doMock("@/lib/supabase/proxy", () => ({ updateSession: updateSessionMock }));
    return updateSessionMock;
  }

  async function makeReq(url: string, authHeader?: string | null) {
    const { NextRequest } = await import("next/server");
    const headers = new Headers();
    if (authHeader) headers.set("authorization", authHeader);
    return new NextRequest(new URL(url), { headers });
  }

  it("[22] Protection off → updateSession được gọi, response giữ nguyên (không phá Supabase proxy)", async () => {
    const restore = withEnv({ STAGING_PROTECTION_ENABLED: undefined });
    const updateSessionMock = await withMockedUpdateSession();
    const { proxy } = await import("@/proxy");
    const req = await makeReq("https://staging.example/");
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(updateSessionMock).toHaveBeenCalledTimes(1);
    expect(res.headers.get("X-Robots-Tag")).toBe(null);
    restore();
  });

  it("[13] Protection off + production route → không bị noindex ngoài ý muốn", async () => {
    const restore = withEnv({ STAGING_PROTECTION_ENABLED: undefined });
    await withMockedUpdateSession();
    const { proxy } = await import("@/proxy");
    const req = await makeReq("https://levienlanhuong.com/admin");
    const res = await proxy(req);
    expect(res.headers.get("X-Robots-Tag")).toBe(null);
    expect(res.status).toBe(200);
    restore();
  });

  it("[12] Protection on + credential đúng → updateSession được gọi + X-Robots-Tag staging được thêm", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const updateSessionMock = await withMockedUpdateSession();
    const { proxy } = await import("@/proxy");
    const req = await makeReq("https://staging.example/", `Basic ${TEST_CREDENTIAL}`);
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(updateSessionMock).toHaveBeenCalledTimes(1);
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    restore();
  });

  it("[22b] Protection on + credential sai → KHÔNG gọi updateSession (chặn trước Supabase)", async () => {
    const restore = withEnv({
      STAGING_PROTECTION_ENABLED: "true",
      STAGING_BASIC_AUTH_USER: TEST_USER,
      STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
    });
    const updateSessionMock = await withMockedUpdateSession();
    const { proxy } = await import("@/proxy");
    const req = await makeReq("https://staging.example/", "Basic bogus");
    const res = await proxy(req);
    expect(res.status).toBe(401);
    expect(updateSessionMock).not.toHaveBeenCalled();
    expect(res.headers.get("WWW-Authenticate")).toMatch(/^Basic realm/);
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    restore();
  });

  // -------------------- No bypass vectors (14, 15, 16, 17, 18, 19) --------------------

  const bypassVectors: Array<{ label: string; url: string }> = [
    { label: "[14] query string bypass", url: "https://staging.example/?bypass=1" },
    { label: "[15] trailing slash bypass", url: "https://staging.example/admin/" },
    {
      label: "[16] URL-encoded path bypass",
      url: "https://staging.example/%61dmin",
    },
    { label: "[17] route auth được bảo vệ", url: "https://staging.example/login" },
    {
      label: "[17b] route auth callback được bảo vệ",
      url: "https://staging.example/auth/callback?code=XYZ",
    },
    {
      label: "[18] route dashboard (admin) được bảo vệ",
      url: "https://staging.example/admin/lessons",
    },
    {
      label: "[18b] route dashboard động được bảo vệ",
      url: "https://staging.example/teacher/lessons/00000000-0000-4000-8000-000000000101",
    },
    {
      label: "[19] route API được bảo vệ",
      url: "https://staging.example/api/auth/sign-out",
    },
  ];

  for (const { label, url } of bypassVectors) {
    it(`${label} — thiếu Authorization → 401`, async () => {
      const restore = withEnv({
        STAGING_PROTECTION_ENABLED: "true",
        STAGING_BASIC_AUTH_USER: TEST_USER,
        STAGING_BASIC_AUTH_PASSWORD: TEST_PASSWORD,
      });
      const updateSessionMock = await withMockedUpdateSession();
      const { proxy } = await import("@/proxy");
      const req = await makeReq(url);
      const res = await proxy(req);
      expect(res.status).toBe(401);
      expect(updateSessionMock).not.toHaveBeenCalled();
      restore();
    });
  }
});

/* -------------------- Static scans -------------------- */

describe("static — client bundle & source scans", () => {
  it("[23] staging guard source KHÔNG dùng NEXT_PUBLIC_* prefix cho biến staging", () => {
    const src = readFileSync("lib/security/staging-guard.ts", "utf-8");
    expect(src).not.toMatch(/NEXT_PUBLIC_STAGING_/);
    expect(src).not.toMatch(/NEXT_PUBLIC_BASIC_AUTH/);
  });

  it("[23b] staging guard source KHÔNG hard-code username/password mẫu nào có thể là thật", () => {
    const src = readFileSync("lib/security/staging-guard.ts", "utf-8");
    // Chỉ cho phép tên biến; không có string literal nào trông giống credential.
    expect(src).not.toMatch(/= *"admin"/);
    expect(src).not.toMatch(/password *= *"[A-Za-z0-9]+"/);
  });

  it("[23c] proxy.ts gọi evaluateStagingProtection TRƯỚC updateSession (static order check)", () => {
    const src = readFileSync("proxy.ts", "utf-8");
    // Match các invocation thực (có qualifier `= evaluate…` và `await update…`)
    // thay vì match reference trong docstring (`updateSession(request)` ở comment).
    const evalIdx = src.indexOf("= evaluateStagingProtection(");
    const updateIdx = src.indexOf("await updateSession(");
    expect(evalIdx).toBeGreaterThan(0);
    expect(updateIdx).toBeGreaterThan(evalIdx);
  });

  it("[24] Build output (.next/static) KHÔNG chứa giá trị credential test khi env đã export", () => {
    // Chỉ chạy nếu build output tồn tại (CI/local sau khi `pnpm build`).
    // Skip gracefully nếu chưa build — gate build sẽ chạy build riêng.
    const staticDir = ".next/static";
    if (!existsSync(staticDir)) {
      return;
    }
    const needles = [TEST_USER, TEST_PASSWORD, TEST_CREDENTIAL];
    // Thu toàn bộ *.js trong .next/static
    const files: string[] = [];
    (function walk(dir: string) {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        const stat = statSync(full);
        if (stat.isDirectory()) walk(full);
        else if (full.endsWith(".js")) files.push(full);
      }
    })(staticDir);
    for (const file of files) {
      const content = readFileSync(file, "utf-8");
      for (const needle of needles) {
        expect(content.includes(needle), `${file} contains credential-looking string`).toBe(false);
      }
    }
  });

  it("[25] .env.example có 3 biến staging với default an toàn (false/empty)", () => {
    const env = readFileSync(".env.example", "utf-8");
    expect(env).toMatch(/^STAGING_PROTECTION_ENABLED=false$/m);
    expect(env).toMatch(/^STAGING_BASIC_AUTH_USER=$/m);
    expect(env).toMatch(/^STAGING_BASIC_AUTH_PASSWORD=$/m);
  });

  it("[25b] .env.example KHÔNG prefix NEXT_PUBLIC_ cho biến staging", () => {
    const env = readFileSync(".env.example", "utf-8");
    expect(env).not.toMatch(/NEXT_PUBLIC_STAGING_/);
  });
});
