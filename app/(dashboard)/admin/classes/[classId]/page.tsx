import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminNotice, AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon } from "@/components/shell/admin-icons";
import { getClassById, listMembershipsOfClass } from "@/lib/classes/queries";
import { formatDateTime } from "@/lib/classes/format";
import { ClassDetailPanel, parseClassDetailTab } from "../_components/class-detail-panel";

export const metadata: Metadata = {
  title: "Chi tiết lớp",
  robots: { index: false, follow: false },
};

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

interface PageProps {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ updated?: string; tab?: string }>;
}

export default async function ClassDetailPage({ params, searchParams }: PageProps) {
  const { classId } = await params;
  const { updated, tab: rawTab } = await searchParams;

  if (!UUID_RE.test(classId)) notFound();

  const [cls, memberships] = await Promise.all([
    getClassById(classId),
    listMembershipsOfClass(classId),
  ]);

  if (!cls) notFound();

  const tab = parseClassDetailTab(rawTab);
  const isActive = cls.status === "active";
  const base = `/admin/classes/${cls.id}`;

  return (
    <>
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/admin/classes">Lớp</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{cls.name}</span>
          </>
        }
        title={cls.name}
        description={
          <>
            Tạo lúc <span className="tabular-nums">{formatDateTime(cls.created_at)}</span> · Cập
            nhật <span className="tabular-nums">{formatDateTime(cls.updated_at)}</span>
          </>
        }
        actions={
          <Link href="/admin/classes" className="a-btn a-btn--on-plum">
            <AdminIcon name="chevron-left" size={18} />
            Danh sách lớp
          </Link>
        }
        notice={
          updated === "1" || !isActive ? (
            <div className="flex flex-col items-start gap-2">
              {updated === "1" && (
                <AdminNotice icon="info" inline>
                  Đã lưu thay đổi — thông tin lớp đã được cập nhật.
                </AdminNotice>
              )}
              {!isActive && (
                <AdminNotice icon="info" inline>
                  Lớp đã được lưu trữ: không thể thêm hoặc thay đổi phân công. Nếu cần khôi phục,
                  hãy tạo lớp mới hoặc liên hệ đội kỹ thuật.
                </AdminNotice>
              )}
            </div>
          ) : undefined
        }
      />

      <ClassDetailPanel
        cls={cls}
        memberships={memberships}
        tab={tab}
        showHeading={false}
        tabHrefs={{
          info: base,
          teachers: `${base}?tab=teachers`,
          students: `${base}?tab=students`,
        }}
      />
    </>
  );
}
