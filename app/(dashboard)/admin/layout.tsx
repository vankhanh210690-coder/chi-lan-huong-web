import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/require-session";
import { AdminShellV2 } from "@/components/shell/admin-shell-v2";

import "./admin.css";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const ctx = await requireRole(["admin"], "/admin");
  // Admin space — chỉ admin vào được. UI theo mockup V2 (04/12/2026).
  return (
    <AdminShellV2 displayName={ctx.fullName} email={ctx.user.email ?? undefined}>
      {children}
    </AdminShellV2>
  );
}
