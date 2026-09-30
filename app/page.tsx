import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Card } from "@/components/ui/card";
import { getSessionContext } from "@/lib/auth/session-context";
import { homeForRole } from "@/lib/auth/redirect-role";

export default async function LandingPage() {
  const ctx = await getSessionContext();
  if (ctx.status === "active") {
    redirect(homeForRole(ctx.role));
  }

  return (
    <div className="min-h-screen flex flex-col bg-[color:var(--color-canvas)]">
      <main className="flex-1 flex items-center justify-center px-4 py-10 md:py-16">
        <Card padded className="w-full max-w-lg flex flex-col gap-5 text-center">
          <div className="flex justify-center">
            <BrandLogo size="lg" priority />
          </div>
          <p className="text-[15px] text-[color:var(--color-text-primary)]">
            Nền tảng luyện Writing nội bộ. Tài khoản do giáo viên hoặc quản trị viên cấp; hệ thống
            không cho phép đăng ký tự do.
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex items-center justify-center min-h-[48px] px-6 rounded-[10px] bg-[color:var(--color-primary)] text-white font-medium hover:bg-[color:var(--color-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]"
            >
              Đăng nhập để tiếp tục
            </Link>
          </div>
        </Card>
      </main>
      <footer className="px-6 py-4 text-center text-[12px] text-[color:var(--color-text-muted)]">
        Hệ thống nội bộ. Không dành cho đăng ký công cộng.
      </footer>
    </div>
  );
}
