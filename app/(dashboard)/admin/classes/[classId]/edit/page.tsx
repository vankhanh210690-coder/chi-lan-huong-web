import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { Alert } from "@/components/ui/alert";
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
            <Link href="/admin/classes" className="a-link--on-plum">Lớp</Link>
            <span className="mx-2">/</span>
            <Link href={`/admin/classes/${classId}`} className="a-link--on-plum">{cls.name}</Link>
            <span className="mx-2">/</span>
            <span>Sửa</span>
          </>
        }
        title="Sửa thông tin lớp"
        description={
          <>
            Đang sửa lớp <span className="font-mono">{cls.code}</span> — {cls.name}
          </>
        }
      />
      {cls.status !== "active" && (
        <Alert tone="warning" title="Lớp đã lưu trữ" className="mb-4">
          Bạn vẫn có thể sửa tên/mô tả/ngày, nhưng không thể thêm thành viên. Nếu cần khôi phục hoàn
          toàn, hãy tạo lớp mới.
        </Alert>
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
