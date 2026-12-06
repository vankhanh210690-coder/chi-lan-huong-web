import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Card, CardHeader } from "@/components/ui/card";
import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { StatusBadge } from "@/components/ui/status-badge";
import { ConfirmActionButton } from "@/components/lessons/confirm-action-button";
import {
  formatDateTime,
  labelLessonSkill,
  labelLessonStatus,
  toneForLessonStatus,
} from "@/components/lessons/format";
import { LessonPermissionsPanel } from "@/components/lessons/lesson-permissions-panel";
import { getLessonDetailForManagement, LessonQueryError } from "@/lib/lessons/queries";

import {
  archiveLessonAction,
  grantLessonToClassAction,
  grantLessonToStudentAction,
  revokeLessonFromClassAction,
  revokeLessonFromStudentAction,
} from "../actions";
import { loadLessonPermissionsPanelData } from "../_internal/load-permissions";

export const metadata: Metadata = {
  title: "Chi tiết bài giảng",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ lessonId: string }>;
}

export default async function AdminLessonDetailPage({ params }: PageProps) {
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
              <Link href="/admin/lessons" className="a-link--on-plum">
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
            <Link href="/admin/lessons" className="a-link--on-plum">
              Bài giảng
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lesson.title}</span>
          </>
        }
        title={lesson.title}
        description={`Slug: ${lesson.slug} · Kỹ năng: ${labelLessonSkill(lesson.skill)}`}
        actions={
          <Link href={`/admin/lessons/${lesson.id}/edit`} className="a-btn a-btn--secondary">
            Chỉnh sửa
          </Link>
        }
      />

      <Card className="mt-4">
        <CardHeader
          title="Thông tin bài giảng"
          actions={
            <StatusBadge tone={toneForLessonStatus(lesson.status)}>
              {labelLessonStatus(lesson.status)}
            </StatusBadge>
          }
        />
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[14px] md:grid-cols-2">
          <div>
            <dt className="text-[color:var(--color-text-muted)]">Trình độ</dt>
            <dd>{lesson.level ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[color:var(--color-text-muted)]">Giáo trình</dt>
            <dd>{lesson.program ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[color:var(--color-text-muted)]">Chủ đề</dt>
            <dd>{lesson.topic ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[color:var(--color-text-muted)]">Số thứ tự</dt>
            <dd>{lesson.order_no ?? "—"}</dd>
          </div>
          <div className="md:col-span-2">
            <dt className="text-[color:var(--color-text-muted)]">Mô tả</dt>
            <dd className="whitespace-pre-wrap">{lesson.description ?? "—"}</dd>
          </div>
          <div className="md:col-span-2">
            <dt className="text-[color:var(--color-text-muted)]">Đường dẫn nguồn</dt>
            <dd className="break-all font-mono text-[13px]">
              <a
                href={lesson.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[color:var(--color-primary)] hover:underline"
              >
                {lesson.source_url}
              </a>
            </dd>
          </div>
          <div>
            <dt className="text-[color:var(--color-text-muted)]">Cảnh báo công khai</dt>
            <dd>{lesson.is_public_warning ? "Bật" : "Tắt"}</dd>
          </div>
          <div>
            <dt className="text-[color:var(--color-text-muted)]">Cập nhật lần cuối</dt>
            <dd>{formatDateTime(lesson.updated_at)}</dd>
          </div>
        </dl>
      </Card>

      <div className="mt-6">
        <h2 className="mb-3 text-[16px] font-semibold text-[color:var(--color-text-primary)]">
          Phân quyền bài giảng
        </h2>
        <LessonPermissionsPanel
          lessonId={lesson.id}
          classPermissions={panelData.classPermissions}
          classPermissionsError={panelData.classPermissionsError}
          userPermissions={panelData.userPermissions}
          userPermissionsError={panelData.userPermissionsError}
          grantClassAction={grantLessonToClassAction}
          buildRevokeClassAction={(classId) => () =>
            revokeLessonFromClassAction(lesson.id, classId)
          }
          grantStudentAction={grantLessonToStudentAction}
          buildRevokeStudentAction={(studentId) => () =>
            revokeLessonFromStudentAction(lesson.id, studentId)
          }
          classDirectory={panelData.classDirectory}
          classDirectoryError={panelData.classDirectoryError}
        />
      </div>

      {lesson.status === "active" && (
        <Card className="mt-6 border-[color:var(--color-danger)]/30">
          <CardHeader
            title="Thao tác nguy hiểm"
            description="Lưu trữ sẽ ẩn bài giảng khỏi thư viện học viên. Không thể khôi phục qua giao diện vòng này."
          />
          <div className="flex justify-start">
            <ConfirmActionButton
              label="Lưu trữ bài giảng"
              buttonVariant="danger"
              dialogTitle="Xác nhận lưu trữ"
              dialogDescription="Sau khi lưu trữ, học viên sẽ không thấy bài giảng trong thư viện. Thao tác khôi phục chưa có ở vòng UI hiện tại."
              confirmLabel="Lưu trữ"
              action={() => archiveLessonAction(lesson.id)}
              successMessage="Đã lưu trữ bài giảng."
            />
          </div>
        </Card>
      )}
    </>
  );
}
