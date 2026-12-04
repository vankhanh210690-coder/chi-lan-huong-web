import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { StatusBadge } from "@/components/ui/status-badge";
import { getClassById, listMembershipsOfClass } from "@/lib/classes/queries";
import {
  formatDate,
  formatDateTime,
  labelClassStatus,
  labelMembershipRole,
} from "@/lib/classes/format";
import type { MembershipWithProfile } from "@/lib/classes/types";
import { CandidatePicker } from "../_components/candidate-picker";
import { ConfirmActionButton } from "../_components/confirm-action-button";
import { archiveClassAction, endMembershipAction } from "../actions";

export const metadata: Metadata = {
  title: "Chi tiết lớp",
  robots: { index: false, follow: false },
};

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

interface PageProps {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ updated?: string }>;
}

export default async function ClassDetailPage({ params, searchParams }: PageProps) {
  const { classId } = await params;
  const { updated } = await searchParams;

  if (!UUID_RE.test(classId)) notFound();

  const [cls, memberships] = await Promise.all([
    getClassById(classId),
    listMembershipsOfClass(classId),
  ]);

  if (!cls) notFound();

  const teachers = memberships.filter(
    (m) => m.membership_role === "teacher" && m.status === "active",
  );
  const students = memberships.filter(
    (m) => m.membership_role === "student" && m.status === "active",
  );
  const ended = memberships.filter((m) => m.status === "inactive");

  const isActive = cls.status === "active";

  return (
    <>
      <div className="mb-4">
        <Link
          href="/admin/classes"
          className="text-[14px] font-medium text-[color:var(--color-brand-navy)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded"
        >
          ← Quay lại danh sách lớp
        </Link>
      </div>

      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/admin/classes" className="a-link--on-plum">Lớp</Link>
            <span className="mx-2">/</span>
            <span>{cls.name}</span>
          </>
        }
        title={cls.name}
        description={<span className="font-mono text-[14px]">{cls.code}</span>}
        actions={
          <div className="flex flex-wrap gap-2">
            <StatusBadge tone={isActive ? "success" : "neutral"} className="self-center">
              {labelClassStatus(cls.status)}
            </StatusBadge>
            {isActive && (
              <>
                <Link href={`/admin/classes/${cls.id}/edit`}>
                  <Button variant="secondary">Sửa</Button>
                </Link>
                <ConfirmActionButton
                  triggerLabel="Lưu trữ"
                  title="Lưu trữ lớp"
                  description={
                    <>
                      <p>
                        Bạn sắp lưu trữ lớp <span className="font-medium">{cls.name}</span> (mã{" "}
                        <span className="font-mono">{cls.code}</span>).
                      </p>
                      <p className="mt-2">
                        Sau khi lưu trữ, không thể thêm giáo viên/học viên vào lớp này. Danh sách
                        thành viên hiện tại vẫn được giữ nguyên để tham chiếu.
                      </p>
                    </>
                  }
                  confirmLabel="Lưu trữ lớp"
                  triggerVariant="secondary"
                  action={archiveClassAction}
                  formData={{ class_id: cls.id }}
                  successMessage="Đã lưu trữ lớp"
                />
              </>
            )}
          </div>
        }
      />

      {updated === "1" && (
        <Alert tone="success" title="Đã lưu thay đổi" className="mb-4">
          Thông tin lớp đã được cập nhật.
        </Alert>
      )}

      {!isActive && (
        <Alert tone="info" title="Lớp đã được lưu trữ" className="mb-4">
          Không thể thêm hoặc thay đổi phân công trong lớp đã lưu trữ. Nếu cần khôi phục, hãy tạo
          lớp mới hoặc liên hệ đội kỹ thuật.
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-1">
          <CardHeader title="Thông tin lớp" />
          <dl className="text-[14px] flex flex-col gap-3">
            <div>
              <dt className="text-[color:var(--color-text-muted)]">Mã lớp</dt>
              <dd className="mt-0.5 font-mono">{cls.code}</dd>
            </div>
            <div>
              <dt className="text-[color:var(--color-text-muted)]">Tên lớp</dt>
              <dd className="mt-0.5 font-medium">{cls.name}</dd>
            </div>
            <div>
              <dt className="text-[color:var(--color-text-muted)]">Mô tả</dt>
              <dd className="mt-0.5 whitespace-pre-line">
                {cls.description ?? (
                  <span className="text-[color:var(--color-text-muted)]">Chưa có mô tả</span>
                )}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-[color:var(--color-text-muted)]">Ngày bắt đầu</dt>
                <dd className="mt-0.5 tabular-nums">{formatDate(cls.start_date)}</dd>
              </div>
              <div>
                <dt className="text-[color:var(--color-text-muted)]">Ngày kết thúc</dt>
                <dd className="mt-0.5 tabular-nums">{formatDate(cls.end_date)}</dd>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-[color:var(--color-text-muted)]">Tạo lúc</dt>
                <dd className="mt-0.5 tabular-nums text-[13px]">
                  {formatDateTime(cls.created_at)}
                </dd>
              </div>
              <div>
                <dt className="text-[color:var(--color-text-muted)]">Cập nhật</dt>
                <dd className="mt-0.5 tabular-nums text-[13px]">
                  {formatDateTime(cls.updated_at)}
                </dd>
              </div>
            </div>
          </dl>
        </Card>

        <div className="lg:col-span-2 flex flex-col gap-4">
          <Card>
            <CardHeader
              title="Giáo viên phụ trách"
              description={`${teachers.length} người đang phụ trách`}
              actions={
                isActive ? (
                  <CandidatePicker
                    classId={cls.id}
                    role="teacher"
                    triggerLabel="+ Phân công giáo viên"
                    title="Phân công giáo viên vào lớp"
                    submitLabel="Phân công"
                  />
                ) : undefined
              }
            />
            <MembershipList
              memberships={teachers}
              emptyText="Chưa có giáo viên phụ trách lớp này."
              classId={cls.id}
              endLabel="Kết thúc phân công"
              endTitle="Kết thúc phân công giáo viên"
              endDescription="Sau khi kết thúc, giáo viên này sẽ không còn phụ trách lớp. Có thể phân công lại người khác."
              endConfirm="Kết thúc phân công"
              canEnd={isActive}
            />
          </Card>

          <Card>
            <CardHeader
              title="Học viên"
              description={`${students.length} học viên đang tham gia`}
              actions={
                isActive ? (
                  <CandidatePicker
                    classId={cls.id}
                    role="student"
                    triggerLabel="+ Thêm học viên"
                    title="Thêm học viên vào lớp"
                    submitLabel="Thêm học viên"
                  />
                ) : undefined
              }
            />
            <MembershipList
              memberships={students}
              emptyText="Chưa có học viên trong lớp này."
              classId={cls.id}
              endLabel="Kết thúc tham gia"
              endTitle="Kết thúc tham gia của học viên"
              endDescription="Sau khi kết thúc, học viên này sẽ không còn trong lớp. Lịch sử tham gia được giữ nguyên để tham chiếu."
              endConfirm="Kết thúc tham gia"
              canEnd={isActive}
            />
          </Card>

          {ended.length > 0 && (
            <Card>
              <CardHeader
                title="Lịch sử thành viên đã kết thúc"
                description={`${ended.length} bản ghi`}
              />
              <EndedList memberships={ended} />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

interface MembershipListProps {
  memberships: MembershipWithProfile[];
  emptyText: string;
  classId: string;
  endLabel: string;
  endTitle: string;
  endDescription: string;
  endConfirm: string;
  canEnd: boolean;
}

function MembershipList({
  memberships,
  emptyText,
  classId,
  endLabel,
  endTitle,
  endDescription,
  endConfirm,
  canEnd,
}: MembershipListProps) {
  if (memberships.length === 0) {
    return <p className="text-[14px] text-[color:var(--color-text-muted)] py-3">{emptyText}</p>;
  }
  return (
    <ul className="flex flex-col divide-y divide-[color:var(--color-border)]">
      {memberships.map((m) => (
        <li
          key={m.id}
          className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
        >
          <div className="min-w-0">
            <p className="font-medium">{m.full_name}</p>
            <p className="text-[13px] text-[color:var(--color-text-muted)]">
              Tham gia từ <span className="tabular-nums">{formatDateTime(m.joined_at)}</span>
              {!m.profile_is_active && (
                <>
                  {" · "}
                  <StatusBadge tone="warning">Tài khoản đang khoá</StatusBadge>
                </>
              )}
            </p>
          </div>
          {canEnd && (
            <ConfirmActionButton
              triggerLabel={endLabel}
              triggerVariant="secondary"
              title={endTitle}
              description={
                <>
                  <p>
                    Đối tượng: <span className="font-medium">{m.full_name}</span> (
                    {labelMembershipRole(m.membership_role)}).
                  </p>
                  <p className="mt-2">{endDescription}</p>
                </>
              }
              confirmLabel={endConfirm}
              action={endMembershipAction}
              formData={{ membership_id: m.id, class_id: classId }}
              successMessage="Đã kết thúc"
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function EndedList({ memberships }: { memberships: MembershipWithProfile[] }) {
  return (
    <ul className="flex flex-col divide-y divide-[color:var(--color-border)]">
      {memberships.map((m) => (
        <li
          key={m.id}
          className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[14px]"
        >
          <div>
            <span className="font-medium">{m.full_name}</span>{" "}
            <span className="text-[color:var(--color-text-muted)]">
              ({labelMembershipRole(m.membership_role)})
            </span>
          </div>
          <div className="text-[13px] text-[color:var(--color-text-muted)] tabular-nums">
            {formatDateTime(m.joined_at)} — {formatDateTime(m.ended_at)}
          </div>
        </li>
      ))}
    </ul>
  );
}
