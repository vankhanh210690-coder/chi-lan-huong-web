import { notFound } from "next/navigation";

import { StudentLessonCardV2 } from "@/components/lessons/student-lesson-card-v2";
import { CategoryCard } from "@/components/library/category-card";
import { CategoryChip } from "@/components/library/category-chip";
import { CategoryChipStrip } from "@/components/library/category-chip-strip";
import { CategoryGroup } from "@/components/library/category-group";
import { LibraryHero } from "@/components/library/library-hero";
import { LibraryHeroCompact } from "@/components/library/library-hero-compact";
import { LibraryShell } from "@/components/library/library-shell";
import { StatsBar } from "@/components/library/stats-bar";
import type { LessonForStudent } from "@/lib/lessons/types";
import type { LibraryCategory, LibraryGroup } from "@/lib/library/queries";

/**
 * DEV-ONLY preview route — chụp screenshot cho các vòng redesign.
 *
 * Fail-closed trong production.
 *
 * Vòng S2C3.10: shared `LibraryShell` cho 3 role (admin/teacher/student)
 *   — vẫn giữ cho admin + teacher.
 * Vòng S2C3.11: student redesign (hero compact + chip strip + lesson grid)
 *   — render qua `LibraryHeroCompact` + `CategoryChipStrip` + `StudentLessonCardV2`
 *   khi role=student.
 */

interface PageProps {
  params: Promise<{ role: string }>;
}

const groupLabels: Record<LibraryGroup, string> = {
  "lop-hoc": "Lớp học",
  "on-thi": "Ôn thi",
  "giao-vien": "Giáo viên",
  khac: "Chưa phân loại",
};

const FIXTURE_CATEGORIES: LibraryCategory[] = [
  { code: "p:CK1", display_name: "CK1", group: "lop-hoc", count: 9 },
  { code: "p:CH", display_name: "CH", group: "lop-hoc", count: 5 },
  { code: "p:Life Pre-Int", display_name: "Life Pre-Int", group: "lop-hoc", count: 3 },
  { code: "p:VSTEP", display_name: "VSTEP", group: "on-thi", count: 2 },
  { code: "p:IELTS", display_name: "IELTS", group: "on-thi", count: 2 },
  { code: "p:Giáo viên", display_name: "Giáo viên", group: "giao-vien", count: 1 },
  { code: "__null__", display_name: "Chưa phân loại", group: "khac", count: 2 },
];

const FIXTURE_LESSONS: LessonForStudent[] = [
  {
    id: "fx-01",
    title: "Writing Task 2 — Mô tả xu hướng kinh tế",
    description:
      "Luyện dạng essay dạng xu hướng (trend). Dàn ý mẫu + câu chuyển rõ ràng cho band 6.5+.",
    program: "CK1",
    level: "B1",
    skill: "writing",
    topic: "Essay — Trend",
    is_public_warning: false,
    created_at: "2026-09-20T08:00:00Z",
  },
  {
    id: "fx-02",
    title: "Reading — Chủ đề giáo dục toàn cầu",
    description: "Luyện đọc hiểu bài báo chủ đề giáo dục; chú ý từ nối + tóm tắt luận điểm chính.",
    program: "CK1",
    level: "B1",
    skill: "reading",
    topic: "Education",
    is_public_warning: false,
    created_at: "2026-09-18T08:00:00Z",
  },
  {
    id: "fx-03",
    title: "Listening — Phỏng vấn ứng viên du học",
    description: "Nghe hội thoại hai người; phân biệt ý kiến thực và dự đoán.",
    program: "VSTEP",
    level: "B2",
    skill: "listening",
    topic: "Interview",
    is_public_warning: true,
    created_at: "2026-09-15T08:00:00Z",
  },
  {
    id: "fx-04",
    title: "Vocabulary — Chủ đề công nghệ",
    description: "60 từ cốt lõi + 20 collocation thường gặp trong bài writing/essay.",
    program: "Life Pre-Int",
    level: "A2",
    skill: "vocabulary",
    topic: "Technology",
    is_public_warning: false,
    created_at: "2026-09-10T08:00:00Z",
  },
  {
    id: "fx-05",
    title: "Grammar — Mệnh đề quan hệ rút gọn",
    description: "Khi nào rút gọn, khi nào giữ. Bài tập có đáp án chi tiết.",
    program: "CK1",
    level: "B1",
    skill: "grammar",
    topic: "Relative clauses",
    is_public_warning: false,
    created_at: "2026-09-08T08:00:00Z",
  },
  {
    id: "fx-06",
    title: "Writing — Email trang trọng",
    description: "Cấu trúc email formal + 10 câu mẫu dùng được trong VSTEP writing part 1.",
    program: "VSTEP",
    level: "B2",
    skill: "writing",
    topic: "Formal email",
    is_public_warning: false,
    created_at: "2026-09-01T08:00:00Z",
  },
];

export default async function LibraryPreviewPage({ params }: PageProps) {
  if (process.env.NODE_ENV === "production") notFound();
  const { role } = await params;
  if (!["admin", "teacher", "student"].includes(role)) notFound();

  const basePath = `/${role}/lessons`;
  const activeCode = "p:CK1";

  const categoriesByGroup = new Map<LibraryGroup, LibraryCategory[]>();
  for (const cat of FIXTURE_CATEGORIES) {
    const arr = categoriesByGroup.get(cat.group) ?? [];
    arr.push(cat);
    categoriesByGroup.set(cat.group, arr);
  }

  const stats = {
    total_resources: 24,
    teacher_only: role === "student" ? 0 : 1,
    total_links: 18,
  };

  // === Student v2 (S2C3.11 redesign) ===
  if (role === "student") {
    // Student scope: ẩn nhóm giáo viên khỏi chip strip (brief: không copy
    // ảnh gh-pages mà expose nhóm teacher cho học viên).
    const studentOrder: LibraryGroup[] = ["lop-hoc", "on-thi", "khac"];
    let runningIndex = 0;
    return (
      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        <div className="mb-4 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>DEV PREVIEW · role = student (S2C3.11)</strong> — Fixture data; không gọi
          Supabase. Dùng để chụp ảnh v2 source.
        </div>

        <div className="flex flex-col gap-5">
          <LibraryHeroCompact totalBadge={stats.total_resources} />

          <div className="flex flex-col gap-4">
            {studentOrder.map((g) => {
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
                        href={`${basePath}?category=${encodeURIComponent(cat.code)}`}
                        active={cat.code === activeCode}
                      />
                    );
                  })}
                </CategoryChipStrip>
              );
            })}
          </div>

          <section aria-label="Bài giảng" className="flex flex-col gap-4">
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {FIXTURE_LESSONS.map((lesson) => (
                <li key={lesson.id} className="list-none">
                  <StudentLessonCardV2 lesson={lesson} detailHref={`${basePath}/${lesson.id}`} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    );
  }

  // === Admin / Teacher — giữ shared library shell cũ (S2C3.10) ===
  let runningIndex = 0;
  return (
    <main className="mx-auto max-w-7xl p-6">
      <div className="mb-4 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
        <strong>DEV PREVIEW · role = {role}</strong> — Fixture data; không gọi Supabase. Dùng để
        chụp ảnh v2 source.
      </div>
      <LibraryShell
        hero={<LibraryHero />}
        categories={
          <>
            {(["lop-hoc", "on-thi", "giao-vien", "khac"] as LibraryGroup[]).map((g) => {
              const items = categoriesByGroup.get(g);
              if (!items || items.length === 0) return null;
              return (
                <CategoryGroup key={g} label={groupLabels[g]}>
                  {items.map((cat) => {
                    runningIndex += 1;
                    return (
                      <CategoryCard
                        key={cat.code}
                        index={runningIndex}
                        title={cat.display_name}
                        count={cat.count}
                        href={`${basePath}?category=${encodeURIComponent(cat.code)}`}
                        active={cat.code === activeCode}
                      />
                    );
                  })}
                </CategoryGroup>
              );
            })}
          </>
        }
        stats={
          <StatsBar
            totalResources={stats.total_resources}
            teacherOnly={stats.teacher_only}
            totalLinks={stats.total_links}
          />
        }
      />
    </main>
  );
}
