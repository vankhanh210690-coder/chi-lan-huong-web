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
            <Link href="/admin/classes" className="a-link--on-plum">Lớp</Link>
            <span className="mx-2">/</span>
            <span>Tạo mới</span>
          </>
        }
        title="Tạo lớp mới"
        description="Điền thông tin lớp. Chỉ mã và tên lớp là bắt buộc."
      />
      <div className="a-panel a-panel--pad">
        <CreateClassForm />
      </div>
    </>
  );
}
