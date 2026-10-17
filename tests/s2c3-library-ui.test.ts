// @vitest-environment node
/**
 * Library UI + active-nav tests (Codex S2C3.10 Bước 4 + 6).
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";

import { CategoryCard } from "@/components/library/category-card";
import { CategoryGroup } from "@/components/library/category-group";
import { StatsBar } from "@/components/library/stats-bar";
import { SubcategoryList } from "@/components/library/subcategory-list";
import { isActiveItem, pickActiveHref } from "@/lib/shell/active-nav";
import type { NavItem } from "@/components/shell/nav-config";

function render(el: React.ReactElement): string {
  return renderToString(el);
}

/* ===================== active-nav (fix Codex QA L4) ===================== */

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Tổng quan", short: "Tổng quan", mobile: true },
  { href: "/admin/accounts", label: "Tài khoản", short: "Tài khoản", mobile: true },
  { href: "/admin/classes", label: "Lớp", short: "Lớp", mobile: true },
  { href: "/admin/lessons", label: "Bài giảng", short: "Bài giảng", mobile: true },
];

describe("active-nav — longest-prefix winner (fix Codex Q QA L4)", () => {
  it("pathname = /admin → chỉ 'Tổng quan' active", () => {
    expect(pickActiveHref(ADMIN_NAV, "/admin")).toBe("/admin");
    expect(isActiveItem(ADMIN_NAV, "/admin", "/admin")).toBe(true);
    expect(isActiveItem(ADMIN_NAV, "/admin", "/admin/lessons")).toBe(false);
  });

  it("pathname = /admin/lessons → chỉ 'Bài giảng' active (KHÔNG 'Tổng quan')", () => {
    expect(pickActiveHref(ADMIN_NAV, "/admin/lessons")).toBe("/admin/lessons");
    expect(isActiveItem(ADMIN_NAV, "/admin/lessons", "/admin/lessons")).toBe(true);
    expect(isActiveItem(ADMIN_NAV, "/admin/lessons", "/admin")).toBe(false);
  });

  it("pathname = /admin/lessons/[id] (dynamic sub-route) → 'Bài giảng' active", () => {
    expect(pickActiveHref(ADMIN_NAV, "/admin/lessons/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")).toBe(
      "/admin/lessons",
    );
    expect(
      isActiveItem(ADMIN_NAV, "/admin/lessons/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", "/admin"),
    ).toBe(false);
  });

  it("pathname = /admin/accounts → 'Tài khoản' active, không 'Tổng quan'", () => {
    expect(pickActiveHref(ADMIN_NAV, "/admin/accounts")).toBe("/admin/accounts");
    expect(isActiveItem(ADMIN_NAV, "/admin/accounts", "/admin")).toBe(false);
  });

  it("pathname = /other/path (không match item nào) → không có active", () => {
    expect(pickActiveHref(ADMIN_NAV, "/other/path")).toBe(null);
    expect(isActiveItem(ADMIN_NAV, "/other/path", "/admin")).toBe(false);
  });

  it("pathname = /admin/accounts/edit → 'Tài khoản' active (prefix dài hơn /admin)", () => {
    expect(pickActiveHref(ADMIN_NAV, "/admin/accounts/edit")).toBe("/admin/accounts");
    expect(isActiveItem(ADMIN_NAV, "/admin/accounts/edit", "/admin")).toBe(false);
    expect(isActiveItem(ADMIN_NAV, "/admin/accounts/edit", "/admin/accounts")).toBe(true);
  });
});

/* ===================== CategoryCard a11y ===================== */

describe("CategoryCard — a11y + semantic", () => {
  it("render Link (href), KHÔNG div giả button", () => {
    const html = render(
      createElement(CategoryCard, {
        index: 1,
        title: "CK1",
        count: 9,
        href: "/student/lessons?category=ck1",
      }),
    );
    expect(html).toMatch(/<a[^>]*href="\/student\/lessons\?category=ck1"/);
    expect(html).not.toMatch(/<div[^>]*onClick/);
  });

  it("active=true có aria-current='page'", () => {
    const html = render(
      createElement(CategoryCard, {
        index: 1,
        title: "CK1",
        count: 9,
        href: "/x",
        active: true,
      }),
    );
    expect(html).toMatch(/aria-current="page"/);
  });

  it("active=false KHÔNG có aria-current", () => {
    const html = render(
      createElement(CategoryCard, {
        index: 1,
        title: "CK1",
        count: 9,
        href: "/x",
        active: false,
      }),
    );
    expect(html).not.toMatch(/aria-current="page"/);
  });

  it("có aria-label kết hợp title + count + unit", () => {
    const html = render(
      createElement(CategoryCard, {
        index: 1,
        title: "VSTEP",
        count: 2,
        href: "/x",
      }),
    );
    expect(html).toMatch(/aria-label="VSTEP, 2 học liệu"/);
  });

  it("chevron trang trí có aria-hidden", () => {
    const html = render(
      createElement(CategoryCard, { index: 1, title: "X", count: 0, href: "/x" }),
    );
    // Tìm chevron ›
    expect(html).toMatch(/aria-hidden="true"[^›]*›/);
  });

  it("số thứ tự có aria-hidden (visual only)", () => {
    const html = render(
      createElement(CategoryCard, { index: 7, title: "X", count: 0, href: "/x" }),
    );
    // Index 7 trong một span aria-hidden
    expect(html).toMatch(/aria-hidden="true"[^7]*7[^<]*<\/span>/);
  });
});

/* ===================== CategoryGroup ===================== */

describe("CategoryGroup — section + aria-labelledby", () => {
  it("render <section aria-labelledby> + heading h2 có id khớp", () => {
    const html = render(
      // eslint-disable-next-line react/no-children-prop -- TS yêu cầu children khi dùng createElement với component có required children prop
      createElement(CategoryGroup, {
        label: "Lớp học",
        children: createElement("div", null, "child"),
      }),
    );
    const sectionMatch = html.match(/<section[^>]*aria-labelledby="([^"]+)"/);
    const h2Match = html.match(/<h2[^>]*id="([^"]+)"/);
    expect(sectionMatch).not.toBeNull();
    expect(h2Match).not.toBeNull();
    expect(sectionMatch![1]).toBe(h2Match![1]);
  });

  it("label 'Lớp học' render thành h2", () => {
    const html = render(
      // eslint-disable-next-line react/no-children-prop -- TS yêu cầu children khi dùng createElement với component có required children prop
      createElement(CategoryGroup, {
        label: "Lớp học",
        children: createElement("div", null),
      }),
    );
    expect(html).toMatch(/<h2[^>]*>LỚP HỌC<\/h2>|<h2[^>]*>Lớp học<\/h2>/i);
  });
});

/* ===================== StatsBar ===================== */

describe("StatsBar — tính từ props, KHÔNG hard-code", () => {
  it("render 3 stat với số từ props", () => {
    const html = render(
      createElement(StatsBar, { totalResources: 24, teacherOnly: 11, totalLinks: 41 }),
    );
    expect(html).toContain(">24<");
    expect(html).toContain(">11<");
    expect(html).toContain(">41<");
  });

  it("có aria-label đầy đủ cho screen reader", () => {
    const html = render(
      createElement(StatsBar, { totalResources: 24, teacherOnly: 11, totalLinks: 41 }),
    );
    expect(html).toMatch(/aria-label="Tổng 24 học liệu"/);
    expect(html).toMatch(/aria-label="11 bản dành cho giáo viên"/);
    expect(html).toMatch(/aria-label="Tổng 41 liên kết"/);
  });

  it("sparse state 0/0/0 không crash", () => {
    const html = render(
      createElement(StatsBar, { totalResources: 0, teacherOnly: 0, totalLinks: 0 }),
    );
    expect(html).toContain(">0<");
  });

  it("icon trang trí có aria-hidden", () => {
    const html = render(
      createElement(StatsBar, { totalResources: 1, teacherOnly: 0, totalLinks: 1 }),
    );
    expect(html).toMatch(/aria-hidden="true"/);
  });

  it("có section aria-label 'Thống kê thư viện'", () => {
    const html = render(
      createElement(StatsBar, { totalResources: 1, teacherOnly: 0, totalLinks: 1 }),
    );
    expect(html).toMatch(/<section[^>]*aria-label="Thống kê thư viện"/);
  });
});

/* ===================== SubcategoryList ===================== */

describe("SubcategoryList — ul semantic", () => {
  it("render <ul> với li items", () => {
    const html = render(
      createElement(SubcategoryList, {
        items: [
          { code: "ck1-b1", label: "CK1 · Tiếng Anh B1" },
          { code: "ch-b2", label: "CH · Tiếng Anh B2" },
        ],
      }),
    );
    expect(html).toMatch(/<ul[^>]*>/);
    expect(html).toContain("CK1 · Tiếng Anh B1");
    expect(html).toContain("CH · Tiếng Anh B2");
    // 2 li items
    const lis = html.match(/<li[^>]*>/g) ?? [];
    expect(lis.length).toBe(2);
  });

  it("items rỗng → render null (nothing)", () => {
    const html = render(createElement(SubcategoryList, { items: [] }));
    expect(html).toBe("");
  });
});

/* ===================== No nested button ===================== */

describe("No nested button trong library components", () => {
  it("CategoryCard — tất cả components combined không có <button> trong <a>", () => {
    const html = render(
      createElement(CategoryCard, { index: 1, title: "X", count: 1, href: "/x" }),
    );
    // CategoryCard render <a> không <button>; nếu có nested button phải reject
    const anchorMatch = html.match(/<a[^>]*>[\s\S]*?<\/a>/);
    expect(anchorMatch).not.toBeNull();
    expect(anchorMatch![0]).not.toMatch(/<button/);
  });
});
