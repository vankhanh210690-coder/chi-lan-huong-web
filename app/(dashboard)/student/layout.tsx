import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/require-session";
import { AppShell } from "@/components/shell/app-shell";

export default async function StudentLayout({ children }: { children: ReactNode }) {
  const ctx = await requireRole(["student"], "/student");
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
