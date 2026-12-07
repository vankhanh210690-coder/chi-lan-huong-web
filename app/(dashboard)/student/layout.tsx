import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/require-session";
import { AppShell } from "@/components/shell/app-shell";

// Skin V3 dùng chung với admin (sidebar lụa tím, panel kem, nút mật ong).
import "../admin/admin.css";

export default async function StudentLayout({ children }: { children: ReactNode }) {
  const ctx = await requireRole(["student"], "/student");
  // `role="student"` cố định cho space này → nav + title hiển thị student.
  // `actualRole` là role thực của user (admin khi preview, student khi login
  // đúng). AppShell dùng để hiện banner "Chế độ xem" khi actualRole ≠ role.
  return (
    <AppShell
      role="student"
      actualRole={ctx.role}
      displayName={ctx.fullName}
      email={ctx.user.email ?? undefined}
      brand="Lê Viên Lan Hương"
    >
      {children}
    </AppShell>
  );
}
