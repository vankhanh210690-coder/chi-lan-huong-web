import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { getClassById } from "@/lib/classes/queries";

import { BulkProvisionForm } from "./bulk-provision-form";

export const metadata: Metadata = {
  title: "Cấp phát học viên hàng loạt",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ classId: string }>;
}

export default async function BulkProvisionPage({ params }: PageProps) {
  const { classId } = await params;

  const cls = await getClassById(classId);
  if (!cls) notFound();

  return (
    <>
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/admin/classes" className="a-link--on-plum">Lớp</Link>
            <span className="mx-2">/</span>
            <Link href={`/admin/classes/${cls.id}`} className="a-link--on-plum">{cls.name}</Link>
            <span className="mx-2">/</span>
            <span>Cấp phát</span>
          </>
        }
        title={`Cấp phát hàng loạt · ${cls.code}`}
        description="Dán danh sách học viên (họ tên, email, mã HV) → hệ thống tạo tài khoản + thêm vào lớp + trả về mật khẩu ban đầu."
      />

      <div className="a-panel a-panel--pad mb-4">
        <div className="text-[13px]" style={{ color: "var(--a-text-on-cream-muted)" }}>Lớp</div>
        <div className="text-[18px] font-semibold" style={{ color: "var(--a-text-on-cream)" }}>
          {cls.code} — {cls.name}
        </div>
      </div>

      <BulkProvisionForm classId={cls.id} />
    </>
  );
}
