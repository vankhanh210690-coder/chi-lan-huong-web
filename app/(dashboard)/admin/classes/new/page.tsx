import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ui/page-header";
import { CreateClassForm } from "./create-class-form";

export const metadata: Metadata = {
  title: "Tạo lớp mới",
  robots: { index: false, follow: false },
};

export default function CreateClassPage() {
  return (
    <>
      <PageHeader
        title="Tạo lớp mới"
        description="Điền thông tin lớp. Chỉ mã và tên lớp là bắt buộc."
      />
      <div className="mb-4">
        <Link
          href="/admin/classes"
          className="text-[14px] font-medium text-[color:var(--color-brand-navy)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded"
        >
          ← Quay lại danh sách lớp
        </Link>
      </div>
      <CreateClassForm />
    </>
  );
}
