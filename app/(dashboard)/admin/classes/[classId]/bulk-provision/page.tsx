import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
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
      <PageHeader
        title={`Cấp phát hàng loạt · ${cls.code}`}
        description="Dán danh sách học viên (họ tên, email, mã HV) → hệ thống tạo tài khoản + thêm vào lớp + trả về mật khẩu ban đầu."
      />

      <Card className="mb-4 flex flex-col gap-1">
        <div className="text-[14px] text-[color:var(--color-text-muted)]">Lớp</div>
        <div className="text-[18px] font-semibold text-[color:var(--color-text-primary)]">
          {cls.code} — {cls.name}
        </div>
        <Link
          href={`/admin/classes/${cls.id}`}
          className="text-[13px] text-[color:var(--color-brand-navy)] hover:underline"
        >
          Về trang chi tiết lớp
        </Link>
      </Card>

      <BulkProvisionForm classId={cls.id} />
    </>
  );
}
