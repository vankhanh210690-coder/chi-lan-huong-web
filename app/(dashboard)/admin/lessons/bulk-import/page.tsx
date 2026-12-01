import type { Metadata } from "next";

import { PageHeader } from "@/components/ui/page-header";

import { BulkImportForm } from "./bulk-import-form";

export const metadata: Metadata = {
  title: "Nhập hàng loạt bài giảng",
  robots: { index: false, follow: false },
};

export default function BulkImportLessonsPage() {
  return (
    <>
      <PageHeader
        title="Nhập hàng loạt bài giảng"
        description="Dán nhiều URL từ GitHub Pages (mỗi dòng 1 URL) → preview metadata → tạo tất cả trong 1 lần."
      />
      <BulkImportForm />
    </>
  );
}
