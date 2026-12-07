import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminNotice, AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { InfoBar, PanelHead } from "@/components/shell/v3-ui";
import { labelLessonSkill, skillAccent } from "@/components/lessons/format";
import { OpenLessonButton } from "@/components/lessons/open-lesson-button";
import { getSessionContext } from "@/lib/auth/session-context";
import {
  getLessonDetailForManagement,
  getLessonListForStudent,
  LessonQueryError,
} from "@/lib/lessons/queries";
import type { LessonForStudent } from "@/lib/lessons/types";

import { recordLessonViewAction } from "../actions";

export const metadata: Metadata = {
  title: "Bài giảng",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ lessonId: string }>;
}

/**
 * Chi tiết bài giảng cho học viên.
 *
 * Bảo mật:
 *  - Student path: dùng `getLessonListForStudent` (RLS filter) + `recordLessonViewAction`
 *    (ghi audit lượt xem trước khi trả source_url).
 *  - Admin preview path (S2C3.12): nếu actual role = admin (đang preview không
 *    gian học viên), dùng `getLessonDetailForManagement` để lấy source_url
 *    trực tiếp + render link mở tab mới KHÔNG ghi audit. Admin thấy cảnh báo
 *    rõ "chế độ admin — không ghi lượt xem".
 *
 * Giao diện V3: tiêu đề + breadcrumb trên nền lụa tím; desktop (lg) 2 cột —
 * panel kem "Thông tin bài giảng" bên trái, panel "Mở bài giảng" (nút mật
 * ong) bên phải; mobile xếp chồng, panel mở bài lên trước. Ghi chú về đường
 * dẫn ở dải mờ cuối trang (admin preview: dải vàng).
 */
async function findLessonForStudent(lessonId: string): Promise<LessonForStudent | null> {
  let page = 1;
  const pageSize = 50;
  for (let i = 0; i < 10; i += 1) {
    try {
      const result = await getLessonListForStudent({
        status: "all",
        skill: "all",
        search: "",
        page,
        pageSize,
        category: { kind: "none" },
        kind: "all",
      });
      const found = result.items.find((l) => l.id === lessonId);
      if (found) return found;
      if (result.page >= result.totalPages) return null;
      page += 1;
    } catch (err) {
      if (err instanceof LessonQueryError && err.kind === "denied") return null;
      throw err;
    }
  }
  return null;
}

export default async function StudentLessonDetailPage({ params }: PageProps) {
  const { lessonId } = await params;
  const session = await getSessionContext();
  const actualRole = session.status === "active" ? session.role : null;
  const isAdminPreview = actualRole === "admin";

  // Fetch lesson:
  //  - Student: qua getLessonListForStudent (RLS filter + không có source_url)
  //  - Admin preview: qua getLessonDetailForManagement (RPC manager, có source_url)
  let lesson: LessonForStudent | null = null;
  let adminSourceUrl: string | null = null;
  let adminTitle: string | null = null;

  if (isAdminPreview) {
    const row = await getLessonDetailForManagement(lessonId);
    if (!row) notFound();
    adminSourceUrl = row.source_url;
    adminTitle = row.title;
    // Map management row sang shape LessonForStudent để render card thông tin.
    lesson = {
      id: row.id,
      title: row.title,
      description: row.description,
      program: row.program,
      level: row.level,
      skill: row.skill,
      topic: row.topic,
      is_public_warning: row.is_public_warning,
      created_at: row.created_at,
    };
  } else {
    lesson = await findLessonForStudent(lessonId);
    if (!lesson) notFound();
  }

  const accent = skillAccent(lesson.skill);

  return (
    <>
      <AdminPageHeader
        breadcrumb={
          <>
            <Link href="/student/lessons" className="a-link--on-plum">
              Bài giảng
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Chi tiết</span>
          </>
        }
        title={lesson.title}
        description={labelLessonSkill(lesson.skill)}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6">
        <section
          className="a-panel a-panel--pad order-2 lg:order-1"
          aria-labelledby="lesson-info-title"
        >
          <div id="lesson-info-title">
            <PanelHead icon="book">Thông tin bài giảng</PanelHead>
          </div>
          <div className="flex flex-wrap gap-2">
            <span
              className="a-pill"
              style={{ backgroundColor: accent.bg, color: accent.text }}
              aria-label={`Kỹ năng ${labelLessonSkill(lesson.skill)}`}
            >
              {labelLessonSkill(lesson.skill)}
            </span>
            {lesson.level && <span className="a-pill">{lesson.level}</span>}
            {lesson.program && <span className="a-pill">{lesson.program}</span>}
            {lesson.topic && <span className="a-pill">{lesson.topic}</span>}
          </div>

          {lesson.description ? (
            <div className="mt-5">
              <h3 className="a-label">Mô tả</h3>
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
                {lesson.description}
              </p>
            </div>
          ) : (
            <p className="a-muted mt-5 text-[15px]">Bài giảng chưa có mô tả.</p>
          )}
        </section>

        <section
          className="a-panel a-panel--pad order-1 lg:sticky lg:top-6 lg:order-2"
          aria-labelledby="lesson-open-title"
        >
          <div id="lesson-open-title">
            <PanelHead icon="link">Mở bài giảng</PanelHead>
          </div>
          <p className="a-muted -mt-1 mb-4 text-[14px] leading-relaxed">
            {isAdminPreview
              ? "Chế độ xem admin — URL mở trực tiếp, không ghi audit lượt xem."
              : "Nhấn nút bên dưới để mở bài giảng ở tab mới. Hệ thống sẽ ghi nhận lượt xem."}
          </p>
          {isAdminPreview && adminSourceUrl ? (
            <AdminOpenLessonLink
              sourceUrl={adminSourceUrl}
              title={adminTitle ?? lesson.title}
              isPublicWarning={lesson.is_public_warning}
            />
          ) : (
            <OpenLessonButton
              isPublicWarning={lesson.is_public_warning}
              lessonId={lesson.id}
              action={recordLessonViewAction}
            />
          )}
        </section>
      </div>

      <div className="mt-6">
        {isAdminPreview ? (
          <AdminNotice icon="alert">
            <span className="font-semibold">Đang xem với quyền quản trị.</span> Admin bypass audit
            trail để kiểm tra giao diện. Học viên thật mở bài sẽ ghi lượt xem đầy đủ.
          </AdminNotice>
        ) : (
          <InfoBar>
            Đường dẫn bài giảng chỉ được cung cấp sau khi hệ thống xác nhận quyền truy cập và ghi
            nhận lượt xem.
          </InfoBar>
        )}
      </div>
    </>
  );
}

/**
 * Render link trực tiếp cho admin preview — không gọi server action
 * `record_lesson_view` (RPC đó chỉ cho student). Admin đã có source_url từ
 * `getLessonDetailForManagement` (RLS allow admin).
 */
function AdminOpenLessonLink({
  sourceUrl,
  title,
  isPublicWarning,
}: {
  sourceUrl: string;
  title: string;
  isPublicWarning: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <a
        href={sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="a-btn a-btn--primary a-btn--lg a-btn--block whitespace-normal! py-2 text-center"
      >
        <span>Mở bài giảng ({title}) ↗</span>
      </a>
      {isPublicWarning && <p className="a-muted text-[13px]">Bài giảng là link công khai.</p>}
      <p className="a-muted text-[12px]">
        URL: <span className="break-all">{sourceUrl}</span>
      </p>
    </div>
  );
}
