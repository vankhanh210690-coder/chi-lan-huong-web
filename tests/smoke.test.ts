import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readJson = (relative: string): Record<string, unknown> => {
  const raw = readFileSync(resolve(process.cwd(), relative), "utf8");
  return JSON.parse(raw) as Record<string, unknown>;
};

describe("cấu hình dự án S0", () => {
  it("package.json khai báo Node.js 24 và pin pnpm@12", () => {
    const pkg = readJson("package.json") as {
      engines?: { node?: string };
      packageManager?: string;
      name?: string;
    };
    expect(pkg.name).toBe("levienlanhuong-web");
    expect(pkg.engines?.node).toBeDefined();
    expect(pkg.engines?.node ?? "").toMatch(/24/);
    expect(pkg.packageManager ?? "").toMatch(/^pnpm@12\./);
  });

  it("tsconfig bật strict mode", () => {
    const ts = readJson("tsconfig.json") as {
      compilerOptions?: { strict?: boolean };
    };
    expect(ts.compilerOptions?.strict).toBe(true);
  });

  it(".env.example không chứa giá trị secret thật", () => {
    const env = readFileSync(resolve(process.cwd(), ".env.example"), "utf8");
    // Placeholder an toàn cho flag/boolean (không phải secret): "false" / "true" / "0" / "1".
    // Mọi biến khác bắt buộc để rỗng.
    const SAFE_FLAG_VALUES = new Set(["", "false", "true", "0", "1"]);
    for (const line of env.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const [name, value] = trimmed.split("=", 2);
      expect(name).toBeTruthy();
      const v = value ?? "";
      expect(
        SAFE_FLAG_VALUES.has(v),
        `biến ${name} có giá trị "${v}" — nếu không phải boolean flag mẫu thì phải để rỗng trong .env.example`,
      ).toBe(true);
    }
  });

  it(".env.example khai báo đúng tập biến cần cấu hình (S0 + S2C3.6 staging guard)", () => {
    const env = readFileSync(resolve(process.cwd(), ".env.example"), "utf8");
    const names = env
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => line.split("=", 1)[0]);
    expect(names.sort()).toEqual(
      [
        // S0 — Supabase runtime (public + server-only)
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        "SUPABASE_SERVICE_ROLE_KEY",
        // S1C — site origin cho auth callback
        "NEXT_PUBLIC_SITE_URL",
        // S2C3.6 — private staging guard (server-only)
        "STAGING_PROTECTION_ENABLED",
        "STAGING_BASIC_AUTH_USER",
        "STAGING_BASIC_AUTH_PASSWORD",
      ].sort(),
    );
  });

  it(".nvmrc pin đúng phiên bản Node 24 LTS", () => {
    const nvmrc = readFileSync(resolve(process.cwd(), ".nvmrc"), "utf8").trim();
    expect(nvmrc).toMatch(/^24\.\d+\.\d+$/);
  });
});
