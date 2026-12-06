import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { Alert } from "@/components/ui/alert";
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

/** Sửa bài giảng (giáo viên) — skin V3: breadcrumb trên nền tím, form trong panel kem. */
export default async function EditTeacherLessonPage({ params }: PageProps) {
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
                <Link href="/teacher/lessons" className="a-link--on-plum">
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
            <Link href="/teacher/lessons" className="a-link--on-plum">
              Bài giảng
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={`/teacher/lessons/${lesson.id}`} className="a-link--on-plum">
              {lesson.title}
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Sửa</span>
          </>
        }
        title="Sửa bài giảng"
        description={lesson.title}
      />
      <section className="a-panel a-panel--pad" aria-label="Chỉnh sửa thông tin bài giảng">
        <LessonForm
          mode="edit"
          action={boundAction}
          initial={lesson}
          cancelHref={`/teacher/lessons/${lesson.id}`}
        />
      </section>
    </>
  );
}
