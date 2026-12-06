/**
 * Panel chi tiết 1 lớp theo mockup "Quản lý lớp" (admin V3):
 * tên lớp serif + mã lớp, nút Sửa thông tin / Lưu trữ, tab
 * Thông tin · Giáo viên · Học viên (điều khiển bằng URL), thẻ key/value,
 * thẻ Giáo viên phụ trách + Học viên.
 *
 * Server component. Dùng chung cho trang danh sách (`?selected=…`) và trang
 * chi tiết `/admin/classes/[classId]`. Chỉ truyền xuống client component
 * dữ liệu tuần tự hoá được + server action reference (không bọc closure).
 */

import Link from "next/link";
import type { ReactNode } from "react";

import { AdminIcon } from "@/components/shell/admin-icons";
import { StatusPill } from "../../_components/admin-ui";
import { formatDate, formatDateTime, labelClassStatus } from "@/lib/classes/format";
import type { ClassRow, MembershipWithProfile } from "@/lib/classes/types";
import { archiveClassAction, endMembershipAction } from "../actions";
import { CandidatePicker } from "./candidate-picker";
import { ConfirmActionButton } from "./confirm-action-button";

export type ClassDetailTab = "info" | "teachers" | "students";

export function parseClassDetailTab(raw: string | undefined): ClassDetailTab {
  return raw === "teachers" || raw === "students" ? raw : "info";
}

const STUDENT_PREVIEW = 3;

interface ClassDetailPanelProps {
  cls: ClassRow;
  memberships: MembershipWithProfile[];
  tab: ClassDetailTab;
  /** URL cho từng tab (giữ nguyên các tham số khác của trang chứa panel). */
  tabHrefs: Record<ClassDetailTab, string>;
  /** Ẩn tên lớp (trang chi tiết đã có tên ở H1). */
  showHeading?: boolean;
  /** Lỗi tải thành viên (panel vẫn hiện thông tin lớp). */
  membersError?: string | null;
  /** Link tới trang chi tiết đầy đủ (trang danh sách, chỉ hiện trên mobile). */
  detailHref?: string;
}

export function ClassDetailPanel({
  cls,
  memberships,
  tab,
  tabHrefs,
  showHeading = true,
  membersError = null,
  detailHref,
}: ClassDetailPanelProps) {
  const isActive = cls.status === "active";
  const teachers = memberships.filter(
    (m) => m.membership_role === "teacher" && m.status === "active",
  );
  const students = memberships.filter(
    (m) => m.membership_role === "student" && m.status === "active",
  );
  const endedTeachers = memberships.filter(
    (m) => m.membership_role === "teacher" && m.status === "inactive",
  );
  const endedStudents = memberships.filter(
    (m) => m.membership_role === "student" && m.status === "inactive",
  );

  const actions = <ClassActions cls={cls} />;

  return (
    <section
      className="a-panel a-panel--pad"
      aria-labelledby={showHeading ? "class-detail-title" : undefined}
      aria-label={showHeading ? undefined : `Chi tiết lớp ${cls.name}`}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        {showHeading ? (
          <div className="min-w-0">
            <h2 id="class-detail-title" className="a-panel__title a-panel__title--lg">
              {cls.name}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="a-pill">
                <span className="sr-only">Mã lớp: </span>
                {cls.code}
              </span>
              {!isActive && <StatusPill tone="muted">{labelClassStatus(cls.status)}</StatusPill>}
              {detailHref && (
                <Link href={detailHref} className="a-link ml-auto text-[14px] lg:hidden">
                  Mở trang lớp →
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="a-pill">
              <span className="sr-only">Mã lớp: </span>
              {cls.code}
            </span>
            <StatusPill tone={isActive ? "ok" : "muted"}>{labelClassStatus(cls.status)}</StatusPill>
          </div>
        )}
        {/* Desktop: nút ở góc phải tiêu đề. Mobile: xem khối lg:hidden bên dưới. */}
        <div className="hidden lg:flex lg:flex-wrap lg:gap-3">{actions}</div>
        {tab !== "info" && <div className="grid gap-2 sm:grid-cols-2 lg:hidden">{actions}</div>}
      </div>

      <nav className="a-tabs a-tabs--rule mt-5" aria-label="Mục thông tin lớp">
        <TabLink href={tabHrefs.info} current={tab === "info"}>
          Thông tin
        </TabLink>
        <TabLink href={tabHrefs.teachers} current={tab === "teachers"}>
          Giáo viên
        </TabLink>
        <TabLink href={tabHrefs.students} current={tab === "students"}>
          Học viên
        </TabLink>
      </nav>

      {membersError && (
        <p className="mt-4 text-[14px] text-[color:var(--a-danger)]" role="alert">
          {membersError}
        </p>
      )}

      <div className="mt-5">
        {tab === "info" && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-5">
            <div className="flex flex-col gap-3">
              <InfoCard cls={cls} />
              <div className="grid gap-2 sm:grid-cols-2 lg:hidden">{actions}</div>
            </div>
            <div className="flex flex-col gap-4">
              <MemberCard
                icon="users"
                title="Giáo viên phụ trách"
                action={
                  isActive ? (
                    <CandidatePicker
                      classId={cls.id}
                      role="teacher"
                      triggerLabel="Phân công"
                      triggerClassName="a-btn a-btn--primary a-btn--sm"
                      triggerIcon={<AdminIcon name="plus" size={16} />}
                      title="Phân công giáo viên vào lớp"
                      submitLabel="Phân công"
                    />
                  ) : null
                }
              >
                {teachers.length === 0 ? (
                  <EmptyRow>Chưa có giáo viên phụ trách lớp này.</EmptyRow>
                ) : (
                  <ul className="divide-y divide-[color:var(--a-border-cream)]">
                    {teachers.map((m) => (
                      <MemberRow
                        key={m.id}
                        member={m}
                        badge={<span className="a-pill">Giáo viên</span>}
                        moreHref={tabHrefs.teachers}
                      />
                    ))}
                  </ul>
                )}
              </MemberCard>

              <MemberCard
                icon="users"
                title={`Học viên (${students.length})`}
                action={
                  isActive ? (
                    <CandidatePicker
                      classId={cls.id}
                      role="student"
                      triggerLabel="Thêm học viên"
                      triggerClassName="a-btn a-btn--primary a-btn--sm"
                      triggerIcon={<AdminIcon name="plus" size={16} />}
                      title="Thêm học viên vào lớp"
                      submitLabel="Thêm học viên"
                    />
                  ) : null
                }
              >
                {students.length === 0 ? (
                  <EmptyRow>Chưa có học viên trong lớp này.</EmptyRow>
                ) : (
                  <>
                    <ul className="divide-y divide-[color:var(--a-border-cream)]">
                      {students.slice(0, STUDENT_PREVIEW).map((m) => (
                        <MemberRow
                          key={m.id}
                          member={m}
                          meta={`Từ ${formatDate(m.joined_at)}`}
                          moreHref={tabHrefs.students}
                        />
                      ))}
                    </ul>
                    <Link
                      href={tabHrefs.students}
                      className="mt-2 flex min-h-[40px] items-center justify-center gap-2 rounded-[10px] bg-[color:var(--a-lav-100)] px-4 text-[14px] font-semibold text-[color:var(--a-plum-600)] hover:bg-[color:var(--a-lav-200)]"
                    >
                      Xem tất cả {students.length} học viên
                      <AdminIcon name="arrow-right" size={16} />
                    </Link>
                  </>
                )}
              </MemberCard>
            </div>
          </div>
        )}

        {tab === "teachers" && (
          <div className="flex flex-col gap-4">
            <MemberCard
              icon="users"
              title={`Giáo viên phụ trách (${teachers.length})`}
              action={
                isActive ? (
                  <CandidatePicker
                    classId={cls.id}
                    role="teacher"
                    triggerLabel="Phân công"
                    triggerClassName="a-btn a-btn--primary a-btn--sm"
                    triggerIcon={<AdminIcon name="plus" size={16} />}
                    title="Phân công giáo viên vào lớp"
                    submitLabel="Phân công"
                  />
                ) : null
              }
            >
              <ManagedList
                classId={cls.id}
                members={teachers}
                canEnd={isActive}
                emptyText="Chưa có giáo viên phụ trách lớp này."
                badge="Giáo viên"
                endLabel="Kết thúc phân công"
                endTitle="Kết thúc phân công giáo viên"
                endDescription="Sau khi kết thúc, giáo viên này sẽ không còn phụ trách lớp. Có thể phân công lại người khác."
              />
            </MemberCard>
            {endedTeachers.length > 0 && <EndedCard members={endedTeachers} />}
          </div>
        )}

        {tab === "students" && (
          <div className="flex flex-col gap-4">
            <MemberCard
              icon="users"
              title={`Học viên (${students.length})`}
              action={
                isActive ? (
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/admin/classes/${cls.id}/bulk-provision`}
                      className="a-btn a-btn--secondary a-btn--sm"
                    >
                      <AdminIcon name="upload" size={16} />
                      Cấp phát hàng loạt
                    </Link>
                    <CandidatePicker
                      classId={cls.id}
                      role="student"
                      triggerLabel="Thêm học viên"
                      triggerClassName="a-btn a-btn--primary a-btn--sm"
                      triggerIcon={<AdminIcon name="plus" size={16} />}
                      title="Thêm học viên vào lớp"
                      submitLabel="Thêm học viên"
                    />
                  </div>
                ) : null
              }
            >
              <ManagedList
                classId={cls.id}
                members={students}
                canEnd={isActive}
                emptyText="Chưa có học viên trong lớp này."
                endLabel="Kết thúc tham gia"
                endTitle="Kết thúc tham gia của học viên"
                endDescription="Sau khi kết thúc, học viên này sẽ không còn trong lớp. Lịch sử tham gia được giữ nguyên để tham chiếu."
              />
            </MemberCard>
            {endedStudents.length > 0 && <EndedCard members={endedStudents} />}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Parts */

function ClassActions({ cls }: { cls: ClassRow }) {
  const isActive = cls.status === "active";
  return (
    <>
      <Link href={`/admin/classes/${cls.id}/edit`} className="a-btn a-btn--primary">
        <AdminIcon name="pencil" size={18} />
        Sửa thông tin
      </Link>
      {isActive ? (
        <ConfirmActionButton
          triggerLabel="Lưu trữ"
          triggerClassName="a-btn a-btn--secondary"
          triggerIcon={<ArchiveIcon />}
          title="Lưu trữ lớp"
          description={
            <>
              <p>
                Bạn sắp lưu trữ lớp <span className="font-medium">{cls.name}</span> (mã{" "}
                <span className="font-semibold">{cls.code}</span>).
              </p>
              <p className="mt-2">
                Sau khi lưu trữ, không thể thêm giáo viên/học viên vào lớp này. Danh sách thành viên
                hiện tại vẫn được giữ nguyên để tham chiếu.
              </p>
            </>
          }
          confirmLabel="Lưu trữ lớp"
          triggerVariant="secondary"
          action={archiveClassAction}
          formData={{ class_id: cls.id }}
          successMessage="Đã lưu trữ lớp"
        />
      ) : (
        <span className="a-btn a-btn--secondary" aria-disabled="true">
          <ArchiveIcon />
          Đã lưu trữ
        </span>
      )}
    </>
  );
}

function TabLink({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      className={
        "a-tab flex-1 justify-center px-3! lg:flex-none lg:px-6!" +
        // Tab chưa chọn có viền + nền trắng như mockup (a-tab gốc trong suốt).
        (current
          ? ""
          : " border-[color:var(--a-border-lav)]! bg-white! hover:bg-[color:var(--a-lav-50)]!")
      }
      aria-current={current ? "page" : undefined}
    >
      {children}
    </Link>
  );
}

function InfoCard({ cls }: { cls: ClassRow }) {
  const hasDates = cls.start_date || cls.end_date;
  return (
    <div className="rounded-xl border border-[color:var(--a-border-cream)] bg-white/70 px-4 py-1 lg:px-5">
      <dl className="a-kv min-w-0 text-[15px]">
        <dt className="hidden lg:block">Mã lớp</dt>
        <dd className="hidden lg:block">{cls.code}</dd>
        <dt className="hidden lg:block">Tên lớp</dt>
        <dd className="hidden lg:block">{cls.name}</dd>
        <dt>Thời gian học</dt>
        <dd className="tabular-nums">
          {hasDates ? (
            `${formatDate(cls.start_date)} – ${formatDate(cls.end_date)}`
          ) : (
            <span className="a-muted">Chưa đặt</span>
          )}
        </dd>
        <dt>Trạng thái</dt>
        <dd>
          <StatusPill tone={cls.status === "active" ? "ok" : "muted"}>
            {labelClassStatus(cls.status)}
          </StatusPill>
        </dd>
        {cls.description && (
          <>
            <dt>Mô tả</dt>
            <dd className="whitespace-pre-line [overflow-wrap:anywhere]">{cls.description}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

function MemberCard({
  icon,
  title,
  action,
  children,
}: {
  icon: "users" | "user";
  title: string;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[color:var(--a-border-cream)] bg-white/70 px-3 py-3 sm:px-4 lg:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--a-border-cream)] pb-2.5">
        <h3 className="flex min-w-0 flex-1 basis-28 items-center gap-2.5 text-[16px] font-semibold lg:text-[17px]">
          <AdminIcon name={icon} size={22} className="shrink-0" />
          {title}
        </h3>
        {action}
      </div>
      <div className="pt-1">{children}</div>
    </div>
  );
}

function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="py-3 text-[14px] text-[color:var(--a-text-on-cream-muted)]">{children}</p>;
}

function LockedPill({ member }: { member: MembershipWithProfile }) {
  if (member.profile_is_active) return null;
  return <StatusPill tone="warn">Tài khoản đang khoá</StatusPill>;
}

function MemberRow({
  member,
  badge,
  meta,
  moreHref,
}: {
  member: MembershipWithProfile;
  badge?: ReactNode;
  meta?: string;
  moreHref: string;
}) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="text-[color:var(--a-text-on-cream-muted)]">
        <AdminIcon name="user" size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="truncate font-medium">{member.full_name}</span>
        {badge}
        <LockedPill member={member} />
      </div>
      {meta && (
        <span className="hidden shrink-0 text-[13px] tabular-nums text-[color:var(--a-plum-500)] sm:inline">
          {meta}
        </span>
      )}
      <Link
        href={moreHref}
        scroll={false}
        className="a-icon-btn a-icon-btn--bare shrink-0"
        aria-label={`Thao tác với ${member.full_name}`}
        title="Thao tác"
      >
        <AdminIcon name="more" size={20} />
      </Link>
    </li>
  );
}

function ManagedList({
  classId,
  members,
  canEnd,
  emptyText,
  badge,
  endLabel,
  endTitle,
  endDescription,
}: {
  classId: string;
  members: MembershipWithProfile[];
  canEnd: boolean;
  emptyText: string;
  badge?: string;
  endLabel: string;
  endTitle: string;
  endDescription: string;
}) {
  if (members.length === 0) return <EmptyRow>{emptyText}</EmptyRow>;
  return (
    <ul className="divide-y divide-[color:var(--a-border-cream)]">
      {members.map((m) => (
        <li
          key={m.id}
          className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 text-[color:var(--a-text-on-cream-muted)]">
              <AdminIcon name="user" size={20} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{m.full_name}</span>
                {badge && <span className="a-pill">{badge}</span>}
                <LockedPill member={m} />
              </div>
              <p className="a-help mt-0.5">
                Tham gia từ <span className="tabular-nums">{formatDateTime(m.joined_at)}</span>
              </p>
            </div>
          </div>
          {canEnd && (
            <ConfirmActionButton
              triggerLabel={endLabel}
              triggerVariant="secondary"
              triggerClassName="a-btn a-btn--secondary a-btn--sm self-start sm:self-auto"
              title={endTitle}
              description={
                <>
                  <p>
                    Đối tượng: <span className="font-medium">{m.full_name}</span> (
                    {m.membership_role === "teacher" ? "Giáo viên" : "Học viên"}).
                  </p>
                  <p className="mt-2">{endDescription}</p>
                </>
              }
              confirmLabel={endLabel}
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

function EndedCard({ members }: { members: MembershipWithProfile[] }) {
  return (
    <div className="rounded-xl border border-[color:var(--a-border-cream)] bg-white/50 px-4 py-3 lg:px-5">
      <h3 className="border-b border-[color:var(--a-border-cream)] pb-2.5 text-[15px] font-semibold">
        Đã kết thúc ({members.length})
      </h3>
      <ul className="divide-y divide-[color:var(--a-border-cream)]">
        {members.map((m) => (
          <li
            key={m.id}
            className="flex flex-col gap-1 py-2 text-[14px] sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="font-medium">{m.full_name}</span>
            <span className="a-help tabular-nums">
              {formatDateTime(m.joined_at)} — {formatDateTime(m.ended_at)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Icon hộp lưu trữ (không có trong AdminIcon). */
function ArchiveIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={18}
      height={18}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="4" width="18" height="5" rx="1.5" />
      <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" />
      <path d="M10 13h4" />
    </svg>
  );
}
