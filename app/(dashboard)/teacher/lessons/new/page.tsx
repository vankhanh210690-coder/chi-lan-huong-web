import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { LessonForm } from "@/components/lessons/lesson-form";
import { createLessonAction } from "../actions";

export const metadata: Metadata = {
  title: "Tạo bài giảng",
  robots: { index: false, follow: false },
};

/** Tạo bài giảng (giáo viên) — skin V3: tiêu đề trên nền tím, form trong panel kem. */
export default function NewTeacherLessonPage() {
  return (
    <>
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/teacher/lessons" className="a-link--on-plum">
              Bài giảng
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Tạo mới</span>
          </>
        }
        title="Tạo bài giảng"
        description="Thêm liên kết bài giảng công khai để cấp cho lớp bạn phụ trách."
      />
      <section className="a-panel a-panel--pad" aria-label="Thông tin bài giảng mới">
        <LessonForm mode="create" action={createLessonAction} cancelHref="/teacher/lessons" />
      </section>
    </>
  );
}
