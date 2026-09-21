/**
 * Test site-origin helper (Codex S1C vòng 2 + vòng 3).
 */
import { describe, it, expect } from "vitest";
import { getSiteOrigin, buildSiteUrl, SiteOriginConfigError } from "@/lib/auth/site-origin";

describe("getSiteOrigin — URL hợp lệ", () => {
  it("http URL → trả origin (không trailing slash)", () => {
    expect(
      getSiteOrigin({
        NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
        NODE_ENV: "development",
      } as NodeJS.ProcessEnv),
    ).toBe("http://localhost:3000");
  });

  it("https URL với path → chỉ giữ origin", () => {
    expect(
      getSiteOrigin({
        NEXT_PUBLIC_SITE_URL: "https://levienlanhuong.com/some/path/",
        NODE_ENV: "production",
      } as NodeJS.ProcessEnv),
    ).toBe("https://levienlanhuong.com");
  });
});

describe("getSiteOrigin — protocol không hợp lệ", () => {
  it.each(["ftp://x", "javascript:alert(1)", "data:text/html,x", "file:///etc"])(
    "%s → throw SiteOriginConfigError",
    (val) => {
      expect(() =>
        getSiteOrigin({
          NEXT_PUBLIC_SITE_URL: val,
          NODE_ENV: "production",
        } as NodeJS.ProcessEnv),
      ).toThrow(SiteOriginConfigError);
    },
  );

  it("chuỗi rác không phải URL → throw", () => {
    expect(() =>
      getSiteOrigin({
        NEXT_PUBLIC_SITE_URL: "not a url",
        NODE_ENV: "production",
      } as NodeJS.ProcessEnv),
    ).toThrow(SiteOriginConfigError);
  });
});

describe("getSiteOrigin — thiếu biến môi trường", () => {
  it("production + thiếu → throw", () => {
    expect(() => getSiteOrigin({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toThrow(
      SiteOriginConfigError,
    );
  });

  it("development + thiếu → fallback http://localhost:3000", () => {
    expect(getSiteOrigin({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).toBe(
      "http://localhost:3000",
    );
  });

  it("test + thiếu → fallback http://localhost:3000", () => {
    expect(getSiteOrigin({ NODE_ENV: "test" } as NodeJS.ProcessEnv)).toBe("http://localhost:3000");
  });
});

describe("buildSiteUrl — path hợp lệ", () => {
  const env = {
    NEXT_PUBLIC_SITE_URL: "https://levienlanhuong.com",
    NODE_ENV: "production",
  } as NodeJS.ProcessEnv;

  it("/login → URL đầy đủ", () => {
    expect(buildSiteUrl("/login", env).toString()).toBe("https://levienlanhuong.com/login");
  });

  it("/student?tab=1 → giữ nguyên query", () => {
    expect(buildSiteUrl("/student?tab=1", env).toString()).toBe(
      "https://levienlanhuong.com/student?tab=1",
    );
  });

  it("/auth/callback?flow=recovery → giữ nguyên query", () => {
    expect(buildSiteUrl("/auth/callback?flow=recovery", env).toString()).toBe(
      "https://levienlanhuong.com/auth/callback?flow=recovery",
    );
  });

  it("origin của URL kết quả luôn bằng getSiteOrigin(env)", () => {
    const url = buildSiteUrl("/whatever", env);
    expect(url.origin).toBe("https://levienlanhuong.com");
  });
});

describe("buildSiteUrl — chặn input làm đổi origin (Codex vòng 3 mục 3)", () => {
  const env = {
    NEXT_PUBLIC_SITE_URL: "https://levienlanhuong.com",
    NODE_ENV: "production",
  } as NodeJS.ProcessEnv;

  it("path bắt đầu bằng '//' → throw (protocol-relative)", () => {
    expect(() => buildSiteUrl("//evil.example", env)).toThrow(SiteOriginConfigError);
    expect(() => buildSiteUrl("//evil.example/student", env)).toThrow(SiteOriginConfigError);
  });

  it("path chứa backslash → throw", () => {
    expect(() => buildSiteUrl("/\\evil.example", env)).toThrow(SiteOriginConfigError);
    expect(() => buildSiteUrl("/student\\bar", env)).toThrow(SiteOriginConfigError);
  });

  it("URL tuyệt đối bị throw (chỉ chấp nhận path)", () => {
    expect(() => buildSiteUrl("https://evil.example", env)).toThrow(SiteOriginConfigError);
    expect(() => buildSiteUrl("http://evil.example/x", env)).toThrow(SiteOriginConfigError);
  });

  it("path không bắt đầu bằng '/' → throw", () => {
    expect(() => buildSiteUrl("auth/callback", env)).toThrow(SiteOriginConfigError);
    expect(() => buildSiteUrl("student", env)).toThrow(SiteOriginConfigError);
  });

  it("path chứa control char → throw", () => {
    expect(() => buildSiteUrl("/foo\r\nX", env)).toThrow(SiteOriginConfigError);
    expect(() => buildSiteUrl("/foo\0bar", env)).toThrow(SiteOriginConfigError);
  });

  it("path chứa scheme sau '/' → throw", () => {
    expect(() => buildSiteUrl("/javascript:alert(1)", env)).toThrow(SiteOriginConfigError);
    expect(() => buildSiteUrl("/https://evil", env)).toThrow(SiteOriginConfigError);
  });

  it("Path rỗng/không phải chuỗi → throw", () => {
    expect(() => buildSiteUrl("", env)).toThrow(SiteOriginConfigError);
    // @ts-expect-error kiểm runtime với input không phải string
    expect(() => buildSiteUrl(null, env)).toThrow(SiteOriginConfigError);
    // @ts-expect-error kiểm runtime với input không phải string
    expect(() => buildSiteUrl(undefined, env)).toThrow(SiteOriginConfigError);
  });
});
