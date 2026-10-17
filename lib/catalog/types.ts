/**
 * Catalog manifest types (Codex S2C3.10).
 *
 * Mục tiêu: schema cho JSON manifest tạm thời khi chưa import catalog cô
 * Hương vào Supabase. UI dùng để hiển thị preview; migration 009 là
 * đích đến khi Codex approve import.
 *
 * KHÔNG mutation cloud. Chỉ parse local file.
 */

export type ResourceAudience = "student" | "teacher" | "both";
export type ResourceCategoryGroup = "lop-hoc" | "on-thi" | "giao-vien";
export type ResourceVariantLanguage = "vi" | "en" | "bilingual";

/** 7 skill như migration 009 (lessons: 5 + speaking + mixed). */
export const RESOURCE_SKILLS = [
  "writing",
  "vocabulary",
  "grammar",
  "listening",
  "reading",
  "speaking",
  "mixed",
] as const;
export type ResourceSkill = (typeof RESOURCE_SKILLS)[number];

export const RESOURCE_AUDIENCES: readonly ResourceAudience[] = ["student", "teacher", "both"];
export const RESOURCE_CATEGORY_GROUPS: readonly ResourceCategoryGroup[] = [
  "lop-hoc",
  "on-thi",
  "giao-vien",
];
export const RESOURCE_VARIANT_LANGUAGES: readonly ResourceVariantLanguage[] = [
  "vi",
  "en",
  "bilingual",
];

/** Category metadata hiển thị dạng card trong UI. */
export interface CatalogCategory {
  code: string;
  group: ResourceCategoryGroup;
  display_name: string;
  display_order: number;
}

/** Variant URL của 1 resource. */
export interface CatalogVariant {
  code: string;
  language: ResourceVariantLanguage;
  source_url: string;
  display_label?: string;
  display_order?: number;
}

/** Resource header + variants. */
export interface CatalogResource {
  code: string;
  category_code: string;
  title: string;
  description?: string;
  program?: string;
  unit?: string;
  level?: string;
  skill?: ResourceSkill;
  topic?: string;
  audience: ResourceAudience;
  display_order?: number;
  variants: CatalogVariant[];
}

/** Manifest JSON root. */
export interface CatalogManifest {
  source: {
    url: string;
    fetched_at: string;
    note?: string;
  };
  categories: CatalogCategory[];
  resources: CatalogResource[];
}

/** Thống kê tính từ manifest. */
export interface CatalogStats {
  total_resources: number;
  teacher_only: number;
  total_links: number;
}
