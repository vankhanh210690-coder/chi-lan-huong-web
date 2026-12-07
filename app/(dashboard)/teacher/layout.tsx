import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/require-session";
import { AppShell } from "@/components/shell/app-shell";

// Skin V3 dùng chung với admin (sidebar lụa tím, panel kem, nút mật ong).
import "../admin/admin.css";

export default async function TeacherLayout({ children }: { children: ReactNode }) {
  const ctx = await requireRole(["teacher"], "/teacher");
  return (
    <AppShell
      role="teacher"
      actualRole={ctx.role}
      displayName={ctx.fullName}
      email={ctx.user.email ?? undefined}
      brand="Lê Viên Lan Hương"
    >
      {children}
    </AppShell>
  );
}
