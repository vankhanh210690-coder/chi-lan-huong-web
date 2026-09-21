import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSessionContext } from "@/lib/auth/session-context";
import { homeForRole } from "@/lib/auth/redirect-role";
import { safeRedirectForRole, safeRedirect } from "@/lib/auth/safe-redirect";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Đăng nhập",
  robots: { index: false, follow: false },
};

interface Props {
  searchParams: Promise<{ next?: string }>;
}

export default async function LoginPage({ searchParams }: Props) {
  const { next: nextRaw } = await searchParams;
  const ctx = await getSessionContext();

  if (ctx.status === "active") {
    const target = safeRedirectForRole(nextRaw, ctx.role, homeForRole(ctx.role));
    redirect(target);
  }
  if (ctx.status === "inactive") redirect("/account-inactive");
  if (ctx.status === "missing-profile") redirect("/missing-profile");
  if (ctx.status === "invalid-role") redirect("/invalid-role");

  // Truyền `next` xuống form để giữ khi submit — validate nhẹ ở đây, redirect
  // đúng vai trò sẽ do server action làm sau khi biết role.
  const next = safeRedirect(nextRaw, "");

  return <LoginForm next={next} />;
}
