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

const TAB_BASE =
  "inline-flex min-h-[40px] items-center justify-center rounded-[10px] px-4 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]";
const TAB_ACTIVE =
  "bg-[color:var(--color-brand-navy)] text-white hover:bg-[color:var(--color-brand-navy-hover)]";
const TAB_INACTIVE =
  "bg-transparent text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-bg)]";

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
            <Link href="/admin/lessons" className="a-link--on-plum">Bài giảng</Link>
            <span className="mx-2">/</span>
            <span>Tạo mới</span>
          </>
        }
        title="Tạo bài giảng"
        description={
          isUrlImport
            ? "Nhập URL từ GitHub Pages của giáo viên; hệ thống đọc metadata rồi điền sẵn form."
            : "Thêm liên kết bài giảng công khai để cấp cho lớp hoặc học viên."
        }
      />

      <div className="mb-4 flex items-center gap-2">
        <Link
          href="/admin/lessons/new"
          className={`${TAB_BASE} ${isUrlImport ? TAB_INACTIVE : TAB_ACTIVE}`}
        >
          Nhập thủ công
        </Link>
        <Link
          href="/admin/lessons/new?from=url"
          className={`${TAB_BASE} ${isUrlImport ? TAB_ACTIVE : TAB_INACTIVE}`}
        >
          Nhập từ URL
        </Link>
      </div>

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
