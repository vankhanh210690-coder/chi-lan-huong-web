"use server";

/**
 * Server actions cho /admin/settings.
 *  - Chỉ admin được ghi (RLS + guard bổ sung).
 *  - Validate theo SETTINGS_SCHEMA: kiểu + độ dài + min/max.
 *  - UPSERT theo `key` + revalidate trang.
 *  - Ghi audit_logs bằng admin client (cùng pattern /admin/accounts).
 */

import { revalidatePath } from "next/cache";

import { getSessionContext } from "@/lib/auth/session-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { wrapValue, getSchema } from "@/lib/settings/queries";

import type { SettingsState } from "./types";

function readString(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

export async function updateSettingAction(
  _prev: SettingsState,
  fd: FormData,
): Promise<SettingsState> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active" || ctx.role !== "admin") {
    return { kind: "error", message: "Chỉ quản trị viên active mới cập nhật được cài đặt." };
  }

  const key = readString(fd, "key").trim();
  const schema = getSchema(key);
  if (!schema) {
    return { kind: "error", message: "Khoá cấu hình không hợp lệ." };
  }

  const rawValue = readString(fd, "value");
  let value: unknown;

  switch (schema.kind) {
    case "text": {
      const trimmed = rawValue.trim();
      if (schema.maxLength && trimmed.length > schema.maxLength) {
        return {
          kind: "error",
          key,
          message: `Giá trị tối đa ${schema.maxLength} ký tự.`,
        };
      }
      value = trimmed;
      break;
    }
    case "textarea": {
      const trimmed = rawValue.replace(/\r\n/g, "\n").trim();
      if (schema.maxLength && trimmed.length > schema.maxLength) {
        return {
          kind: "error",
          key,
          message: `Giá trị tối đa ${schema.maxLength} ký tự.`,
        };
      }
      value = trimmed;
      break;
    }
    case "boolean": {
      value = rawValue === "true";
      break;
    }
    case "integer": {
      const n = Number.parseInt(rawValue, 10);
      if (!Number.isFinite(n)) {
        return { kind: "error", key, message: "Giá trị phải là số nguyên." };
      }
      if (schema.min !== undefined && n < schema.min) {
        return { kind: "error", key, message: `Giá trị tối thiểu ${schema.min}.` };
      }
      if (schema.max !== undefined && n > schema.max) {
        return { kind: "error", key, message: `Giá trị tối đa ${schema.max}.` };
      }
      value = n;
      break;
    }
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("system_settings")
    .upsert(
      {
        key,
        value: wrapValue(value),
        updated_by: ctx.user.id,
      },
      { onConflict: "key" },
    );

  if (error) {
    return { kind: "error", key, message: `Không lưu được: ${error.message}` };
  }

  // Audit bằng admin client (log_audit RPC không cấp cho authenticated).
  const admin = createSupabaseAdminClient();
  await admin.from("audit_logs").insert({
    actor_id: ctx.user.id,
    action: "admin_update_setting",
    target_type: "system_setting",
    target_id: null,
    meta: { key },
  });

  revalidatePath("/admin/settings");

  return { kind: "success", savedKey: key, message: "Đã lưu cài đặt." };
}
