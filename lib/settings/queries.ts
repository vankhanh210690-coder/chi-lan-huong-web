/**
 * Đọc/ghi system_settings. Dùng session client (RLS giới hạn admin).
 */
import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SETTINGS_SCHEMA, type SettingKey, type SettingSchema } from "./types";

export class SettingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SettingsError";
  }
}

export interface LoadedSetting {
  schema: SettingSchema;
  value: unknown;
  updatedAt: string | null;
  updatedByName: string | null;
}

export async function loadAllSettings(): Promise<LoadedSetting[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("system_settings")
    .select("key, value, updated_at, updated_by");
  if (error) throw new SettingsError(error.message);

  const rowByKey = new Map<
    string,
    { value: unknown; updated_at: string; updated_by: string | null }
  >();
  for (const r of data ?? []) {
    rowByKey.set(r.key as string, {
      value: r.value,
      updated_at: r.updated_at as string,
      updated_by: (r.updated_by as string | null) ?? null,
    });
  }

  const updaterIds = Array.from(
    new Set(
      Array.from(rowByKey.values())
        .map((v) => v.updated_by)
        .filter((id): id is string => id !== null),
    ),
  );
  const nameById = new Map<string, string>();
  if (updaterIds.length > 0) {
    const { data: profs, error: profErr } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", updaterIds);
    if (profErr) throw new SettingsError(profErr.message);
    for (const p of profs ?? []) {
      nameById.set(p.id as string, (p.full_name as string) || "(Chưa đặt tên)");
    }
  }

  return SETTINGS_SCHEMA.map((schema) => {
    const row = rowByKey.get(schema.key);
    return {
      schema,
      value: row ? unwrapValue(row.value) : schema.default,
      updatedAt: row ? row.updated_at : null,
      updatedByName: row?.updated_by ? (nameById.get(row.updated_by) ?? null) : null,
    };
  });
}

/**
 * Giá trị được lưu dạng `{ "v": <scalar|array|object> }` để mọi scalar đều
 * hợp lệ JSONB. Khi đọc, unwrap ra scalar.
 */
function unwrapValue(raw: unknown): unknown {
  if (raw && typeof raw === "object" && "v" in (raw as Record<string, unknown>)) {
    return (raw as Record<string, unknown>).v;
  }
  return raw;
}

export function wrapValue(value: unknown): Record<string, unknown> {
  return { v: value };
}

export function getSchema(key: string): SettingSchema | null {
  return SETTINGS_SCHEMA.find((s) => s.key === key) ?? null;
}

export type Writable = SettingKey;
