#!/usr/bin/env node
/**
 * Seed 5 tài khoản demo cho dev/staging — admin · 2 giáo viên · 2 học viên.
 * Tất cả password = `Demo-2026`. Chỉ dùng cho môi trường NOT production.
 *
 * Yêu cầu env:
 *   NEXT_PUBLIC_SUPABASE_URL  — URL Supabase project
 *   SUPABASE_SERVICE_ROLE_KEY — service role key (bí mật, server-only)
 *
 * Chạy:
 *   node supabase/seed/seed-demo-accounts.mjs
 *
 * Idempotent: nếu email đã tồn tại thì bỏ qua, không tạo trùng.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/* ------------------------------- Load .env.local */

function loadEnvLocal() {
  const envPath = resolve(process.cwd(), ".env.local");
  try {
    const content = readFileSync(envPath, "utf8");
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
      if (!process.env[key]) process.env[key] = value;
    }
  } catch {
    // File không tồn tại — bỏ qua, có thể env đã set qua shell.
  }
}

loadEnvLocal();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("LỖI: thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY.");
  console.error("Kiểm tra .env.local hoặc shell env.");
  process.exit(1);
}

if (SUPABASE_URL.includes("supabase.co") && process.env.NODE_ENV === "production") {
  console.error("LỖI: KHÔNG chạy seed vào production (NODE_ENV=production).");
  process.exit(1);
}

/* ------------------------------- Danh sách seed */

const DEMO_PASSWORD = "Demo-2026";

const ACCOUNTS = [
  {
    email: "admin.demo@levienlanhuong.com",
    full_name: "Quản trị viên demo",
    role: "admin",
  },
  {
    email: "teacher-a.demo@levienlanhuong.com",
    full_name: "Giáo viên demo A",
    role: "teacher",
  },
  {
    email: "teacher-b.demo@levienlanhuong.com",
    full_name: "Giáo viên demo B",
    role: "teacher",
  },
  {
    email: "student-a.demo@levienlanhuong.com",
    full_name: "Học viên demo A",
    role: "student",
  },
  {
    email: "student-b.demo@levienlanhuong.com",
    full_name: "Học viên demo B",
    role: "student",
  },
];

/* ------------------------------- Seed */

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function ensureAccount({ email, full_name, role }) {
  // Check đã tồn tại chưa.
  const { data: listRes, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listErr) throw new Error(`listUsers lỗi: ${listErr.message}`);

  const existing = listRes.users.find((u) => u.email === email);
  let userId;

  if (existing) {
    userId = existing.id;
    console.log(`  [skip] ${email} đã tồn tại (id=${userId.slice(0, 8)}…)`);
  } else {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name, must_change_password: false },
    });
    if (createErr || !created?.user) {
      throw new Error(`createUser ${email} lỗi: ${createErr?.message}`);
    }
    userId = created.user.id;
    console.log(`  [tạo]  ${email} (id=${userId.slice(0, 8)}…)`);
  }

  // Update profile: full_name + role.
  // Trigger tg_handle_new_auth_user tự tạo profile role='student'; nếu khác → UPDATE.
  const { error: profErr } = await admin
    .from("profiles")
    .update({ full_name, role, is_active: true, must_change_password: false })
    .eq("id", userId);
  if (profErr) {
    throw new Error(`profile ${email} lỗi: ${profErr.message}`);
  }
}

async function main() {
  console.log(`Seed 5 tài khoản demo vào ${SUPABASE_URL}`);
  console.log(`Mật khẩu tất cả: ${DEMO_PASSWORD}`);
  console.log("");

  for (const account of ACCOUNTS) {
    try {
      await ensureAccount(account);
    } catch (err) {
      console.error(`LỖI với ${account.email}:`, err.message);
      process.exit(1);
    }
  }

  console.log("");
  console.log("✓ Seed xong. Đăng nhập được với:");
  for (const a of ACCOUNTS) {
    console.log(`  ${a.role.padEnd(8)} | ${a.email}`);
  }
  console.log(`  mật khẩu: ${DEMO_PASSWORD}`);
}

main().catch((err) => {
  console.error("LỖI:", err);
  process.exit(1);
});
