/**
 * Catalog manifest schema + validator tests (Codex S2C3.10 Bước 3).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateManifest, computeStats } from "@/lib/catalog/validator";
import type { CatalogManifest } from "@/lib/catalog/types";

const SAMPLE_PATH = resolve(process.cwd(), "scripts/catalog/manifest.sample.json");

const sampleManifest = (): CatalogManifest =>
  JSON.parse(readFileSync(SAMPLE_PATH, "utf-8")) as CatalogManifest;

const validResource = () => ({
  code: "ck1-unit-01-reading",
  category_code: "ck1",
  title: "CK1 Unit 1 Reading",
  audience: "student" as const,
  variants: [
    {
      code: "vi",
      language: "vi" as const,
      source_url: "https://levienlanhuongk84.github.io/ck1/u01-read-vi.html",
    },
  ],
});

describe("manifest.sample.json — skeleton reference", () => {
  it("parse được JSON, 6 category, 0 resource (vòng này DEFERRED import)", () => {
    const m = sampleManifest();
    expect(m.categories).toHaveLength(6);
    expect(m.resources).toHaveLength(0);
    expect(m.source.url).toBe("https://levienlanhuongk84.github.io/#gv");
    expect(m.source.fetched_at).toBe("DEFERRED");
  });

  it("validator accept sample manifest", () => {
    const r = validateManifest(sampleManifest());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.stats.total_resources).toBe(0);
      expect(r.stats.teacher_only).toBe(0);
      expect(r.stats.total_links).toBe(0);
    }
  });

  it("3 category group chuẩn: lop-hoc / on-thi / giao-vien", () => {
    const m = sampleManifest();
    const groups = new Set(m.categories.map((c) => c.group));
    expect(groups.has("lop-hoc")).toBe(true);
    expect(groups.has("on-thi")).toBe(true);
    expect(groups.has("giao-vien")).toBe(true);
  });
});

describe("validator — accept minimal valid manifest", () => {
  it("1 category + 1 resource + 1 variant → ok, stats đúng", () => {
    const r = validateManifest({
      source: { url: "https://x.test", fetched_at: "2026-10-13" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "CK1", display_order: 1 }],
      resources: [validResource()],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.stats.total_resources).toBe(1);
      expect(r.stats.teacher_only).toBe(0);
      expect(r.stats.total_links).toBe(1);
    }
  });

  it("audience=teacher đếm teacher_only=1", () => {
    const r = validateManifest({
      source: { url: "https://x.test", fetched_at: "2026-10-13" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "CK1", display_order: 1 }],
      resources: [{ ...validResource(), audience: "teacher" }],
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.stats.teacher_only).toBe(1);
  });

  it("audience=both cũng đếm vào teacher_only", () => {
    const r = validateManifest({
      source: { url: "https://x.test", fetched_at: "2026-10-13" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "CK1", display_order: 1 }],
      resources: [{ ...validResource(), audience: "both" }],
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.stats.teacher_only).toBe(1);
  });

  it("tính total_links = sum variants", () => {
    const r = validateManifest({
      source: { url: "https://x.test", fetched_at: "2026-10-13" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "CK1", display_order: 1 }],
      resources: [
        {
          ...validResource(),
          variants: [
            { code: "vi", language: "vi", source_url: "https://a.test/u01-vi.html" },
            { code: "bilingual", language: "bilingual", source_url: "https://a.test/u01-bi.html" },
          ],
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.stats.total_links).toBe(2);
  });
});

describe("validator — reject manifest sai schema", () => {
  it("reject manifest không phải object", () => {
    const r = validateManifest([]);
    expect(r.ok).toBe(false);
  });

  it("reject audience lạ (vd 'public')", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "CK1", display_order: 1 }],
      resources: [{ ...validResource(), audience: "public" as never }],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.path.endsWith("audience"))).toBe(true);
    }
  });

  it("reject category.group lạ (vd 'bonus')", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "c1", group: "bonus" as never, display_name: "C1", display_order: 1 }],
      resources: [],
    });
    expect(r.ok).toBe(false);
  });

  it("reject variant.language lạ", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "CK1", display_order: 1 }],
      resources: [
        {
          ...validResource(),
          variants: [
            { code: "vi", language: "chinese" as never, source_url: "https://a.test/x.html" },
          ],
        },
      ],
    });
    expect(r.ok).toBe(false);
  });

  it("reject variant source_url không HTTPS", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "CK1", display_order: 1 }],
      resources: [
        {
          ...validResource(),
          variants: [{ code: "vi", language: "vi", source_url: "http://evil.test/x.html" }],
        },
      ],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.message.toLowerCase().includes("https"))).toBe(true);
    }
  });

  it("reject variant source_url chứa userinfo", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "CK1", display_order: 1 }],
      resources: [
        {
          ...validResource(),
          variants: [
            { code: "vi", language: "vi", source_url: "https://user:pass@evil.test/x.html" },
          ],
        },
      ],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.message.toLowerCase().includes("userinfo"))).toBe(true);
    }
  });

  it("reject variant source_url < 12 ký tự", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "CK1", display_order: 1 }],
      resources: [
        {
          ...validResource(),
          variants: [{ code: "vi", language: "vi", source_url: "https://a" }],
        },
      ],
    });
    expect(r.ok).toBe(false);
  });

  it("reject resource.category_code không tồn tại trong categories", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "C1", display_order: 1 }],
      resources: [{ ...validResource(), category_code: "unknown" }],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.message.includes("không tồn tại"))).toBe(true);
    }
  });

  it("reject duplicate variant.code trong resource", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "C1", display_order: 1 }],
      resources: [
        {
          ...validResource(),
          variants: [
            { code: "vi", language: "vi", source_url: "https://a.test/x.html" },
            { code: "vi", language: "bilingual", source_url: "https://a.test/y.html" },
          ],
        },
      ],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.message.toLowerCase().includes("trùng"))).toBe(true);
    }
  });

  it("reject duplicate resource.code", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "C1", display_order: 1 }],
      resources: [validResource(), validResource()],
    });
    expect(r.ok).toBe(false);
  });

  it("reject code có ký tự thường (vd dấu cách, chữ hoa)", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "CK1 Reading", group: "lop-hoc", display_name: "C1", display_order: 1 }],
      resources: [],
    });
    expect(r.ok).toBe(false);
  });

  it("reject resource không có variants", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "C1", display_order: 1 }],
      resources: [{ ...validResource(), variants: [] }],
    });
    expect(r.ok).toBe(false);
  });

  it("reject skill ngoài whitelist 7 giá trị", () => {
    const r = validateManifest({
      source: { url: "x", fetched_at: "x" },
      categories: [{ code: "ck1", group: "lop-hoc", display_name: "C1", display_order: 1 }],
      resources: [{ ...validResource(), skill: "pronunciation" as never }],
    });
    expect(r.ok).toBe(false);
  });
});

describe("computeStats — pure function", () => {
  it("manifest rỗng → stats 0/0/0", () => {
    const stats = computeStats({
      source: { url: "x", fetched_at: "x" },
      categories: [],
      resources: [],
    });
    expect(stats).toEqual({ total_resources: 0, teacher_only: 0, total_links: 0 });
  });

  it("3 resource (1 student, 1 teacher, 1 both) với 1,2,3 variants → total 3/2/6", () => {
    const stats = computeStats({
      source: { url: "x", fetched_at: "x" },
      categories: [],
      resources: [
        {
          code: "a",
          category_code: "ck1",
          title: "A",
          audience: "student",
          variants: [{ code: "v", language: "vi", source_url: "https://a.test/a.html" }],
        },
        {
          code: "b",
          category_code: "ck1",
          title: "B",
          audience: "teacher",
          variants: [
            { code: "v", language: "vi", source_url: "https://a.test/b-vi.html" },
            { code: "e", language: "en", source_url: "https://a.test/b-en.html" },
          ],
        },
        {
          code: "c",
          category_code: "ck1",
          title: "C",
          audience: "both",
          variants: [
            { code: "v", language: "vi", source_url: "https://a.test/c-vi.html" },
            { code: "e", language: "en", source_url: "https://a.test/c-en.html" },
            { code: "b", language: "bilingual", source_url: "https://a.test/c-bi.html" },
          ],
        },
      ],
    });
    expect(stats.total_resources).toBe(3);
    expect(stats.teacher_only).toBe(2); // teacher + both
    expect(stats.total_links).toBe(6);
  });
});
