/**
 * Runtime unit test cho lib/env.ts — khớp behavior expected.
 */

import { describe, expect, it, beforeEach, afterEach } from "vitest";

import { getSupabaseAnonKey, getSupabaseServiceRoleKey, getSupabaseUrl } from "@/lib/env";

const ORIGINAL = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  service: process.env.SUPABASE_SERVICE_ROLE_KEY,
};

describe("lib/env", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    if (ORIGINAL.url) process.env.NEXT_PUBLIC_SUPABASE_URL = ORIGINAL.url;
    if (ORIGINAL.anon) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ORIGINAL.anon;
    if (ORIGINAL.service) process.env.SUPABASE_SERVICE_ROLE_KEY = ORIGINAL.service;
  });

  it("throw khi thiếu NEXT_PUBLIC_SUPABASE_URL, KHÔNG in giá trị", () => {
    let msg = "";
    try {
      getSupabaseUrl();
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(msg).not.toMatch(/https?:\/\//);
  });

  it("trả về giá trị khi biến set", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
    expect(getSupabaseUrl()).toBe("https://test.supabase.co");
  });

  it("service-role throw khi thiếu, không in giá trị", () => {
    let msg = "";
    try {
      getSupabaseServiceRoleKey();
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(msg).not.toContain("eyJ");
  });

  it("service-role đọc được khi có env (Node runtime, không có window)", () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-value";
    expect(getSupabaseServiceRoleKey()).toBe("test-service-role-value");
  });

  it("anon-key trả về giá trị", () => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon";
    expect(getSupabaseAnonKey()).toBe("test-anon");
  });
});
