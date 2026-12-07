"use client";

/**
 * Khung giao diện V3 — dùng chung cho admin · giáo viên · học viên
 * (cô Hương 06/12/2026: "đồng bộ giao diện admin và người dùng").
 * Skin theo 10 ảnh "Thiết kế đề xuất" (desktop 1440 + mobile 390).
 *
 *  - Sidebar lụa tím cố định bên trái desktop (`Sidebar`): logo JH + quầng
 *    sáng, danh mục chia nhóm dạng thẻ kính, thẻ người dùng ở đáy.
 *  - Mobile: top bar (menu · logo · avatar) + drawer (`ShellMobileNav`).
 *  - Mỗi trang dùng `AdminPageHeader` (breadcrumb + h1 + notice). Gốc
 *    breadcrumb lấy theo không gian ("Quản trị" / "Giáo viên" / "Học viên").
 *  - Styles scope qua `.admin-v2` (xem `app/(dashboard)/admin/admin.css`).
 *
 * `AdminShellV2` = khung cho /admin. `AppShell` (student/teacher) dựng trên
 * `ShellFrame` và thêm banner xem thử + thanh điều hướng đáy mobile.
 */

import type { ReactNode } from "react";
import Link from "next/link";

import type { Role } from "@/lib/auth/roles";
import { UiSkinProvider } from "@/components/ui/ui-skin";

import { navForRole } from "./nav-config";
import { ShellMobileNav } from "./admin-mobile-nav";
import { AdminIcon } from "./admin-icons";
import { ShellConfigProvider, useShellConfig } from "./shell-config";
import { Sidebar } from "./sidebar";

interface ShellFrameProps {
  /** Không gian đang mở — quyết định danh mục, nhãn, trang chủ. */
  role: Role;
  displayName: string;
  email?: string;
  /** Dòng phụ trong thẻ người dùng (vd. admin đang xem thử không gian học viên). */
  userRoleLabel?: string;
  /** id của <main> — đích của link "Bỏ qua điều hướng". */
  mainId: string;
  /** Link "Bỏ qua điều hướng" (do layout gọi truyền vào). */
  skipLink: ReactNode;
  /** Dải thông báo phía trên nội dung (vd. banner xem thử). */
  banner?: ReactNode;
  /** Phần tử cố định thêm (vd. thanh điều hướng đáy mobile). */
  extra?: ReactNode;
  children: ReactNode;
}

export function ShellFrame({
  role,
  displayName,
  email,
  userRoleLabel,
  mainId,
  skipLink,
  banner,
  extra,
  children,
}: ShellFrameProps) {
  const items = navForRole(role);

  return (
    <UiSkinProvider skin="admin">
      <ShellConfigProvider role={role}>
        <div className="admin-v2" data-space={role}>
          {skipLink}

          <ShellMobileNav items={items} displayName={displayName} email={email} />

          <div className="admin-v2__layout">
            <Sidebar
              items={items}
              displayName={displayName}
              email={email}
              userRoleLabel={userRoleLabel}
            />

            <div className="flex min-w-0 flex-col">
              {banner}
              <main
                id={mainId}
                className={
                  extra ? "admin-v2__main admin-v2__main--bnav min-w-0" : "admin-v2__main min-w-0"
                }
              >
                {children}
              </main>
            </div>
          </div>

          {extra}
        </div>
      </ShellConfigProvider>
    </UiSkinProvider>
  );
}

interface AdminShellV2Props {
  displayName: string;
  email?: string;
  children: ReactNode;
}

export function AdminShellV2({ displayName, email, children }: AdminShellV2Props) {
  return (
    <ShellFrame
      role="admin"
      displayName={displayName}
      email={email}
      mainId="admin-main"
      skipLink={
        <a
          href="#admin-main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
        >
          Bỏ qua điều hướng
        </a>
      }
    >
      {children}
    </ShellFrame>
  );
}

/**
 * Breadcrumb + heading dùng ở mỗi trang (admin · giáo viên · học viên). Đặt ở top của main content.
 *
 *  - `breadcrumb`: phần sau gốc "Quản trị /" ("Giáo viên /", "Học viên /"),
 *    chuỗi hoặc node. Chuỗi được đánh dấu `aria-current="page"`.
 *  - `notice`: dải vàng dưới tiêu đề (vd. "Thiết kế đề xuất — chức năng
 *    chưa triển khai"). Chỉ dùng cho trang chưa có chức năng thật.
 *  - `actions`: nút bên phải tiêu đề (desktop) / xếp dưới (mobile).
 */
export function AdminPageHeader({
  breadcrumb,
  title,
  description,
  actions,
  notice,
  showSite = false,
}: {
  breadcrumb?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  notice?: ReactNode;
  showSite?: boolean;
}) {
  const config = useShellConfig();
  return (
    <header className="admin-v2__page-head">
      <div className="admin-v2__topbar">
        <nav className="admin-v2__breadcrumb" aria-label="Vị trí">
          <Link href={config.homeHref}>{config.rootLabel}</Link>
          <span aria-hidden="true">/</span>
          {breadcrumb ? (
            typeof breadcrumb === "string" ? (
              <span aria-current="page">{breadcrumb}</span>
            ) : (
              breadcrumb
            )
          ) : (
            <span aria-current="page">{title}</span>
          )}
        </nav>
        {showSite && <span className="admin-v2__site hidden lg:inline">levienlanhuong.com</span>}
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="admin-v2__h1">{title}</h1>
          {description && <p className="admin-v2__subtitle">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-3 lg:pb-1">{actions}</div>}
      </div>
      {notice && <div className="mt-5">{notice}</div>}
    </header>
  );
}

/**
 * Dải vàng thông báo. `inline` = co theo nội dung (mockup Tài khoản / Lượt AI).
 */
export function AdminNotice({
  children,
  icon = "alert",
  inline = false,
}: {
  children: ReactNode;
  icon?: "alert" | "info";
  inline?: boolean;
}) {
  return (
    <div className={inline ? "a-notice a-notice--inline" : "a-notice"} role="note">
      <AdminIcon name={icon} size={22} />
      <span>{children}</span>
    </div>
  );
}

/** Notice chuẩn cho trang chưa triển khai chức năng. */
export function AdminDraftNotice({ inline = true }: { inline?: boolean }) {
  return (
    <AdminNotice icon="info" inline={inline}>
      <em className="not-italic lg:italic">Thiết kế đề xuất — chức năng chưa triển khai</em>
    </AdminNotice>
  );
}
