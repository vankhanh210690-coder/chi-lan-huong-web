import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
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

export default async function EditLessonPage({ params }: PageProps) {
  const { lessonId } = await params;

  let lesson;
  try {
    lesson = await getLessonDetailForManagement(lessonId);
  } catch (err) {
    if (err instanceof LessonQueryError) {
      return (
        <>
          <AdminPageHeader
            breadcrumb={
              <>
                <Link href="/admin/lessons" className="a-link--on-plum">
                  Bài giảng
                </Link>
                <span aria-hidden="true">/</span>
                <span aria-current="page">Sửa</span>
              </>
            }
            title="Sửa bài giảng"
          />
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
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/admin/lessons" className="a-link--on-plum">
              Bài giảng
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={`/admin/lessons/${lesson.id}`} className="a-link--on-plum">
              {lesson.title}
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Sửa</span>
          </>
        }
        title="Sửa bài giảng"
        description={lesson.title}
      />
      <Card>
        <LessonForm
          mode="edit"
          action={boundAction}
          initial={lesson}
          cancelHref={`/admin/lessons/${lesson.id}`}
        />
      </Card>
    </>
  );
}
