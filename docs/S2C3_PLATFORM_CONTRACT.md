# S2C3 Platform Contract — data-access layer cho phiên UI

**Ngày:** 2026-09-28 (v2 — Codex vòng 2 nghiệm thu).
**Branch:** `feat/s2c3-platform` (worktree `chi-lan-huong-web-platform`).
**Base commit:** `e01800a8a7284fa0d662b4115bd40d877b59dbff` (S2C2 vòng 4).
**Sprint sau:** S2C3 UI trên `feat/s2c3-ui-design`.

Tài liệu này là **single source of truth** về kiểu dữ liệu, chữ ký hàm, quy tắc quyền và cách xử lý lỗi mà phiên UI cần tuân thủ. Phiên UI không được đoán kiểu — mọi thay đổi contract phải được Codex duyệt và thực hiện tại phiên platform trước.

## 0. Nguyên tắc bảo mật quan trọng (Codex vòng 2 mục I)

**RLS bảo vệ HÀNG, application guard bảo vệ CỘT/LUỒNG.**

- RLS `lessons_select_student_via_permission` cho student SELECT hàng `lessons` khi có LUP/LCP active. **Không** giới hạn cột — nếu SELECT trả `source_url`, student sẽ nhận URL. Điều đó phá vỡ hợp đồng "student chỉ nhận URL qua `record_lesson_view` (sau khi audit ghi)".
- Vì vậy MỌI query exported trả `LessonRow`/`source_url` bắt buộc chạy `requireManagerSession()` (nội bộ `queries.ts`) TRƯỚC khi tạo Supabase client và trước mọi SELECT.
- Manager guard = session `status === "active"` AND `role ∈ {admin, teacher}`. Anonymous / missing-profile / inactive / invalid-role / active-student đều bị chặn với `LessonQueryError.kind === "denied"`.
- Guard chỉ đọc session context, KHÔNG vượt RLS. Sau khi qua guard, RLS vẫn quyết định hàng nào management role được xem (admin thấy tất cả, teacher thấy lesson mình tạo).
- **`record_lesson_view` là đường DUY NHẤT cấp `source_url` cho student.**

---

## 1. Kiến trúc luồng dữ liệu

```
UI (server/client component)
    │  import từ @/lib/lessons/*
    ▼
Server action (UI session tạo)
    │  "use server"
    │  requireRole(...) từ @/lib/auth/require-session
    │  validate FormData/JSON
    │  gọi wrapper trong lib/lessons/rpc.ts
    │  revalidatePath() sau mutation
    ▼
lib/lessons/rpc.ts  (platform tạo — pure server-only, không "use server")
    │  createSupabaseServerClient() — session cookie user
    ▼
Supabase RPC (SECURITY DEFINER) — 8 hàm public
    │  helper _require_* + validation + audit
    ▼
PostgreSQL / Supabase dev
```

**Nguyên tắc bất di bất dịch:**

- Đường ghi DUY NHẤT là 8 RPC. Client không được `.from(<lesson_table>).insert/update/delete/upsert` (guardrail test `tests/s2c3-no-direct-lesson-writes.test.ts` sẽ fail nếu vi phạm).
- KHÔNG service-role / admin client trong module bài giảng.
- KHÔNG nhận `actor_id`, `created_by`, `granted_by`, `updated_at`, `archived_at` từ client. Server tự set qua `auth.uid()` và `now()`.
- `source_url` KHÔNG bao giờ nằm trong list học viên. Học viên chỉ nhận URL qua `record_lesson_view` sau khi audit ghi thành công.

---

## 2. Types export từ `@/lib/lessons/types`

### 2.1. Enum + literal

```typescript
type LessonSkill = "writing" | "vocabulary" | "grammar" | "listening" | "reading";
type LessonSourceType = "external_link";
type LessonStatus = "active" | "archived";
```

### 2.2. Row shape

| Type | Vai trò UI | Trường có `source_url`? |
|---|---|---|
| `LessonRow` | Full row admin/teacher management | Có |
| `LessonListItem` | Danh sách admin/teacher (extends `LessonRow` + 2 counts) | Có |
| `LessonForStudent` | Danh sách học viên (rút gọn) | **KHÔNG** |
| `LessonClassPermissionRow` | Bảng LCP của 1 bài giảng | N/A |
| `LessonUserPermissionRow` | Bảng LUP của 1 bài giảng | N/A |
| `LessonViewResult` | Kết quả RPC record_lesson_view (chứa URL) | Có |

**Trường KHÔNG bao gồm trong contract vòng 1** (vì RLS không đảm bảo mọi role SELECT được profile/class người khác):

- `creator_name`, `grantor_name`, `student_name`, `class_code`, `class_name`, `active_student_count`, `student_is_active`.

UI muốn hiển thị tên/nhãn → chọn 1 trong 3 cách:

1. Admin dashboard: admin RLS bypass profiles/classes → tự join thêm phía trên (không đi qua platform layer).
2. Teacher: lesson do teacher tạo → creator là chính teacher → hiển thị "Tôi" hoặc `session.fullName`.
3. Vòng sau: Codex có thể duyệt RPC đọc riêng (ví dụ `get_lesson_class_permissions_with_class_meta`) — không tự tạo migration ở vòng platform này.

### 2.3. `LessonActionState` + `LessonActionKind`

UI switch theo `kind` — KHÔNG parse `message` để phân loại:

```typescript
type LessonActionKind =
  | "success"           // thao tác thành công
  | "validation_error"  // dữ liệu input sai (title/slug/URL/patch/…)
  | "denied"            // 42501, không đủ quyền, không active, không phụ trách
  | "conflict"          // 55P03 optimistic conflict — reload
  | "not_found"         // P0002/23503 — item không tồn tại hoặc archived
  | "error";            // GENERIC — không phân loại được, có thể retry
```

```typescript
interface LessonActionState {
  ok: boolean;
  kind: LessonActionKind;
  message?: string;                                     // tiếng Việt an toàn, không lộ SQL
  fieldErrors?: Partial<Record<LessonFieldName, string>>;
  createdId?: string;
  newUpdatedAt?: string;                                // TIMESTAMPTZ mới sau update_lesson
  viewResult?: LessonViewResult;
}
```

`LessonFieldName` — tên trường form UI có thể set fieldError:

```
title | slug | description | program | level | skill | topic | order_no |
source_url | is_public_warning | lesson_id | class_id | student_id |
expected_updated_at | patch
```

### 2.4. Constants (mirror server-side)

- `LESSON_TITLE_MAX = 200`
- `LESSON_SLUG_MAX = 120`
- `LESSON_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/`
- `LESSON_DESCRIPTION_MAX = 4000`
- `LESSON_SOURCE_URL_MIN = 12`
- `LESSON_SOURCE_URL_MAX = 2048`
- `LESSON_SKILLS = ["writing","vocabulary","grammar","listening","reading"]`
- `LESSON_STATUSES = ["active","archived"]`
- `DEFAULT_PAGE_SIZE = 20`
- `MAX_PAGE_SIZE = 50`
- `MAX_SEARCH_LEN = 100`

UI dùng để validate sớm — server-side vẫn RAISE nếu lệch.

---

## 3. API `@/lib/lessons/rpc` — 8 wrapper

Tất cả trả `RpcResult<T>` = `{ ok: true, kind: "success", data }` hoặc `{ ok: false, kind, message, fieldErrors? }`.

| Wrapper | Signature |
|---|---|
| `callCreateLesson(input: CreateLessonInput)` | `→ Promise<RpcResult<string>>` (id lesson) |
| `callUpdateLesson(lessonId, expectedUpdatedAt, patch)` | `→ Promise<RpcResult<string>>` (updated_at mới, dùng cho lần update kế) |
| `callArchiveLesson(lessonId)` | `→ Promise<RpcResult<string>>` (id lesson, idempotent) |
| `callGrantLessonToClass(lessonId, classId)` | `→ Promise<RpcResult<string>>` (id LCP) |
| `callRevokeLessonFromClass(lessonId, classId)` | `→ Promise<RpcResult<string \| null>>` (`null` = no-op idempotent) |
| `callGrantLessonToStudent(lessonId, studentId)` | `→ Promise<RpcResult<string>>` (id LUP) |
| `callRevokeLessonFromStudent(lessonId, studentId)` | `→ Promise<RpcResult<string \| null>>` (`null` = no-op) |
| `callRecordLessonView(lessonId)` | `→ Promise<RpcResult<LessonViewResult>>` (chứa URL) |

### Ví dụ JSON kết quả

**Success:**
```json
{ "ok": true, "kind": "success", "data": "00000000-0000-4000-8000-0000000000f0" }
```

**Denied (42501):**
```json
{
  "ok": false,
  "kind": "denied",
  "message": "Bạn không phụ trách lớp này nên không thao tác được."
}
```

**Conflict (55P03) — luôn có fieldError expected_updated_at:**
```json
{
  "ok": false,
  "kind": "conflict",
  "message": "Bài giảng đã được người khác cập nhật. Vui lòng tải lại trang và thử lại.",
  "fieldErrors": {
    "expected_updated_at": "Phiên bản không khớp. Tải lại trang để lấy phiên bản mới."
  }
}
```

**Validation URL (23514):**
```json
{
  "ok": false,
  "kind": "validation_error",
  "message": "Đường dẫn phải bắt đầu bằng https:// và đúng định dạng URL.",
  "fieldErrors": {
    "source_url": "Chỉ chấp nhận HTTPS công khai."
  }
}
```

**Slug trùng (23505):**
```json
{
  "ok": false,
  "kind": "validation_error",
  "message": "Slug này đã có bài giảng khác dùng. Chọn slug khác.",
  "fieldErrors": {
    "slug": "Slug đã tồn tại (không phân biệt hoa/thường)."
  }
}
```

---

## 4. API `@/lib/lessons/queries` — read layer

| Query | Vai trò | Guard | Trả |
|---|---|---|---|
| `normalizeLessonFilter(input)` | Chuẩn hoá URL params | – | `LessonListFilter` |
| `getLessonListForManagement(filter)` | Admin/teacher management list (RLS tự lọc theo role) | **`requireManagerSession()`** | `LessonListPage<LessonListItem>` |
| `getLessonListForStudent(filter)` | Học viên list — KHÔNG có `source_url`/`slug`/`created_by`/`updated_at`/`archived_at` | – (RLS đủ) | `LessonListPage<LessonForStudent>` |
| `getLessonDetailForManagement(lessonId)` | Chi tiết admin/teacher (có source_url) — **đổi tên từ `getLessonDetail` để tránh UI import nhầm** | **`requireManagerSession()`** | `LessonRow \| null` |
| `getLessonClassPermissions(lessonId)` | LCP active của 1 lesson (không source_url) | – | `LessonClassPermissionRow[]` |
| `getLessonUserPermissions(lessonId)` | LUP active của 1 lesson (không source_url) | – | `LessonUserPermissionRow[]` |

**Đổi tên (Codex vòng 2):** `getLessonDetail` **không còn export** — dùng `getLessonDetailForManagement`.

**Cột hằng số export (dùng cho test/self-audit):** `LESSON_COLUMNS_FOR_STUDENT`, `LESSON_COLUMNS_FULL`. UI thường không cần import trực tiếp.

`LessonListPage<T>` = `{ items: T[]; total: number; page: number; pageSize: number; totalPages: number }`.

**Sort:** cố định `created_at DESC, id DESC`. KHÔNG nhận cột sort từ client.

**Escape utility export:** `escapeIlike`, `wrapForOrValue`, `buildLessonSearchFilter` — dùng nếu UI muốn build custom filter khác.

### `LessonQueryError` — có `kind` ổn định (Codex vòng 2 mục IV)

```typescript
export type LessonQueryErrorKind = Exclude<LessonActionKind, "success">;

export class LessonQueryError extends Error {
  readonly kind: LessonQueryErrorKind;
  readonly fieldErrors?: Partial<Record<LessonFieldName, string>>;
}
```

- `kind` giá trị: `denied` / `not_found` / `conflict` / `validation_error` / `error`.
- Manager guard chặn → `kind === "denied"` với message tiếng Việt an toàn.
- Postgres error → gọi `mapPostgresError(err)` một lần → propagate `kind` + `message` + `fieldErrors`.
- **UI catch ở Server Component boundary và switch theo `err.kind`** — KHÔNG parse `message`. KHÔNG lộ chi tiết SQL/stack/URL.

---

## 4a. API `@/lib/lessons/candidates` — picker (S2C3.5 vòng 1)

Thay cho việc paste UUID trong form grant, UI tiếp theo sẽ dùng 2 wrapper này qua server action riêng:

```typescript
export interface LessonClassCandidate {
  id: string;
  code: string;
  name: string;
}

export interface LessonStudentCandidate {
  student_id: string;
  display_name: string;
  class_ids: string[];
  class_codes: string[];
}
```

| Function | Guard | Vai trò | Output |
|---|---|---|---|
| `searchClassCandidatesForLesson({search, limit})` | `requireManagerSession()` | Admin/teacher active | `LessonClassCandidate[]` (RLS classes lọc theo role) |
| `searchStudentsInManagerScope({search, classId, limit})` | `requireManagerSession()` | Admin/teacher active | `LessonStudentCandidate[]` (RPC migration 008) |
| `normalizeClassCandidateFilter(input)` | – | – | `LessonClassCandidateFilter` |
| `normalizeStudentCandidateFilter(input)` | – | – | `LessonStudentCandidateFilter` |

**Normalize rules:**
- `search`: chặn control char `[\x00-\x1F\x7F]` → throw `LessonQueryError kind="validation_error"`. btrim + cap 100 ký tự.
- `limit`: clamp `[1, 50]`, default 20.
- `classId`: UUID validate; invalid → throw.

**Class picker (RLS reuse):**
- `.from("classes").select("id, code, name").eq("status", "active")`.
- RLS tự lọc: admin thấy tất cả, teacher thấy class mình teach active.
- Search escape 2 tầng (`escapeIlikeLiteral` + `.or()` quote).
- Order `code ASC, id ASC`. Limit cap 50.

**Student picker (RPC migration 008):**
- `search_lesson_student_candidates(p_search, p_class_id, p_limit)`.
- Guard DB: `auth.uid()` + active + role ∈ {admin, teacher} + teacher scope qua `class_memberships`.
- Teacher scope: student thuộc ≥ 1 class active mình teach active.
- Admin + `p_class_id` → student thuộc class đó (dù admin không teach).
- Teacher + `p_class_id` → verify `is_class_teacher()` trước query.
- DISTINCT student + aggregate class_ids/class_codes trong scope.
- Order `display_name ASC, student_id ASC`. Limit clamp [1, 50].

**Dữ liệu trả về tối thiểu — không rò:**
- Email, phone, password, consent, role, user ngoài scope.
- Wrapper có defense-in-depth filter: nếu RPC lỡ trả thừa field, wrapper lọc bỏ.

---

## 5. Ma trận quyền (RLS + RPC)

### 5.1. Quyền đọc (RLS SELECT)

| Vai trò | `lessons` | `lesson_class_permissions` | `lesson_user_permissions` |
|---|---|---|---|
| admin | tất cả | tất cả | tất cả |
| teacher (active) | do mình tạo | class mình teach + lesson mình tạo | lesson mình tạo + student mình dạy |
| student (active) | active + có LUP/LCP active | active + trong lớp mình học | LUP của mình + lesson active |
| anonymous/inactive | ❌ | ❌ | ❌ |

### 5.2. Quyền ghi (chỉ qua RPC)

| RPC | admin | teacher-creator | teacher-non-creator | student |
|---|---|---|---|---|
| `create_lesson` | ✓ | ✓ (mọi teacher active) | ✓ | ✗ |
| `update_lesson` | ✓ | ✓ | ✗ | ✗ |
| `archive_lesson` | ✓ | ✓ | ✗ | ✗ |
| `grant_lesson_to_class` | ✓ | ✓ (nếu teach class) | ✗ | ✗ |
| `revoke_lesson_from_class` | ✓ | ✓ (teach class hoặc granted_by=self) | ✗ | ✗ |
| `grant_lesson_to_student` | ✓ | ✓ (nếu teach student) | ✗ | ✗ |
| `revoke_lesson_from_student` | ✓ | ✓ (teach student hoặc granted_by=self) | ✗ | ✗ |
| `record_lesson_view` | ✓ | ✓ (nếu creator) | ✓ (nếu enrolled?) | ✓ (nếu can_view) |

---

## 6. Quy tắc cho phiên UI

### Bắt buộc

1. Server action MUST:
   - Bắt đầu bằng `"use server"`.
   - `requireRole([...])` từ `@/lib/auth/require-session` TRƯỚC khi gọi wrapper.
   - Validate `FormData`/JSON qua zod (hoặc equivalent) — kiểu, độ dài, regex slug, khoảng số.
   - Gọi wrapper từ `@/lib/lessons/rpc`.
   - `revalidatePath(...)` sau mutation success.
   - Trả `LessonActionState` — KHÔNG throw ra client.

2. Server Component / Route Handler khi đọc dữ liệu:
   - Gọi query `getLessonListForManagement` / `getLessonDetailForManagement` **chỉ ở route admin/teacher**. Guard `requireManagerSession()` sẽ chặn student — nhưng UI vẫn nên `requireRole(['admin','teacher'])` ở tầng route để redirect thân thiện thay vì để guard throw.
   - Gọi query `getLessonListForStudent` / `getLessonClassPermissions` / `getLessonUserPermissions` cho vai trò student trên route student.
   - Catch `LessonQueryError` ở boundary — switch theo `err.kind`, KHÔNG parse `err.message`.

3. Client component MUST NOT:
   - Import `@/lib/supabase/admin` hoặc `createSupabaseAdminClient`.
   - Tham chiếu `SUPABASE_SERVICE_ROLE_KEY`.
   - Gọi `.from("lessons"|"lesson_class_permissions"|"lesson_user_permissions").insert/update/delete/upsert`.

4. Student list MUST NOT hiển thị `source_url` cạnh danh sách — chỉ hiện sau khi bấm "Mở bài giảng" và server trả `viewResult` từ `record_lesson_view`. **RLS một mình KHÔNG đủ để bảo vệ cột `source_url`** — application guard (`requireManagerSession`) là lớp thứ 2 bắt buộc trên management path.

5. `update_lesson`:
   - Truyền `expected_updated_at = lesson.updated_at` (đọc ở lần render trước).
   - Nếu `kind === "conflict"` → UI phải force reload data (không cho user save đè).

### Khuyến nghị

- UI có thể tự làm `lib/lessons-ui/format.ts` để format ngày, nhãn skill, màu status — platform không cung cấp.
- UI có thể tự tạo `lib/lessons-ui/mock.ts` cho storybook/dev preview. Mock KHÔNG được đi vào production path.
- UI có thể tạo `components/lessons/**` — guardrail test đã cover thư mục này khi merge.

---

## 7. File platform tạo ở vòng 1 + gia cố vòng 2

**Vòng 1:**
- `lib/lessons/types.ts`
- `lib/lessons/errors.ts`
- `lib/lessons/rpc.ts`
- `lib/lessons/queries.ts`
- `tests/s2c3-no-direct-lesson-writes.test.ts`
- `tests/s2c3-lessons-rpc-shape.test.ts`
- `tests/s2c3-lessons-errors-map.test.ts`
- `tests/s2c3-lessons-queries-normalize.test.ts`
- `docs/S2C3_PLATFORM_CONTRACT.md` (file này)

**Vòng 2 gia cố:**
- Thêm `requireManagerSession()` nội bộ + `LessonQueryError.kind/fieldErrors` trong `queries.ts`.
- Đổi tên `getLessonDetail` → `getLessonDetailForManagement`.
- Sửa detector guardrail: bỏ cờ `g`, split statement, mở rộng chain scan.
- Sửa `callRecordLessonView`: strict `typeof === "boolean"`, không dùng `Boolean(x)`.
- Thêm `tests/s2c3-lessons-query-authorization.test.ts` — 26 case guard cho 7 role state + rename check + column set assert.
- Thêm 11 case gia cố `callRecordLessonView` trong `tests/s2c3-lessons-rpc-shape.test.ts` (true/false/"false"/"true"/empty/wrong-type/rỗng array/denied).
- Thêm 13 case detector self-test trong `tests/s2c3-no-direct-lesson-writes.test.ts`.

**Không tạo** ở vòng 1+2 (theo Codex II.1 + II.5):

- `lib/lessons/format.ts` — UI concern.
- `lib/lessons/mock.ts` — UI tạo nếu cần.
- Bất kỳ `.tsx` nào.
- `app/(dashboard)/*/lessons/actions.ts` — UI session tạo.

### Vòng 3 (S2C3.5 Picker Platform — 2026-10-01)

- **Mới:** `lib/lessons/candidates.ts` — class/student picker wrappers.
- **Mới:** `supabase/migrations/20261001120000_lesson_candidate_search.sql` — RPC `search_lesson_student_candidates` + helper `_escape_ilike_literal`.
- **Mới:** `tests/migration-008-static.test.ts` (30 case) + `tests/s2c3-picker-candidates.test.ts` (26 case) + `tests/S2C3_PICKER_INTEGRATION_PLAN.md`.

---

## 7a. Documentation deviation QA-S2C3-001 — `server-only` không bắt buộc cho types/errors

**Vấn đề đã được QA xác nhận chấp nhận (Codex S2C3.5 vòng 1):**

Tài liệu vòng 1 nói "mọi file trong `lib/lessons/**` server-only". Thực tế code `types.ts` và `errors.ts` không có `import "server-only"` — và điều này là ĐÚNG, không phải bug:

- **`lib/lessons/types.ts`**: pure TypeScript types + constants (LESSON_SKILLS, LESSON_SOURCE_URL_MAX, LESSON_SLUG_REGEX, LessonActionKind…). KHÔNG truy cập DB, KHÔNG dùng session, KHÔNG đọc env. An toàn để UI import ở cả server và client component (ví dụ: validate FormData phía client trước khi submit).
- **`lib/lessons/errors.ts`**: `mapPostgresError`/`mapUnknownError` nhận object error và trả `{kind, message, fieldErrors}`. Chỉ xử lý chuỗi, không I/O. Nếu UI muốn phân loại lỗi phía client (ví dụ switch Alert tone theo kind), có thể import.

**Bắt buộc server-only (có `import "server-only"`):**

- `lib/lessons/queries.ts` — chạm `createSupabaseServerClient` + session.
- `lib/lessons/rpc.ts` — chạm `createSupabaseServerClient`.
- `lib/lessons/candidates.ts` — chạm Supabase + session.

**Không sửa code `types.ts`/`errors.ts` chỉ để khớp tài liệu cũ.**

---

## 8. Bằng chứng đối chiếu

| Điểm | Bằng chứng |
|---|---|
| 8 RPC signature | `supabase/migrations/20260924120000_lesson_management_rpcs.sql` dòng 370-1015 |
| SQLSTATE actual | grep `RAISE EXCEPTION\|USING ERRCODE` trong migration 006 + 007 |
| RLS SELECT policies | migration 006 dòng 698-794, migration 004 dòng 379-424, migration 001 dòng 283-333 |
| `lessons` table shape | migration 006 dòng 91-136 |
| LCP/LUP shape | migration 006 dòng 152-206 |
| Optimistic lock (55P03) | migration 007 dòng 509-510 và 582-583 |
| Guardrail existing pattern | `tests/s2b2-no-direct-writes.test.ts` |

Migration 001-007 SHA-256 phải giữ nguyên — kiểm bằng `shasum -a 256 supabase/migrations/*.sql`. Không được sửa migration ở vòng platform.
