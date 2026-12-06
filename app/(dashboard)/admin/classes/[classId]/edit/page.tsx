import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminNotice, AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { getClassById } from "@/lib/classes/queries";
import { EditClassForm } from "./edit-class-form";

export const metadata: Metadata = {
  title: "Sửa lớp",
  robots: { index: false, follow: false },
};

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

interface PageProps {
  params: Promise<{ classId: string }>;
}

export default async function EditClassPage({ params }: PageProps) {
  const { classId } = await params;
  if (!UUID_RE.test(classId)) notFound();

  const cls = await getClassById(classId);
  if (!cls) notFound();

  return (
    <>
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/admin/classes">Lớp</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/admin/classes/${classId}`}>{cls.name}</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Sửa</span>
          </>
        }
        title="Sửa thông tin lớp"
        description={
          <>
            Đang sửa lớp <span className="font-semibold">{cls.code}</span> — {cls.name}
          </>
        }
      />
      {cls.status !== "active" && (
        <div className="mb-4">
          <AdminNotice icon="alert" inline>
            Lớp đã lưu trữ: vẫn có thể sửa tên/mô tả/ngày, nhưng không thể thêm thành viên. Nếu cần
            khôi phục hoàn toàn, hãy tạo lớp mới.
          </AdminNotice>
        </div>
      )}
      <EditClassForm
        classId={cls.id}
        initialName={cls.name}
        initialDescription={cls.description ?? ""}
        initialStart={cls.start_date ?? ""}
        initialEnd={cls.end_date ?? ""}
      />
    </>
  );
}
