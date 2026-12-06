import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";

import { BulkImportForm } from "./bulk-import-form";

export const metadata: Metadata = {
  title: "Nhập hàng loạt bài giảng",
  robots: { index: false, follow: false },
};

export default function BulkImportLessonsPage() {
  return (
    <>
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/admin/lessons" className="a-link--on-plum">
              Bài giảng
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Nhập hàng loạt</span>
          </>
        }
        title="Nhập hàng loạt bài giảng"
        description="Dán nhiều URL từ GitHub Pages (mỗi dòng 1 URL) → preview metadata → tạo tất cả trong 1 lần."
      />
      <BulkImportForm />
    </>
  );
}
