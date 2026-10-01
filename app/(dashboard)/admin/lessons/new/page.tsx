import type { Metadata } from "next";

import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { LessonForm } from "@/components/lessons/lesson-form";
import { createLessonAction } from "../actions";

export const metadata: Metadata = {
  title: "Tạo bài giảng",
  robots: { index: false, follow: false },
};

export default function NewLessonPage() {
  return (
    <>
      <PageHeader
        title="Tạo bài giảng"
        description="Thêm liên kết bài giảng công khai để cấp cho lớp hoặc học viên."
      />
      <Card>
        <LessonForm mode="create" action={createLessonAction} cancelHref="/admin/lessons" />
      </Card>
    </>
  );
}
