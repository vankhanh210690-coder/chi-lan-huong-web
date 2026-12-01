import type { Metadata } from "next";

import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { StudentLessonCardV2 } from "@/components/lessons/student-lesson-card-v2";
import { LessonsFilterBar } from "@/components/lessons/lessons-filter-bar";
import { LessonKindChipStrip } from "@/components/lessons/lesson-kind-chip-strip";
import { LessonsPagination } from "@/components/lessons/pagination";
import { CategoryChip } from "@/components/library/category-chip";
import { CategoryChipStrip } from "@/components/library/category-chip-strip";
import { LibraryHeroCompact } from "@/components/library/library-hero-compact";
import {
  getLessonListForStudent,
  LessonQueryError,
  normalizeLessonFilter,
} from "@/lib/lessons/queries";
import { buildCategoryHref } from "@/lib/library/href";
import { getLibraryViewForCurrentUser, type LibraryGroup } from "@/lib/library/queries";

export const metadata: Metadata = {
  title: "Thư viện bài giảng",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{
    skill?: string;
    search?: string;
    page?: string;
    page_size?: string;
    category?: string;
    kind?: string;
  }>;
}

/**
 * Student `/student/lessons` — redesign S2C3.11.
 *
 * Thay đổi so với vòng S2C3.10:
 *  - Bỏ shell 2-cột (sidebar + content) → tránh "2 sidebar cạnh
 *    tranh" với dashboard rail trên desktop.
 *  - Dùng hero banner full-width (`LibraryHeroCompact`) + chip strip ngang
 *    (`CategoryChipStrip` + `CategoryChip`) + grid lessons full-width.
 *  - Lesson card nâng cấp `StudentLessonCardV2` — program eyebrow + title
 *    bold + skill badge màu riêng + nút "Mở bài giảng" rõ ràng.
 *  - Nhóm giáo viên KHÔNG hiển thị cho student (brief: "Student chỉ thấy
 *    nội dung được cấp quyền; không thêm nhóm giáo viên cho student để
 *    giống ảnh").
 *
 * Nghiệp vụ GIỮ NGUYÊN:
 *  - `getLessonListForStudent` (RLS student scope) + `getLibraryViewForCurrentUser`
 *  - Discriminated union category filter + URL token `__null__` / `p:<value>`
 *  - `LessonsFilterBar` variant="student" + `LessonsPagination` giữ URL state
 *  - Count theo dữ liệu có quyền xem (không hard-code từ mockup)
 *  - Student không đọc `learning_resources` (vẫn fail-closed theo mig 009)
 */
export default async function StudentLessonsPage({ searchParams }: PageProps) {
  const sp = await searchParams;

  const filter = normalizeLessonFilter({
    // Học viên không có status filter — RLS mặc định lọc active.
    skill: sp.skill,
    search: sp.search,
    page: sp.page,
    page_size: sp.page_size,
    category: sp.category,
    kind: sp.kind,
  });

  let page;
  let loadError: { kind: string; message: string } | null = null;
  try {
    page = await getLessonListForStudent(filter);
  } catch (err) {
    if (err instanceof LessonQueryError) {
      loadError = { kind: err.kind, message: err.message };
    } else {
      loadError = { kind: "error", message: "Không tải được thư viện bài giảng." };
    }
    page = { items: [], total: 0, page: filter.page, pageSize: filter.pageSize, totalPages: 0 };
  }

  const library = await getLibraryViewForCurrentUser();

  // Student scope: hiển thị 3 nhóm chính (Lớp học / Ôn thi / Chưa phân loại).
  // Nhóm "giao-vien" dành cho teacher/admin → ẩn ở student (contract RLS +
  // không copy ảnh gh-pages mà expose nhóm teacher cho học viên).
  const studentGroupOrder: LibraryGroup[] = ["lop-hoc", "on-thi", "khac"];
  const groupLabels: Record<LibraryGroup, string> = {
    "lop-hoc": "Lớp học",
    "on-thi": "Ôn thi",
    "giao-vien": "Giáo viên",
    khac: "Chưa phân loại",
  };
  const categoriesByGroup = new Map<LibraryGroup, typeof library.categories>();
  for (const cat of library.categories) {
    if (!studentGroupOrder.includes(cat.group)) continue;
    const arr = categoriesByGroup.get(cat.group) ?? [];
    arr.push(cat);
    categoriesByGroup.set(cat.group, arr);
  }

  let runningIndex = 0;

  return (
    <div className="flex flex-col gap-5">
      <LibraryHeroCompact totalBadge={library.stats.total_resources} />

      {studentGroupOrder.some((g) => (categoriesByGroup.get(g)?.length ?? 0) > 0) && (
        <div className="flex flex-col gap-4">
          {studentGroupOrder.map((g) => {
            const items = categoriesByGroup.get(g);
            if (!items || items.length === 0) return null;
            return (
              <CategoryChipStrip key={g} label={groupLabels[g]}>
                {items.map((cat) => {
                  runningIndex += 1;
                  return (
                    <CategoryChip
                      key={cat.code}
                      index={runningIndex}
                      title={cat.display_name}
                      count={cat.count}
                      href={buildCategoryHref("/student/lessons", cat.code, {
                        skill: sp.skill,
                        search: sp.search,
                        page_size: sp.page_size,
                      })}
                      active={sp.category === cat.code}
                    />
                  );
                })}
              </CategoryChipStrip>
            );
          })}
        </div>
      )}

      <section aria-label="Bài giảng" className="flex flex-col gap-4">
        <LessonsFilterBar
          basePath="/student/lessons"
          variant="student"
          defaultSkill={filter.skill}
          defaultSearch={filter.search}
        />
        <LessonKindChipStrip
          basePath="/student/lessons"
          current={filter.kind}
          queryToPreserve={{
            skill: sp.skill,
            search: sp.search,
            category: sp.category,
            page_size: sp.page_size,
          }}
        />

        {loadError && (
          <Alert
            tone={loadError.kind === "denied" ? "warning" : "danger"}
            title="Không tải được thư viện"
          >
            <p>{loadError.message}</p>
          </Alert>
        )}

        {!loadError && page.items.length === 0 && (
          <EmptyState
            title="Em chưa được cấp bài giảng nào"
            description="Liên hệ giáo viên để được cấp quyền xem bài giảng."
          />
        )}

        {!loadError && page.items.length > 0 && (
          <>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {page.items.map((lesson) => (
                <li key={lesson.id} className="list-none">
                  <StudentLessonCardV2
                    lesson={lesson}
                    detailHref={`/student/lessons/${lesson.id}`}
                  />
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between text-[14px] text-[color:var(--color-text-muted)]">
              <span>
                Tổng:{" "}
                <strong className="text-[color:var(--color-text-primary)]">{page.total}</strong> bài
              </span>
              <LessonsPagination
                page={page.page}
                totalPages={page.totalPages}
                basePath="/student/lessons"
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
