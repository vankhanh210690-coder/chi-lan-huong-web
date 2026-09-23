# S2B2 — Giao diện quản lý lớp (admin)

**Ngày:** 2026-09-23 (vòng 3 — sau nghiệm thu vòng 2)
**Sprint trước:** S2B1 (migration 005 — 6 RPC admin), commit `850a0c8`, CI xanh.
**Trạng thái:** Vòng 2 đã sửa 4 nhóm Codex flag và **được Codex nghiệm thu**. Vòng 3 = commit + push + verify CI. Chưa deploy production/staging, chưa cấu hình DNS/Supabase project settings.

## Trạng thái tổng kết (2026-09-23 vòng 3)

- **Code/build:** ✅ `pnpm install --frozen-lockfile`, `format:check`, `lint`, `typecheck`, `build`, `git diff --check` — tất cả PASS.
- **Kiểm thử tự động:** ✅ **516/516 test PASS** (34 file test).
- **Kiểm thử tích hợp DB:** không cần bổ sung ở S2B2 (không tạo migration mới); migration 001-005 SHA giữ nguyên với bản đã apply dev.
- **Kiểm thử UI thực tế bằng trình duyệt:** ⚠️ **Chưa chạy** — cần `.env.local` với Supabase dev thật và tài khoản admin thật. Không tuyên bố đã chạy. Sẽ do Codex hoặc chị Hương verify riêng khi cần.
- **Chưa triển khai production/staging:** không deploy Vercel, không cấu hình DNS/domain/hosting PA Việt Nam, không tạo tài khoản/dữ liệu thật.
- **Giới hạn được kiểm soát:** khi lớp có > `MAX_EXCLUDE_IDS = 500` thành viên active, đường đọc hiện tại không đủ để tra ứng viên — `searchCandidates` ném `ClassQueryError` với message tiếng Việt đề xuất **một RPC đọc chuyên dụng** (ví dụ `search_candidates_for_class(class_id, role, search)`). Codex chấp nhận đây là giới hạn có kiểm soát cho giai đoạn hiện tại; sẽ bổ sung RPC ở sprint tương lai nếu vượt ngưỡng thực tế.
- **Chưa chuyển sang S2C** (bài giảng + phân quyền lesson) — chờ Codex phân công.



## Cập nhật vòng 2 (2026-09-23)

Codex nghiệm thu vòng 1 ở mức cấu trúc; flagged 4 nhóm hành vi cần sửa:

### Mục I — Candidate search: exclude TRƯỚC khi limit

- Trước vòng 2: `.limit(25)` được apply trước → sau đó filter membership active client-side. Nếu 25 người đầu bảng đã trong lớp thì kết quả rỗng dù còn ứng viên hợp lệ phía sau.
- Sau vòng 2: `.not("id", "in", (...))` đẩy exclude xuống Postgres TRƯỚC `.limit()`. Ứng viên hợp lệ tiếp theo vẫn xuất hiện đầy đủ.
- Bảo hiểm URL length: giới hạn `MAX_EXCLUDE_IDS = 500` UUID (mỗi UUID ~37 ký tự → ~18KB URL, dưới ngưỡng ~32KB của Supabase Cloud/Nginx). Nếu vượt → `ClassQueryError` với thông báo tiếng Việt đề xuất RPC đọc chuyên dụng. Không tự lách bằng service-role hay migration mới.
- Chống injection: mọi UUID được filter qua `UUID_STRICT_RE` trước khi ghép vào chuỗi `.in()`.
- Test mới: `tests/s2b2-candidate-search.test.ts` (4 test) — mock supabase, verify 25 người đầu đã trong lớp vẫn tìm được ứng viên tiếp theo, `.not()` gọi trước `.limit()`, chuỗi UUID injection bị filter.

### Mục II — listClasses search với ký tự đặc biệt

- Trước vòng 2: `escapeIlike()` chỉ xử lý `\`, `%`, `_` cho SQL ilike. Dấu `,`, `(`, `)`, `"`, `'` trong search có thể phá cú pháp PostgREST `.or()`.
- Sau vòng 2: tách 2 helper:
  - `escapeIlike(value)` — tầng SQL: escape `\`, `%`, `_`.
  - `wrapForOrValue(value)` — tầng PostgREST: wrap trong `"..."`, escape `\` và `"` trong string. PostgREST parse quote → truyền literal xuống Postgres → Postgres ilike xử lý pattern như bình thường.
  - `buildSearchOrFilter(search)` — kết hợp cả hai để build chuỗi `.or()`.
- Không "xoá âm thầm" ký tự hợp lệ; giữ nguyên tên lớp có tiếng Việt/dấu cách/ký tự thông dụng.
- Test mới: `tests/s2b2-search-filter-escape.test.ts` (12 test) — kiểm chuỗi filter thực tế truyền vào `.or()` với input `A,B`, `50%`, `(A)"B`, `\`, tiếng Việt có dấu. Helper `countOutsideQuotes` xác nhận không có dấu phẩy/ngoặc "thoát khỏi" quotes.

### Mục III — UI refresh + error handling

- `ConfirmActionButton`:
  - Xoá prop `refreshOnSuccess` (dead prop). Hành vi: LUÔN gọi `router.refresh()` sau mutation thành công.
  - Thêm `try/catch` quanh `await action(...)` — exception ngoài dự kiến (mạng/timeout/500) → `GENERIC_ACTION_ERROR` (tiếng Việt), giữ dialog mở để người dùng thử lại. Không lộ stack.
  - Thất bại → **giữ dialog mở** với Alert lỗi tiếng Việt. Chỉ đóng dialog khi thành công.
- `CandidatePicker`:
  - `useRouter().refresh()` sau mutation success → Server Component render lại danh sách thành viên ngay.
  - `try/catch` cho cả `searchCandidatesAction` và `assignTeacherAction/addStudentAction`.
  - `abortedRef` được set `true` khi dialog đóng — callback của request đang bay không setState nữa (chống "request cũ trả về sau khi dialog đóng").
  - `seqRef` tăng dần → callback cũ so sánh sẽ trượt.
  - `isSubmitting` (từ `useTransition`) + `disabled` chống bấm lặp; 3 vị trí guard `if (isSubmitting) return`.
  - `setLoading(false)` trong `finally` → không kẹt spinner.
  - Không đóng dialog khi mutation thất bại.
- Module mới: `app/(dashboard)/admin/classes/error-messages.ts` — `GENERIC_ACTION_ERROR` + `GENERIC_SEARCH_ERROR` (tiếng Việt, không lộ chi tiết).
- Test mới: `tests/s2b2-ui-behavior.test.ts` (14 test) — source pattern assertion: verify `router.refresh()` chỉ ở nhánh `result.ok`, try/catch pattern, abortedRef guard, seqRef check, isSubmitting guard, finally setLoading, prop `refreshOnSuccess` đã xoá.

### Mục IV — Design token + docs

- Bỏ hard-code `#EEF4F9` trong `candidate-picker.tsx` (radio-checked highlight). Thay bằng token semantic `--color-brand-navy-tint` khai báo trong `app/globals.css`. Ghi chú brand: palette chính thức sẽ chuyển sang tông tím ở giai đoạn thiết kế riêng — token đặt tên semantic (`tint`) để đổi giá trị không phá component.
- Grep repo: không còn `#XXX` hex nào trong `app/(dashboard)/admin/classes/**` hoặc `lib/classes/**`. `bg-black/40` cho backdrop dialog là utility trung tính, không phải màu brand.
- Docs (mục 7 cũ) đã ghi rõ "chưa test UI trong trình duyệt". Cập nhật vòng 2: phân biệt rõ 4 cấp kiểm thử — xem §11 phía dưới.

## Phân loại kiểm thử (Codex vòng 2 mục IV)

Codex yêu cầu phân biệt rõ:

| Cấp | Loại | Trạng thái S2B2 vòng 2 | Ghi chú |
|---|---|---|---|
| 1 | Kiểm thử code/build (compile, lint, format, typecheck) | ✅ Đã chạy: format:check + lint + typecheck + build đều OK | Fail nghĩa là code không compile được. |
| 2 | Kiểm thử component tự động (unit + source pattern) | ✅ Đã chạy: **516/516 test PASS** (Vitest) | Bao phủ helper thuần, error mapping, filter escape, action call sequence, source pattern verifier cho behavior. |
| 3 | Kiểm thử tích hợp database (SQL trong 1 transaction) | Đã có ở S2A/S2B1; **S2B2 không cần bổ sung** (không tạo migration mới) | Migration 001-005 SHA giữ nguyên. |
| 4 | Kiểm thử giao diện thực tế bằng trình duyệt (Supabase dev) | ⚠️ **Chưa chạy** | Cần `.env.local` với `NEXT_PUBLIC_SUPABASE_URL` + service key thật. Sẽ do Codex hoặc chị Hương verify bằng browser thực tế. |

**Không tuyên bố** "đã kiểm thử UI thực tế" khi chưa chạy trình duyệt. Cấp 1+2 đủ để CI xanh và bảo đảm code hoạt động ở góc độ compile + logic; cấp 4 phải làm bằng người thật.



## 1. Phạm vi đã làm

Xây dựng giao diện quản lý lớp cho vai trò `admin`, nối đúng với nền tảng dữ liệu S2A và 6 RPC S2B1:

- Xem danh sách lớp có phân trang, tìm kiếm theo tên/mã, lọc theo trạng thái (`active`/`archived`/`all`).
- Xem chi tiết một lớp (thông tin, giáo viên đang phụ trách, học viên đang tham gia, lịch sử thành viên đã kết thúc).
- Tạo lớp mới.
- Chỉnh sửa thông tin lớp (JSONB patch — chỉ đưa key có thay đổi).
- Lưu trữ lớp (idempotent — RPC).
- Phân công giáo viên (dialog picker tìm ứng viên).
- Kết thúc phân công giáo viên (idempotent — RPC).
- Thêm học viên vào lớp (dialog picker).
- Kết thúc tư cách thành viên của học viên (idempotent — RPC).
- Trạng thái tải, không có dữ liệu, không có kết quả tìm kiếm, lỗi + nút thử lại.
- Responsive máy tính / máy tính bảng / điện thoại (bảng đổi thành card ở mobile).

**Ngoài phạm vi (không làm trong S2B2):**

- Không làm giao bài, ngân hàng đề, Writing/AI chấm bài, Speaking, báo cáo, xuất Excel.
- Không tạo trang teacher/student mới.
- Không tạo migration mới.
- Không sửa migration 001-005.
- Không re-apply migration 005.
- Không deploy Vercel / DNS / hosting.
- Không tạo dữ liệu / tài khoản thật.
- Không commit / push cho tới khi Codex nghiệm thu.

## 2. Route và màn hình đã tạo

| Route | File | Mục đích |
|---|---|---|
| `/admin/classes` | `app/(dashboard)/admin/classes/page.tsx` | Danh sách lớp + search + lọc trạng thái + phân trang. |
| `/admin/classes/new` | `app/(dashboard)/admin/classes/new/page.tsx` | Form tạo lớp. |
| `/admin/classes/[classId]` | `app/(dashboard)/admin/classes/[classId]/page.tsx` | Chi tiết + danh sách teacher/student + dialog thao tác. |
| `/admin/classes/[classId]/edit` | `app/(dashboard)/admin/classes/[classId]/edit/page.tsx` | Form sửa (dirty warning). |

Route `/admin/classes` (danh sách) đã tồn tại từ S1C dưới dạng placeholder — S2B2 thay thế bằng UI thật; các trang khác là mới.

## 3. Kiến trúc triển khai

### 3.1 Data layer (`lib/classes/`)

- **`types.ts`** — kiểu dữ liệu chung (`ClassRow`, `ClassListItem`, `MembershipWithProfile`, `ProfileCandidate`, `ClassListFilter`); hằng số phân trang (`DEFAULT_PAGE_SIZE=20`, `MAX_PAGE_SIZE=50`, `MAX_CANDIDATE_RESULTS=25`).
- **`queries.ts`** (`import "server-only"`) — SELECT dùng `createSupabaseServerClient()` (session cookie admin). Không dùng service-role cho đường đọc. Hàm chính:
  - `normalizeFilter()` — kẹp giá trị URL (status/search/page/page_size) trước khi query.
  - `listClasses()` — 2-3 truy vấn: `classes` (có `count: exact`, `.range()` phân trang, `.or('code.ilike,name.ilike')` khi có search), `class_memberships` (active), `profiles` (tên teacher). Escape wildcard `%_\` cho ilike.
  - `getClassById()` — 1 truy vấn `.maybeSingle()`.
  - `listMembershipsOfClass()` — 2 truy vấn: membership + profile join manual.
  - `searchCandidates()` — search theo `full_name` (max 25 kết quả), loại người đã có membership active trong lớp.
- **`errors.ts`** — `mapPostgresError()` / `mapUnknownError()` ánh xạ SQLSTATE + message pattern sang thông báo tiếng Việt thân thiện. Không lộ SQL / stack / schema / service key.
- **`rpc.ts`** (`import "server-only"`) — 6 hàm `callXxx()` gọi `supabase.rpc(...)` bằng `createSupabaseServerClient()`, trả `RpcResult<T>` (không throw). Đây là **nơi duy nhất** trong repo gọi `supabase.rpc("create_class"|...)` — test kiểm bằng regex.
- **`format.ts`** — `formatDate/formatDateTime/labelClassStatus/labelMembershipRole/labelMembershipStatus`. `Intl.DateTimeFormat` với `vi-VN` + `Asia/Ho_Chi_Minh`.

### 3.2 Server actions

- **`app/(dashboard)/admin/classes/actions.ts`** — `"use server"`.
  - `createClassAction / updateClassAction / archiveClassAction / assignTeacherAction / addStudentAction / endMembershipAction`.
  - Mỗi action:
    1. `requireAdminSession()` — đọc `getSessionContext()`, chặn nếu không phải `active + admin`.
    2. Validate input phía server (regex UUID, date `YYYY-MM-DD`, độ dài, whitelist patch).
    3. Gọi RPC wrapper.
    4. `revalidatePath('/admin/classes')` + `revalidatePath('/admin/classes/[id]')` khi có mutation thành công.
    5. `redirect()` cho create/update; trả `ActionState { ok, message?, fieldErrors? }` cho các action dùng qua dialog.
  - **Không nhận** `actor_id`, `created_by`, `created_at`, `updated_at`, `joined_at`, `ended_at` từ FormData. `auth.uid()` do DB quyết.
- **`app/(dashboard)/admin/classes/candidate-actions.ts`** — `"use server"`. `searchCandidatesAction()` cho dialog picker; kiểm admin + UUID + role hợp lệ trước khi gọi `searchCandidates()`.

### 3.3 UI components

**Component chung (mới):**

- `components/ui/dialog.tsx` — Modal chuẩn WAI-ARIA (`role="dialog"`, `aria-modal`, `aria-labelledby`, `aria-describedby`), focus trap, ESC đóng, backdrop click đóng (chặn được khi đang submit), lock body scroll, restore previous focus. Dùng portal `createPortal`.
- `components/ui/select.tsx` — native `<select>` styled.
- `components/ui/textarea.tsx` — `<textarea>` với style thống nhất.

**Component chuyên biệt cho S2B2:**

- `_components/classes-filter-bar.tsx` — search input + status select + nút "Xoá lọc"; debounce 300 ms; dùng `useRouter().push()` để cập nhật URL.
- `_components/pagination.tsx` — nút Trước/Sau + chỉ thị trang.
- `_components/candidate-picker.tsx` — dialog tìm ứng viên; radiogroup; race-safe (seqRef); loading skeleton; empty state phân biệt (không có kết quả tìm vs không có ứng viên).
- `_components/confirm-action-button.tsx` — nút mở dialog xác nhận thao tác nguy hiểm; label cụ thể ("Lưu trữ lớp", "Kết thúc phân công", "Kết thúc tham gia") không dùng "OK".
- `new/create-class-form.tsx` + `[classId]/edit/edit-class-form.tsx` — form dùng `useActionState` để hiển thị lỗi/pending; edit form theo dõi `dirty` để cảnh báo `beforeunload`.

### 3.4 Auth flow

- Layout `app/(dashboard)/admin/layout.tsx` đã có sẵn `requireRole(["admin"], "/admin")` — bảo vệ toàn bộ `/admin/*`.
- Server action layer kiểm tra `getSessionContext()` lại (2 lớp: layout + action).
- Database layer: 6 RPC dùng `_require_admin()` (S2B1) — không thể bypass từ client.

### 3.5 Đường đọc / đường ghi

| Loại thao tác | Cơ chế | Auth |
|---|---|---|
| Đọc `classes` list/detail | `createSupabaseServerClient()` + RLS `classes_select_admin` | Session admin |
| Đọc `class_memberships` | `createSupabaseServerClient()` + RLS `memberships_select_admin` | Session admin |
| Đọc `profiles` (candidate) | `createSupabaseServerClient()` + RLS `profiles_select_admin` | Session admin |
| Ghi lớp / thành viên | 6 RPC SECURITY DEFINER (S2B1) | `_require_admin()` bên trong RPC |
| Audit | `log_audit()` trong RPC | actor_id = `auth.uid()` |

**Không có** `.insert/.update/.delete/.upsert` trực tiếp trên `classes` hoặc `class_memberships` từ giao diện — test tĩnh `tests/s2b2-no-direct-writes.test.ts` chống hồi quy.

## 4. Bảo vệ quyền admin — chi tiết

- **Route layer**: `requireRole(["admin"], "/admin")` trong `admin/layout.tsx`. Test `tests/s2b2-admin-layout-guard.test.ts` chống hồi quy khi ai đó mở allowlist cho `teacher/student`.
- **Server action layer**: `requireAdminSession()` gọi `getSessionContext()` — trả `ok=false` với message tiếng Việt nếu không phải admin active. Test `tests/s2b2-actions.test.ts` bao phủ: teacher / student / anonymous / inactive / invalid-role đều bị từ chối và **KHÔNG** gọi `supabase.rpc(...)`.
- **Database layer**: 6 RPC `SECURITY DEFINER` gọi `_require_admin()` (S2B1 migration 005). Kể cả nếu ai đó tự forge request Supabase-JS bypass Next.js, DB vẫn ném `insufficient_privilege`.
- **Client bundle**:
  - Test `tests/s2b2-no-direct-writes.test.ts` verify không có `"use client"` file nào import `createSupabaseAdminClient` hoặc `SUPABASE_SERVICE_ROLE_KEY`.
  - Không có `.from("classes"|"class_memberships").insert/.update/.delete/.upsert` trong bất kỳ file S2B2.
  - RPC name (`create_class`, ...) chỉ xuất hiện ở `lib/classes/rpc.ts` — không rải khắp UI.

## 5. Test đã chạy

**Vòng 1: 482/482 PASS** (31 file test, tăng từ 410 trước S2B2). **Vòng 2: 516/516 PASS** (34 file test, +3 file test mới, +34 test: `s2b2-candidate-search` 4 test, `s2b2-search-filter-escape` 14 test, `s2b2-ui-behavior` 16 test). Các test S2B2 vòng 1:

| File | Số test | Bao phủ |
|---|---|---|
| `tests/s2b2-actions.test.ts` | 22 | Role guard (5 role/status × 6 action), gọi đúng RPC + tham số chuẩn hoá, validate UUID, JSONB patch (chỉ key có mặt), ánh xạ lỗi, không cascade update khi FormData rỗng. |
| `tests/s2b2-candidate-actions.test.ts` | 5 | Role guard, UUID validation, role param whitelist, wrap `searchCandidates`, ánh xạ lỗi khi throw. |
| `tests/s2b2-errors.test.ts` | 12 | Ánh xạ theo message pattern (10 case) + SQLSTATE + unknown → generic (không lộ chi tiết). |
| `tests/s2b2-filter-normalize.test.ts` | 6 | Kẹp status/search/page/page_size. |
| `tests/s2b2-format.test.ts` | 6 | An toàn với null/chuỗi lạ; label helper. |
| `tests/s2b2-routes-exist.test.ts` | 12 | 4 route + 2 action + 6 component tồn tại. |
| `tests/s2b2-admin-layout-guard.test.ts` | 2 | Layout gọi `requireRole(["admin"])` với đúng allowlist. |
| `tests/s2b2-no-direct-writes.test.ts` | 7 | Không insert/update/delete/upsert trực tiếp bảng lớp/thành viên; client không import admin/service-role; RPC name chỉ ở `lib/classes/rpc.ts`. |

React auto-escape đảm bảo tên lớp/tên người dùng chứa ký tự đặc biệt (bao gồm `<script>`) không tạo XSS — không cần test riêng cho render escape; test XSS ẩn trong việc tất cả text đều đi qua text node React (JSX `{value}`), không `dangerouslySetInnerHTML` ở bất kỳ đâu.

## 6. Quality gates

| Bước | Kết quả |
|---|---|
| `pnpm format:check` | All matched files use Prettier code style |
| `pnpm lint` | OK (exit 0) |
| `pnpm typecheck` | OK (exit 0) |
| `pnpm test` | **482/482 PASS** |
| `pnpm build` | OK — 35 route, 4 route S2B2 mới đều compile |
| `git diff --check` | Sạch |

## 7. Ghi chú UI/UX

- Bố cục kế thừa app shell S1C — `AppShell` bọc layout admin, `PageHeader` cho tiêu đề, `Card` + `Alert` + `StatusBadge` + `EmptyState` từ `components/ui/`.
- Đầu vào có label rõ ràng (dùng `<FormField>` — đã liên kết `htmlFor`/`id`).
- Thao tác nguy hiểm nhất (lưu trữ lớp, kết thúc phân công) đều đi qua `ConfirmActionButton` với label cụ thể — không có nút "OK" chung.
- Không optimistic update cho archive / end_membership — đợi kết quả RPC rồi mới đổi UI (revalidatePath).
- Mobile: bảng danh sách đổi thành card list; dialog full-width bottom sheet trên mobile / centered trên tablet+.
- Loading skeleton cho candidate picker; loading spinner trên button submit.
- `beforeunload` cảnh báo khi rời trang edit có thay đổi chưa lưu.

**Ghi chú kiểm thử trình duyệt:** xem §11 phía trên — phân loại 4 cấp kiểm thử. Vòng 2 chỉ đảm bảo cấp 1+2 (build OK + 516/516 test PASS). Cấp 4 (browser thực tế với Supabase dev) chưa chạy và **không tuyên bố** đã chạy.

## 8. Danh sách file thêm / sửa

**Vòng 2 bổ sung (2026-09-23):**

- Mới: `app/(dashboard)/admin/classes/error-messages.ts`
- Sửa: `lib/classes/queries.ts` (mục I + II), `lib/classes/types.ts` (`MAX_EXCLUDE_IDS`), `app/(dashboard)/admin/classes/_components/confirm-action-button.tsx` (mục III), `app/(dashboard)/admin/classes/_components/candidate-picker.tsx` (mục III), `app/globals.css` (token `--color-brand-navy-tint`).
- Test mới: `tests/s2b2-candidate-search.test.ts`, `tests/s2b2-search-filter-escape.test.ts`, `tests/s2b2-ui-behavior.test.ts`.

**Vòng 1 (2026-09-23) — Mới (14):**

```
lib/classes/types.ts
lib/classes/errors.ts
lib/classes/queries.ts
lib/classes/rpc.ts
lib/classes/format.ts
components/ui/dialog.tsx
components/ui/select.tsx
components/ui/textarea.tsx
app/(dashboard)/admin/classes/actions.ts
app/(dashboard)/admin/classes/candidate-actions.ts
app/(dashboard)/admin/classes/_components/classes-filter-bar.tsx
app/(dashboard)/admin/classes/_components/pagination.tsx
app/(dashboard)/admin/classes/_components/candidate-picker.tsx
app/(dashboard)/admin/classes/_components/confirm-action-button.tsx
app/(dashboard)/admin/classes/new/page.tsx
app/(dashboard)/admin/classes/new/create-class-form.tsx
app/(dashboard)/admin/classes/[classId]/page.tsx
app/(dashboard)/admin/classes/[classId]/edit/page.tsx
app/(dashboard)/admin/classes/[classId]/edit/edit-class-form.tsx
```

**Sửa (chỉ file này thay placeholder trước S1C):**

```
app/(dashboard)/admin/classes/page.tsx
```

**Test mới (8):**

```
tests/s2b2-actions.test.ts
tests/s2b2-candidate-actions.test.ts
tests/s2b2-errors.test.ts
tests/s2b2-filter-normalize.test.ts
tests/s2b2-format.test.ts
tests/s2b2-routes-exist.test.ts
tests/s2b2-admin-layout-guard.test.ts
tests/s2b2-no-direct-writes.test.ts
```

**Tài liệu sửa/thêm:**

```
docs/S2B2_IMPLEMENTATION_RESULTS.md (file này — mới)
PROJECT_STATUS.md
DECISIONS.md
docs/ARCHITECTURE.md
docs/IMPLEMENTATION_PLAN.md
docs/SECURITY.md
```

## 9. Giới hạn còn lại

- **Chưa test UI trong trình duyệt** — cần Supabase dev + tài khoản admin thật. Sẽ do Codex hoặc chị Hương verify.
- **Chưa có audit UI** — S2B2 chỉ tạo audit thông qua 6 RPC S2B1. `/admin/audit-logs` vẫn placeholder — thuộc sprint sau.
- **Chưa có xử lý `refresh` sau dialog** — `revalidatePath()` đủ cho hầu hết case, nhưng nếu dialog assign/end xong mà không có full page navigation, có thể cần `router.refresh()` phía client trong `candidate-picker.tsx` để chi tiết cập nhật ngay. Hiện tại `revalidatePath()` + reload page khi cần là đủ; nếu chưa mượt, sẽ thêm `router.refresh()` sau nghiệm thu.
- **Chưa có bulk operation** — thêm nhiều học viên một lần, xoá hàng loạt. Không nằm trong scope S2B2.
- **Chưa hiển thị email/tên nếu profile bị xoá** — hiện tại show "(Không xác định)"; giữ trạng thái an toàn không throw.
- **Chưa chuyển sang S2C** — Bài giảng + phân quyền lesson. Chờ Codex phân công.

## 10. Chưa được thực hiện (theo yêu cầu)

- Không commit.
- Không push.
- Không deploy Vercel / DNS / hosting PA Việt Nam.
- Không tạo migration 006 (không cần cho S2B2).
- Không apply lại migration 005 (đã apply ở S2B1).
- Không sửa migration 001-005.
- Không tạo tài khoản Auth thật, không nhập dữ liệu học viên thật.
