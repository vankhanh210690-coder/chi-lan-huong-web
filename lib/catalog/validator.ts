/**
 * Catalog manifest validator (Codex S2C3.10).
 *
 * Pure validator — no Zod dependency, no I/O. Reject manifest sai format
 * trước khi UI render. Trả `ValidatorResult.ok=true` hoặc list errors.
 *
 * Rules:
 *  - code chỉ `[a-z0-9_-]`, 1-120 ký tự.
 *  - audience ∈ {student, teacher, both}.
 *  - category.group ∈ {lop-hoc, on-thi, giao-vien}.
 *  - variants.language ∈ {vi, en, bilingual}.
 *  - variants.source_url HTTPS (reuse pattern lessons regex).
 *  - variants.source_url không chứa userinfo (@host).
 *  - variants.source_url length 12-2048.
 *  - Mọi resource.category_code phải tồn tại trong categories.code.
 *  - Mọi code (category + resource + variant/resource) UNIQUE trong manifest.
 *  - variant.code UNIQUE trong resource.
 *  - audience ∈ enum.
 */
import {
  type CatalogCategory,
  type CatalogManifest,
  type CatalogResource,
  type CatalogVariant,
  type CatalogStats,
  RESOURCE_AUDIENCES,
  RESOURCE_CATEGORY_GROUPS,
  RESOURCE_SKILLS,
  RESOURCE_VARIANT_LANGUAGES,
} from "./types";

export interface ValidatorError {
  path: string;
  message: string;
}

export type ValidatorResult =
  | { ok: true; manifest: CatalogManifest; stats: CatalogStats }
  | { ok: false; errors: ValidatorError[] };

const CODE_RE = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/**
 * Mirror pattern từ migration 006 lessons.source_url + migration 009
 * learning_resource_variants.source_url. HTTPS strict, no userinfo check
 * tách riêng.
 */
const HTTPS_RE =
  /^https:\/\/[A-Za-z0-9._~%+-]+(:\d{1,5})?(\/[A-Za-z0-9._~%!$&'()*+,;=:@/-]*)?(\?[A-Za-z0-9._~%!$&'()*+,;=:@/?-]*)?(#[A-Za-z0-9._~%!$&'()*+,;=:@/?-]*)?$/;

function containsUserinfo(url: string): boolean {
  // Match pattern lessons_source_url_no_userinfo: position('@' in split_part(url, '/', 3)) != 0
  const parts = url.split("/");
  const host = parts[2] ?? "";
  return host.includes("@");
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function validateCategory(
  cat: unknown,
  path: string,
  errors: ValidatorError[],
): CatalogCategory | null {
  if (!isPlainObject(cat)) {
    errors.push({ path, message: "category phải là object" });
    return null;
  }
  const code = cat.code;
  const group = cat.group;
  const name = cat.display_name;
  const order = cat.display_order;
  let valid = true;
  if (typeof code !== "string" || !CODE_RE.test(code) || code.length > 120) {
    errors.push({ path: `${path}.code`, message: "code không hợp lệ (chỉ [a-z0-9_-], 1-120)" });
    valid = false;
  }
  if (typeof group !== "string" || !RESOURCE_CATEGORY_GROUPS.includes(group as never)) {
    errors.push({
      path: `${path}.group`,
      message: `group phải thuộc {${RESOURCE_CATEGORY_GROUPS.join(", ")}}`,
    });
    valid = false;
  }
  if (typeof name !== "string" || name.trim().length === 0 || name.length > 200) {
    errors.push({
      path: `${path}.display_name`,
      message: "display_name phải là string 1-200 ký tự",
    });
    valid = false;
  }
  if (typeof order !== "number" || !Number.isFinite(order) || order < 0) {
    errors.push({ path: `${path}.display_order`, message: "display_order phải là số ≥ 0" });
    valid = false;
  }
  if (!valid) return null;
  return {
    code: code as string,
    group: group as CatalogCategory["group"],
    display_name: name as string,
    display_order: order as number,
  };
}

function validateVariant(
  v: unknown,
  path: string,
  errors: ValidatorError[],
): CatalogVariant | null {
  if (!isPlainObject(v)) {
    errors.push({ path, message: "variant phải là object" });
    return null;
  }
  const code = v.code;
  const lang = v.language;
  const url = v.source_url;
  const label = v.display_label;
  const order = v.display_order;
  let valid = true;
  if (typeof code !== "string" || !CODE_RE.test(code) || code.length > 60) {
    errors.push({ path: `${path}.code`, message: "variant code chỉ [a-z0-9_-], 1-60" });
    valid = false;
  }
  if (typeof lang !== "string" || !RESOURCE_VARIANT_LANGUAGES.includes(lang as never)) {
    errors.push({
      path: `${path}.language`,
      message: `language phải thuộc {${RESOURCE_VARIANT_LANGUAGES.join(", ")}}`,
    });
    valid = false;
  }
  if (typeof url !== "string" || url.length < 12 || url.length > 2048) {
    errors.push({ path: `${path}.source_url`, message: "source_url phải là string 12-2048 ký tự" });
    valid = false;
  } else if (containsUserinfo(url)) {
    // Check userinfo trước regex — nếu không, URL dạng https://user@host sẽ
    // fail HTTPS regex (vì host charset không chấp nhận @) và báo lỗi
    // "https" sai ngữ cảnh. Userinfo check phải đứng trước để error message
    // chỉ đích danh.
    errors.push({
      path: `${path}.source_url`,
      message: "source_url không được chứa userinfo (@host)",
    });
    valid = false;
  } else if (!HTTPS_RE.test(url)) {
    errors.push({
      path: `${path}.source_url`,
      message: "source_url phải HTTPS hợp lệ (không http, không data:, không javascript:)",
    });
    valid = false;
  }
  if (label !== undefined && (typeof label !== "string" || label.length > 200)) {
    errors.push({
      path: `${path}.display_label`,
      message: "display_label phải là string ≤ 200 nếu có",
    });
    valid = false;
  }
  if (order !== undefined && (typeof order !== "number" || !Number.isFinite(order) || order < 0)) {
    errors.push({ path: `${path}.display_order`, message: "display_order phải ≥ 0" });
    valid = false;
  }
  if (!valid) return null;
  return {
    code: code as string,
    language: lang as CatalogVariant["language"],
    source_url: url as string,
    display_label: label as string | undefined,
    display_order: order as number | undefined,
  };
}

function validateResource(
  r: unknown,
  path: string,
  errors: ValidatorError[],
  knownCategoryCodes: Set<string>,
): CatalogResource | null {
  if (!isPlainObject(r)) {
    errors.push({ path, message: "resource phải là object" });
    return null;
  }
  const code = r.code;
  const catCode = r.category_code;
  const title = r.title;
  const audience = r.audience;
  const variants = r.variants;
  let valid = true;
  if (typeof code !== "string" || !CODE_RE.test(code) || code.length > 120) {
    errors.push({ path: `${path}.code`, message: "code chỉ [a-z0-9_-], 1-120" });
    valid = false;
  }
  if (typeof catCode !== "string" || !knownCategoryCodes.has(catCode)) {
    errors.push({
      path: `${path}.category_code`,
      message: `category_code "${catCode}" không tồn tại trong categories`,
    });
    valid = false;
  }
  if (typeof title !== "string" || title.trim().length === 0 || title.length > 200) {
    errors.push({ path: `${path}.title`, message: "title 1-200 ký tự" });
    valid = false;
  }
  if (typeof audience !== "string" || !RESOURCE_AUDIENCES.includes(audience as never)) {
    errors.push({
      path: `${path}.audience`,
      message: `audience phải thuộc {${RESOURCE_AUDIENCES.join(", ")}}`,
    });
    valid = false;
  }
  if (r.skill !== undefined && r.skill !== null) {
    if (typeof r.skill !== "string" || !RESOURCE_SKILLS.includes(r.skill as never)) {
      errors.push({
        path: `${path}.skill`,
        message: `skill phải thuộc {${RESOURCE_SKILLS.join(", ")}}`,
      });
      valid = false;
    }
  }
  if (!Array.isArray(variants) || variants.length === 0) {
    errors.push({ path: `${path}.variants`, message: "resource phải có ít nhất 1 variant" });
    valid = false;
  }
  if (!valid) return null;

  // Validate variants + unique variant.code trong resource
  const parsedVariants: CatalogVariant[] = [];
  const seenVariantCodes = new Set<string>();
  for (let i = 0; i < (variants as unknown[]).length; i++) {
    const vp = `${path}.variants[${i}]`;
    const v = validateVariant((variants as unknown[])[i], vp, errors);
    if (!v) continue;
    if (seenVariantCodes.has(v.code)) {
      errors.push({ path: `${vp}.code`, message: `variant code "${v.code}" trùng trong resource` });
      continue;
    }
    seenVariantCodes.add(v.code);
    parsedVariants.push(v);
  }

  if (parsedVariants.length === 0) return null;

  return {
    code: code as string,
    category_code: catCode as string,
    title: title as string,
    description: typeof r.description === "string" ? r.description : undefined,
    program: typeof r.program === "string" ? r.program : undefined,
    unit: typeof r.unit === "string" ? r.unit : undefined,
    level: typeof r.level === "string" ? r.level : undefined,
    skill: r.skill as CatalogResource["skill"],
    topic: typeof r.topic === "string" ? r.topic : undefined,
    audience: audience as CatalogResource["audience"],
    display_order: typeof r.display_order === "number" ? r.display_order : undefined,
    variants: parsedVariants,
  };
}

export function computeStats(manifest: CatalogManifest): CatalogStats {
  const total_resources = manifest.resources.length;
  const teacher_only = manifest.resources.filter(
    (r) => r.audience === "teacher" || r.audience === "both",
  ).length;
  const total_links = manifest.resources.reduce((acc, r) => acc + r.variants.length, 0);
  return { total_resources, teacher_only, total_links };
}

export function validateManifest(input: unknown): ValidatorResult {
  const errors: ValidatorError[] = [];

  if (!isPlainObject(input)) {
    return { ok: false, errors: [{ path: "$", message: "manifest phải là object" }] };
  }

  // source
  const source = input.source;
  if (!isPlainObject(source)) {
    errors.push({ path: "source", message: "source phải là object" });
  } else {
    if (typeof source.url !== "string") {
      errors.push({ path: "source.url", message: "source.url phải là string" });
    }
    if (typeof source.fetched_at !== "string") {
      errors.push({
        path: "source.fetched_at",
        message: "source.fetched_at phải là string (ISO date hoặc 'DEFERRED')",
      });
    }
  }

  // categories
  const rawCategories = input.categories;
  if (!Array.isArray(rawCategories)) {
    errors.push({ path: "categories", message: "categories phải là array" });
    return { ok: false, errors };
  }

  const categories: CatalogCategory[] = [];
  const seenCategoryCodes = new Set<string>();
  for (let i = 0; i < rawCategories.length; i++) {
    const c = validateCategory(rawCategories[i], `categories[${i}]`, errors);
    if (!c) continue;
    if (seenCategoryCodes.has(c.code)) {
      errors.push({ path: `categories[${i}].code`, message: `category code "${c.code}" trùng` });
      continue;
    }
    seenCategoryCodes.add(c.code);
    categories.push(c);
  }

  // resources
  const rawResources = input.resources;
  if (!Array.isArray(rawResources)) {
    errors.push({ path: "resources", message: "resources phải là array" });
    return { ok: false, errors };
  }

  const resources: CatalogResource[] = [];
  const seenResourceCodes = new Set<string>();
  for (let i = 0; i < rawResources.length; i++) {
    const r = validateResource(rawResources[i], `resources[${i}]`, errors, seenCategoryCodes);
    if (!r) continue;
    if (seenResourceCodes.has(r.code)) {
      errors.push({ path: `resources[${i}].code`, message: `resource code "${r.code}" trùng` });
      continue;
    }
    seenResourceCodes.add(r.code);
    resources.push(r);
  }

  if (errors.length > 0) return { ok: false, errors };

  const manifest: CatalogManifest = {
    source: {
      url: (source as Record<string, unknown>).url as string,
      fetched_at: (source as Record<string, unknown>).fetched_at as string,
      note:
        typeof (source as Record<string, unknown>).note === "string"
          ? ((source as Record<string, unknown>).note as string)
          : undefined,
    },
    categories,
    resources,
  };
  return { ok: true, manifest, stats: computeStats(manifest) };
}
