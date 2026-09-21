import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { StatusShell } from "@/components/status/status-shell";

export const metadata: Metadata = {
  title: "Không đủ quyền",
  robots: { index: false, follow: false },
};

export default function UnauthorizedPage() {
  return (
    <StatusShell
      eyebrow="Không đủ quyền"
      title="Em chưa thể truy cập khu vực này"
      tone="warning"
      description={
        <p>
          Trang em vừa mở thuộc khu vực dành cho vai trò khác. Nếu em cho rằng đây là nhầm lẫn, vui
          lòng liên hệ giáo viên hoặc quản trị viên.
        </p>
      }
      actions={
        <>
          <Link
            href="/"
            className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[10px] bg-[color:var(--color-brand-navy)] text-white font-medium hover:bg-[color:var(--color-brand-navy-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]"
          >
            Về trang chủ
          </Link>
          <SignOutButton variant="secondary" label="Đăng xuất" />
        </>
      }
    />
  );
}
