import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { LessonForm } from "@/components/lessons/lesson-form";
import { LessonImportWizard } from "@/components/lessons/lesson-import-wizard";

import { createLessonAction } from "../actions";

export const metadata: Metadata = {
  title: "Tạo bài giảng",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ from?: string | string[] }>;
}

/**
 * `/admin/lessons/new` — 2 chế độ:
 *  - Mặc định: form rỗng (hành vi cũ).
 *  - `?from=url`: wizard URL-import (parser + prefill).
 *
 * Switch dựa trên query — không auto-redirect để admin có thể quay lại form
 * rỗng bằng cách bỏ query. KHÔNG nhận URL chứa data từ client qua query (query
 * chỉ là flag mode).
 */
export default async function NewLessonPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const fromRaw = Array.isArray(sp.from) ? sp.from[0] : sp.from;
  const isUrlImport = fromRaw === "url";

  return (
    <>
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/admin/lessons" className="a-link--on-plum">
              Bài giảng
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Tạo mới</span>
          </>
        }
        title="Tạo bài giảng"
        description={
          isUrlImport
            ? "Nhập URL từ GitHub Pages của giáo viên; hệ thống đọc metadata rồi điền sẵn form."
            : "Thêm liên kết bài giảng công khai để cấp cho lớp hoặc học viên."
        }
      />

      <nav aria-label="Cách tạo bài giảng" className="a-tabs a-tabs--bar mb-4 w-fit max-w-full">
        <Link
          href="/admin/lessons/new"
          className="a-tab"
          aria-current={isUrlImport ? undefined : "page"}
        >
          Nhập thủ công
        </Link>
        <Link
          href="/admin/lessons/new?from=url"
          className="a-tab"
          aria-current={isUrlImport ? "page" : undefined}
        >
          Nhập từ URL
        </Link>
      </nav>

      {isUrlImport ? (
        <LessonImportWizard action={createLessonAction} cancelHref="/admin/lessons" />
      ) : (
        <Card>
          <LessonForm mode="create" action={createLessonAction} cancelHref="/admin/lessons" />
        </Card>
      )}
    </>
  );
}
