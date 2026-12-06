import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { CreateClassForm } from "./create-class-form";

export const metadata: Metadata = {
  title: "Tạo lớp mới",
  robots: { index: false, follow: false },
};

export default function CreateClassPage() {
  return (
    <>
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/admin/classes">Lớp</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Tạo mới</span>
          </>
        }
        title="Tạo lớp mới"
        description="Điền thông tin lớp. Chỉ mã và tên lớp là bắt buộc."
      />
      <CreateClassForm />
    </>
  );
}
