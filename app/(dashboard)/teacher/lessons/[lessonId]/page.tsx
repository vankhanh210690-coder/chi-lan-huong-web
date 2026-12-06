import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminIcon } from "@/components/shell/admin-icons";
import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { PanelHead, StatusPill } from "@/components/shell/v3-ui";
import { Alert } from "@/components/ui/alert";
import { ConfirmActionButton } from "@/components/lessons/confirm-action-button";
import { formatDateTime, labelLessonSkill, labelLessonStatus } from "@/components/lessons/format";
import { LessonPermissionsPanel } from "@/components/lessons/lesson-permissions-panel";
import { getLessonDetailForManagement, LessonQueryError } from "@/lib/lessons/queries";

import {
  archiveLessonAction,
  grantLessonToClassAction,
  grantLessonToStudentAction,
  revokeLessonFromClassAction,
  revokeLessonFromStudentAction,
} from "../actions";
import { loadLessonPermissionsPanelData } from "../../../admin/lessons/_internal/load-permissions";

export const metadata: Metadata = {
  title: "Chi tiết bài giảng",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ lessonId: string }>;
}

/**
 * Chi tiết bài giảng (giáo viên) — skin V3 giống trang admin: breadcrumb +
 * tiêu đề trên nền lụa tím; panel kem "Thông tin bài giảng" (bảng khoá/giá
 * trị `a-kv`); mục "Phân quyền bài giảng" (tiêu đề kem + vạch vàng trên nền
 * tím) với hai panel cấp quyền; panel "Thao tác nguy hiểm" viền đỏ nhạt.
 */
export default async function TeacherLessonDetailPage({ params }: PageProps) {
  const { lessonId } = await params;

  let lesson;
  let loadError: { kind: string; message: string } | null = null;
  try {
    lesson = await getLessonDetailForManagement(lessonId);
  } catch (err) {
    if (err instanceof LessonQueryError) {
      loadError = { kind: err.kind, message: err.message };
      lesson = null;
    } else {
      throw err;
    }
  }

  if (loadError) {
    return (
      <>
        <AdminPageHeader
          breadcrumb={
            <>
              <Link href="/teacher/lessons" className="a-link--on-plum">
                Bài giảng
              </Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">Chi tiết</span>
            </>
          }
          title="Chi tiết bài giảng"
        />
        <Alert
          tone={loadError.kind === "denied" ? "warning" : "danger"}
          title="Không tải được bài giảng"
        >
          <p>{loadError.message}</p>
        </Alert>
      </>
    );
  }

  if (!lesson) notFound();

  const panelData = await loadLessonPermissionsPanelData(lessonId);

  return (
    <>
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/teacher/lessons" className="a-link--on-plum">
              Bài giảng
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Chi tiết</span>
          </>
        }
        title={lesson.title}
        description={`Slug: ${lesson.slug} · Kỹ năng: ${labelLessonSkill(lesson.skill)}`}
        actions={
          <Link href={`/teacher/lessons/${lesson.id}/edit`} className="a-btn a-btn--secondary">
            <AdminIcon name="pencil" size={18} />
            Chỉnh sửa
          </Link>
        }
      />

      <section className="a-panel a-panel--pad" aria-labelledby="lesson-info-title">
        <div className="a-panel__head justify-between">
          <h2 id="lesson-info-title" className="flex items-center gap-3.5">
            <AdminIcon name="book" size={30} strokeWidth={1.6} />
            <span>Thông tin bài giảng</span>
          </h2>
          <StatusPill tone={lesson.status === "active" ? "ok" : "muted"}>
            {labelLessonStatus(lesson.status)}
          </StatusPill>
        </div>
        <dl className="a-kv text-[15px]">
          <dt>Trình độ</dt>
          <dd>{lesson.level ?? "—"}</dd>
          <dt>Giáo trình</dt>
          <dd>{lesson.program ?? "—"}</dd>
          <dt>Chủ đề</dt>
          <dd>{lesson.topic ?? "—"}</dd>
          <dt>Số thứ tự</dt>
          <dd className="tabular-nums">{lesson.order_no ?? "—"}</dd>
          <dt>Mô tả</dt>
          <dd className="whitespace-pre-wrap">{lesson.description ?? "—"}</dd>
          <dt>Đường dẫn nguồn</dt>
          <dd className="break-all text-[14px]">
            <a
              href={lesson.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="a-link font-medium!"
            >
              {lesson.source_url}
            </a>
          </dd>
          <dt>Cảnh báo công khai</dt>
          <dd>
            <StatusPill tone={lesson.is_public_warning ? "gold" : "muted"}>
              {lesson.is_public_warning ? "Bật" : "Tắt"}
            </StatusPill>
          </dd>
          <dt>Cập nhật lần cuối</dt>
          <dd className="tabular-nums">{formatDateTime(lesson.updated_at)}</dd>
        </dl>
      </section>

      <div className="mt-8">
        <h2 className="a-section-title">Phân quyền bài giảng</h2>
        <LessonPermissionsPanel
          lessonId={lesson.id}
          classPermissions={panelData.classPermissions}
          classPermissionsError={panelData.classPermissionsError}
          userPermissions={panelData.userPermissions}
          userPermissionsError={panelData.userPermissionsError}
          grantClassAction={grantLessonToClassAction}
          buildRevokeClassAction={(classId) =>
            revokeLessonFromClassAction.bind(null, lesson.id, classId)
          }
          grantStudentAction={grantLessonToStudentAction}
          buildRevokeStudentAction={(studentId) =>
            revokeLessonFromStudentAction.bind(null, lesson.id, studentId)
          }
          classDirectory={panelData.classDirectory}
          classDirectoryError={panelData.classDirectoryError}
        />
      </div>

      {lesson.status === "active" && (
        <section
          className="a-panel a-panel--pad mt-8 border-[color:var(--a-danger)]/35"
          aria-labelledby="lesson-danger-title"
        >
          <div id="lesson-danger-title">
            <PanelHead icon="alert">Thao tác nguy hiểm</PanelHead>
          </div>
          <p className="a-muted -mt-1 mb-4 text-[14px]">
            Lưu trữ sẽ ẩn bài giảng khỏi thư viện học viên. Không thể khôi phục qua giao diện vòng
            này.
          </p>
          <div className="flex justify-start">
            <ConfirmActionButton
              label="Lưu trữ bài giảng"
              buttonVariant="danger"
              dialogTitle="Xác nhận lưu trữ"
              dialogDescription="Sau khi lưu trữ, học viên sẽ không thấy bài giảng trong thư viện."
              confirmLabel="Lưu trữ"
              action={archiveLessonAction.bind(null, lesson.id)}
              successMessage="Đã lưu trữ bài giảng."
            />
          </div>
        </section>
      )}
    </>
  );
}
