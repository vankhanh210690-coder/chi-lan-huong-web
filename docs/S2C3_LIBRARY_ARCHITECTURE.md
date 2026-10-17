# S2C3.10 — Thư viện Học liệu (Architecture note)

**Ngày:** 2026-10-11  
**Phạm vi:** Codex S2C3.10 — redesign "Thư viện học liệu" theo mockup levienlanhuongk84.github.io + ảnh anh gửi.

## 1. Quyết định kiến trúc chính

### 1.1. Lessons mở rộng vs bảng riêng?

**Chọn:** **Bảng `learning_resources` + `learning_resource_variants` RIÊNG**. KHÔNG touch `public.lessons`.

**Lý do:**

1. **Hai concept khác nhau** — `lessons` là *assignable unit* (có `lesson_class_permissions` + `lesson_user_permissions` để cấp quyền, trigger `tg_validate_lcp`, RPC `grant_lesson_to_*`). `learning_resources` là *catalog tham khảo* mà cô Hương curate công khai (link ngoài, có thể nhiều ngôn ngữ, có thể dành cho giáo viên). Hai concept không nên lẫn.
2. **Bảo toàn hành vi lesson** — không đụng vào schema `lessons` → không rủi ro phá RLS/RPC đã nghiệm thu, không cần cập nhật 8 RPC lesson + 3 RLS policy + 4 wrapper client TypeScript.
3. **Cardinality** — 1 lesson = 1 `source_url` (đã CHECK constraint). 1 catalog resource = N URL (24 học liệu / 41 link ở website cô Hương, trung bình 1.7 URL/resource; nhiều bài có bản VI + bản song ngữ).
4. **Backward-compatible** — hiện chưa có lesson nào trong catalog. Khi cô Hương import catalog sang Supabase, có thể thêm `lessons.resource_id` nullable FK ở **migration riêng** (010) để link lesson với resource gốc. Migration 009 CHỈ tạo bảng catalog.

**KHÔNG chọn** nhồi 41 link vào `lessons.source_url` dạng JSON/CSV — vi phạm constraint HTTPS regex + mất khả năng filter theo variant/language.

### 1.2. Nhiều URL/ngôn ngữ per học liệu

Thiết kế **1:N** với bảng `learning_resource_variants`:

```
learning_resources (header: code, title, program, level, skill, audience, …)
       │
       └── 1:N → learning_resource_variants (resource_id, variant_code, language, source_url, display_label, display_order)
```

Mỗi variant đại diện cho một URL cụ thể (ví dụ `vi`, `bilingual`, `audio-sample`). UI render resource header + chọn variant khi học viên bấm "Mở học liệu".

Constraint:
- `UNIQUE (resource_id, variant_code)` → không trùng variant trong 1 resource.
- `source_url` dùng cùng regex HTTPS strict như `lessons.source_url` (tái dùng pattern).
- `display_order` INT default 0 để sort variants trong resource.
- `language` ENUM 3 giá trị (`vi`, `en`, `bilingual`) để UI icon/filter.

### 1.3. `resource_audience` ENUM

**Chọn tên:** `public.resource_audience` (prefix `resource_` để tránh collision với ENUM `audience` chung chung sau này).

**3 giá trị:**
- `student` — học viên xem được (default — bảo toàn hành vi tương đương lesson student visibility).
- `teacher` — chỉ giáo viên xem được (bản giáo án, giải, key).
- `both` — cả hai role đều xem được.

**Áp dụng:**
- `learning_resources.audience` NOT NULL DEFAULT `'student'` — bắt buộc trên mỗi resource.
- `lessons.audience` **KHÔNG thêm** ở migration 009 — giữ `lessons` nguyên vẹn. Mọi `lessons` cũ behave như trước. Nếu Codex muốn audience trên `lessons`, migration riêng sau.

### 1.4. RBAC cho `learning_resources`

**RLS SELECT policies:**

| Role | Thấy resource audience | Thấy variants |
|---|---|---|
| `admin` | all 3 (student, teacher, both) | all |
| `teacher` active | `teacher`, `both`, hoặc `student` (student bản vẫn mở — teacher cần xem để biết học viên của mình đang dùng gì) | all variants của resource mình xem được |
| `student` active | `student`, `both` CHỈ KHI resource có LCP/LUP active trỏ về → **vòng này KHÔNG có LCP/LUP cho resource**. Vậy student mặc định KHÔNG thấy learning_resources (chỉ thấy lessons như cũ). | — |
| `anon` | ❌ | ❌ |

**Lý do student mặc định không thấy `learning_resources` vòng này:**
Hiện `lesson_class_permissions` + `lesson_user_permissions` chỉ gắn với `lessons` (có `lesson_id` FK). Để student thấy `learning_resources`, cần hoặc là (a) 2 bảng permission mới cho resource (phức tạp), hoặc (b) tạo mapping `lessons.resource_id` + cấp quyền qua lesson rồi student truy cập variants qua lesson. **Phương án (b) hoãn sang migration 010 khi có nhu cầu thật.**

Vòng này — student KHÔNG đụng `learning_resources`. UI student vẫn render `lessons` qua flow cũ. UI `/student/lessons` chỉ hiển thị catalog header + stats (nếu Codex muốn), KHÔNG expose variants/URLs. Admin + teacher thì xem được catalog đầy đủ.

**RLS fail-closed:**
- Mặc định `GRANT SELECT ON learning_resources` cho `authenticated`, nhưng RLS policy chặn student khỏi row audience ≠ 'student'.
- `GRANT SELECT ON learning_resource_variants` kèm RLS JOIN với parent — nếu không SELECT được resource thì không SELECT được variants.
- `REVOKE ALL FROM anon`.
- Policy admin/teacher dùng helper `is_current_user_admin()`, `_require_active_lesson_manager()` đã có.

### 1.5. Không hard-code count

- UI tính stats từ query thực:
  - `COUNT(*) FROM learning_resources` → "Tổng số học liệu"
  - `COUNT(*) FROM learning_resources WHERE audience IN ('teacher','both')` → "Bản giáo viên"
  - `COUNT(*) FROM learning_resource_variants` → "Tổng link"
- Fixture S2C3.9 2 lesson với `program=NULL` tiếp tục render ở nhóm "Chưa phân loại" ở UI `/.../lessons` — tách biệt với catalog `learning_resources`.
- Mockup trên website cô Hương (24/11/41) KHÔNG hard-code vào UI code.

## 2. Danh sách component mới

- `components/library/library-hero.tsx` — logo + "Học liệu Tiếng Anh" title + optional "levienlanhuong.com" subtitle.
- `components/library/category-group.tsx` — group header + list card (LỚP HỌC / ÔN THI / GIÁO VIÊN).
- `components/library/category-card.tsx` — button-based card với `aria-current="page"` cho active state. Chevron icon trang trí có `aria-hidden`.
- `components/library/stats-bar.tsx` — 3 thẻ stats, mỗi thẻ có icon aria-hidden + text label aria-describedby.
- `components/library/library-shell.tsx` — layout wrapper: mobile 1 cột (hero → category groups → stats → sub-items), desktop 2 cột (sidebar category + content list).
- `components/library/subcategory-list.tsx` — sub items hiển thị dưới card active (ví dụ "CK1 · Tiếng Anh B1" dưới "Giáo viên").

**KHÔNG tạo** component wrapper div giả button. **KHÔNG** copy HTML/CSS/JS từ GitHub Pages.

## 3. Data flow

```
Page server component
  → getLibraryCategoriesForRole(role) [server function]
    → nếu role = admin|teacher: SELECT từ learning_resources (có audience filter)
    → nếu role = student: SELECT lessons group by program (như hiện tại — chỉ catalog meta, không expose source_url)
  → render <LibraryShell data={...} role={role}>
      <LibraryHero /> <CategoryGroup /> <StatsBar />
```

Role-aware behavior ở server, UI shared component.

## 4. Manifest tạm thời

Khi chưa import catalog cô Hương sang Supabase, UI /.../lessons vẫn hoạt động với lessons hiện có. Catalog manifest JSON (local, không mutation cloud) ở `scripts/catalog/manifest.sample.json` để dev + test:

```json
{
  "source": { "url": "https://levienlanhuongk84.github.io/#gv", "fetched_at": "DEFERRED", "note": "Chưa truy cập fetch tự động trong S2C3.10. Codex giao task riêng khi cần import." },
  "resources": []
}
```

Khi Codex approve import, chạy script `scripts/catalog/import.ts` để parse manifest → `COPY INTO learning_resources + learning_resource_variants` (vẫn phải Codex approve trước mỗi apply).

## 5. Scope ảnh hưởng migration 001-008

- `lessons`, `lesson_class_permissions`, `lesson_user_permissions`, `profiles`, `classes`, `class_memberships` — **KHÔNG thay đổi schema**, **KHÔNG thay đổi RLS policy cũ**, **KHÔNG thay đổi trigger/grants**.
- Chỉ **thêm mới** 1 ENUM + 2 bảng + policies + grants + 1 index phục vụ catalog.
- Migration 008 SHA giữ nguyên.

## 6. Dependencies

- Không thêm thư viện UI mới. Dùng Tailwind + existing `components/ui/*` (Button, Card, StatusBadge, EmptyState).
- Logo brand: dùng asset có sẵn `public/brand/logo.png`.
- Không gradient CSS phức tạp — dùng Tailwind `bg-gradient-to-br from-brand-navy via-brand-navy-dark to-brand-navy-tint` (tokens có trong `app/globals.css`).

## 7. Accessibility

- Tất cả card là `<button>` hoặc `<Link>` semantic — không `<div onClick>`.
- Active state: `aria-current="page"` + viền + nền + số vàng (combo 3 cue, không chỉ màu).
- Stats numbers có `aria-label` ("Tổng 24 học liệu" thay vì chỉ "24").
- Icon trang trí (chevron, ngôi sao) có `aria-hidden="true"`.
- `prefers-reduced-motion`: giảm animation gradient background + transition.
- Focus ring: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]`.
- Semantic HTML: `<section>` cho mỗi group, `<nav aria-label="Danh mục học liệu">` cho navigation.
- Keyboard: Tab chuyển card, Enter/Space activate.

## 8. Responsive breakpoints

| Breakpoint | Layout |
|---|---|
| Mobile ≤ `sm:` (640px) | 1 cột; stack: hero → groups → stats → footer |
| Tablet `sm:` – `lg:` (640-1024px) | 1 cột lớn hơn; stats row grid 3 |
| Desktop `lg:` (1024px+) | 2 cột `grid-cols-[320px_1fr]`: left sidebar category + right content |

Touch target ≥ 44×44px cho mọi element tương tác (card height min-h-[64px] trên mobile).

## 9. Tests

| File | Case |
|---|---|
| `tests/migration-009-static.test.ts` | 15+ case: ENUM định nghĩa, bảng tạo đúng constraint, RLS policy có cho mọi role, variants FK cascade, không có DROP TABLE lessons, SHA 008 nguyên vẹn |
| `tests/s2c3-library-ui.test.ts` | 12+ case: aria-current, không nested button, stats tính từ data (mock), card có href, external link rel/target an toàn |
| `tests/s2c3-catalog-manifest.test.ts` | 8+ case: schema validator reject manifest sai format, variant URL phải HTTPS, audience phải trong enum, duplicate code reject |

Mục tiêu tổng: **≥ 1085 test PASS** (hiện 1065 + ~35 case mới).

## 10. Scope KHÔNG làm vòng này

- ❌ Apply migration 009 (chờ Codex nghiệm thu + task riêng).
- ❌ Import catalog cô Hương từ GitHub Pages (DEFERRED — Codex giao riêng).
- ❌ Thêm `lessons.resource_id` FK (migration 010 nếu cần).
- ❌ Thêm RPC catalog admin (list_catalog_programs, create_resource, …) — chưa cần vì chưa có mutation UI.
- ❌ Writing/AI module.
- ❌ Commit/push/deploy.

## 11. Trade-off

| Chọn | Pros | Cons |
|---|---|---|
| Bảng riêng `learning_resources` + variants | Clean separation, 1:N URL, scale tốt, không touch lessons | 2 bảng + 1 ENUM mới, phức tạp hơn, student KHÔNG thấy catalog trừ khi link qua lessons sau |
| **(Rejected)** mở rộng `lessons.audience` + variants JSON | Ít migration | Vi phạm constraint HTTPS regex khi lưu nhiều URL JSON, mất khả năng filter variant |
| **(Rejected)** mở rộng `lessons.audience` + `lesson_variants` child table | Giữ 1 concept lesson | Lessons hiện có LCP/LUP phức tạp; thêm variants kéo theo variant permission; over-engineer |

→ **Chọn bảng riêng** là tối ưu cho scope + extensibility.
