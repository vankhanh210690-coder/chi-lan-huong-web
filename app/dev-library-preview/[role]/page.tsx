import { notFound } from "next/navigation";

import { CategoryCard } from "@/components/library/category-card";
import { CategoryGroup } from "@/components/library/category-group";
import { LibraryHero } from "@/components/library/library-hero";
import { LibraryShell } from "@/components/library/library-shell";
import { StatsBar } from "@/components/library/stats-bar";
import type { LibraryCategory, LibraryGroup } from "@/lib/library/queries";

/**
 * DEV-ONLY preview route (S2C3.10 vòng 2) — chụp screenshot v2 source
 * mà không cần Supabase session. Fail-closed trong production.
 *
 * Mount tạm cho vòng 2 QA (Codex yêu cầu screenshot từ v2 source local),
 * KHÔNG được bundle vào production build.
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
  let runningIndex = 0;

  const stats = {
    total_resources: 24,
    teacher_only: role === "student" ? 0 : 1,
    total_links: 18,
  };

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
