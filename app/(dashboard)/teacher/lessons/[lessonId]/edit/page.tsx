import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { LessonForm } from "@/components/lessons/lesson-form";
import { getLessonDetailForManagement, LessonQueryError } from "@/lib/lessons/queries";
import { updateLessonAction } from "../../actions";

export const metadata: Metadata = {
  title: "Sửa bài giảng",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ lessonId: string }>;
}

export default async function EditTeacherLessonPage({ params }: PageProps) {
  const { lessonId } = await params;

  let lesson;
  try {
    lesson = await getLessonDetailForManagement(lessonId);
  } catch (err) {
    if (err instanceof LessonQueryError) {
      return (
        <>
          <PageHeader title="Sửa bài giảng" />
          <Alert
            tone={err.kind === "denied" ? "warning" : "danger"}
            title="Không tải được bài giảng"
          >
            <p>{err.message}</p>
          </Alert>
        </>
      );
    }
    throw err;
  }

  if (!lesson) notFound();

  const boundAction = updateLessonAction.bind(null, lesson.id);

  return (
    <>
      <PageHeader title="Sửa bài giảng" description={lesson.title} />
      <Card>
        <LessonForm
          mode="edit"
          action={boundAction}
          initial={lesson}
          cancelHref={`/teacher/lessons/${lesson.id}`}
        />
      </Card>
    </>
  );
}
