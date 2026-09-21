import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/require-session";
import { AppShell } from "@/components/shell/app-shell";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const ctx = await requireRole(["admin"], "/admin");
  return (
    <AppShell
      role={ctx.role}
      displayName={ctx.fullName}
      email={ctx.user.email ?? undefined}
      brand="Lê Viên Lan Hương"
    >
      {children}
    </AppShell>
  );
}
