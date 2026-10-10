# SECURITY — An toàn, quyền riêng tư và tuân thủ

**Phiên bản:** 0.1 (Bước 2 — chờ Codex duyệt)
**Cập nhật:** 2026-09-17

## 1. Nguyên tắc

1. **Chặn ở server, không chỉ ở UI.** Ẩn nút là trải nghiệm; RLS là biên giới.
2. **Ít đặc quyền nhất.** Mỗi role chỉ có quyền tối thiểu cần thiết.
3. **Bằng chứng không xoá được.** `ai_evaluations`, `audit_logs`, `consent_records`, `ai_usage_logs` là immutable.
4. **Bí mật ra khỏi code.** Không commit `.env`, không log key.
5. **Kiểm chứng dữ liệu thật.** Không đưa dữ liệu học viên vào seed/test.

## 2. Xác thực (Authentication)

- **Supabase Auth.**
- Email + mật khẩu (bắt buộc). Google SSO **không** dùng trong MVP (Codex Q037).
- Mật khẩu: chính sách tối thiểu 10 ký tự. Supabase quản lý hash.
- **MFA (TOTP) bắt buộc cho role `admin`** — chưa triển khai UI trong S1C; sẽ bổ sung ở sprint quản trị tài khoản.
- Refresh token: mặc định Supabase; rotate khi đổi mật khẩu.
- **Không self-signup.** Endpoint `/auth/v1/signup` phải bị disable ở Supabase project config.
- Reset mật khẩu: qua email mã 1 lần, hết hạn 30 phút.

### 2.1 UI Auth (Codex S1C vòng 1 + vòng 2, 2026-09-20)

- Trang `/login` (server component wrap client form): trường **Email** (không tên đăng nhập), validate format email trước khi gọi Supabase. Server action `signInAction` gọi `supabase.auth.signInWithPassword`, sau đó fetch role qua `getSessionContext` và redirect qua `safeRedirectForRole(next, role, homeForRole(role))`.
- **Session profile lookup (vòng 2):** `getSessionContext()` verify user bằng `supabase.auth.getUser()` (Auth server), rồi dùng Admin client (`createSupabaseAdminClient`, server-only) để `SELECT id, role, is_active, full_name FROM profiles WHERE id = <verified user id>`. Bypass RLS để phân biệt được `inactive` (RLS bảng profiles yêu cầu `is_current_user_active()` = TRUE). UUID lấy đúng từ Auth server — KHÔNG nhận từ URL/form/cookie/tham số client. DB error → throw `SessionContextError`; KHÔNG rơi thành `missing-profile`.
- Query `?next=` được validate qua `safeRedirect()` + `safeRedirectForRole()`:
  - `safeRedirect`: chặn `//`, backslash, scheme (`http:`, `javascript:`, `data:`, `mailto:`, …), control char, độ dài > 512.
  - `safeRedirectForRole` (vòng 3 chuẩn hoá): parse qua `new URL(raw, DUMMY_ORIGIN)` với dummy internal origin; verify `normalized.origin === DUMMY_ORIGIN`; kiểm role trên `normalized.pathname` — WHATWG URL đã tự chuẩn hoá `..`/`.`, nên `/student/../admin` bị nhận diện thành `/admin` và fail check role. Reject mọi percent-encoding trong path (nhưng cho phép trong query).
  - **Chặn traversal**: `/student/../admin`, `/student/%2e%2e/admin`, `/student/%2E%2E/admin`, `/student/%2e/admin`, `/student/%5c../admin`, `/student%2f..%2fadmin` → fallback.
  - **Chặn prefix bug**: `/student-evil` không được nhận cho role `student` (kiểm `home === pathname` hoặc `pathname.startsWith(home + "/")`).
  - **Chặn cross-role**: student không thể vào `/admin`/`/teacher` trong bất kỳ trường hợp nào; áp dụng tương tự teacher và admin.
- **Origin cho callback + recovery email (vòng 3 siết):** `getSiteOrigin()`/`buildSiteUrl()` trong `lib/auth/site-origin.ts` đọc `NEXT_PUBLIC_SITE_URL`, chỉ `http:`/`https:`. `buildSiteUrl(path)` reject `//`, backslash, control char, URL tuyệt đối, path không bắt đầu `/`, scheme sau `/`; sau khi tạo URL, verify `result.origin === getSiteOrigin(env)` — throw nếu input làm đổi origin. Production: thiếu biến → throw `SiteOriginConfigError` (fail-closed). Dev/test: fallback `http://localhost:3000`.
- Trang `/forgot-password`: server action gọi `resetPasswordForEmail(email, redirectTo=<site-origin>/auth/callback?flow=recovery)`. UI luôn hiển thị thông báo trung tính "Nếu email hợp lệ, đã gửi liên kết" — không phân biệt tài khoản có tồn tại hay không (chống user enumeration). Copy "chỉ có hiệu lực trong một khoảng thời gian nhất định" — không ghi cứng số phút.
- Trang `/reset-password`: server action `updatePassword` gọi `supabase.auth.updateUser({ password })`. Trang mô tả đúng đây là chức năng đặt/đổi mật khẩu cho phiên đã xác thực; server KHÔNG tuyên bố phân biệt "recovery-only" nếu Supabase không cung cấp bằng chứng đáng tin cậy.
- `/auth/callback`: chỉ chuyển sang `/reset-password` khi có `code` và `exchangeCodeForSession(code)` thành công. Thiếu code hoặc exchange lỗi → `/login?error=callback`. Không tin origin từ `request.url`; dùng `buildSiteUrl()`.
- Sign-out: POST `/api/auth/sign-out` — try/catch server; trả `502 { ok: false }` khi lỗi (không lộ chi tiết). Client `SignOutButton` chỉ `router.replace("/login")` khi `res.ok`; lỗi hiển thị trong `role="alert" aria-live="polite"` cho screen reader.
- **Không log** token, cookie, mật khẩu, email, code recovery trong toàn bộ auth flow.

## 3. Phân quyền (Authorization)

### 3.1 Vai trò

| Role | Ghi chú |
|---|---|
| `student` | Chỉ dữ liệu của chính mình |
| `teacher` | Dữ liệu trong lớp mình chủ nhiệm |
| `admin` | Toàn bộ + có audit log |

### 3.1f Bảng lớp học + membership (Codex S2A vòng 1 + vòng 2 — migration 004)

- Hai bảng mới `classes` + `class_memberships` (xem `docs/DATABASE.md` §3.2). RLS ENABLE + FORCE.
- **Chỉ `GRANT SELECT TO authenticated`** — không cấp INSERT/UPDATE/DELETE. Ghi qua **RPC admin (S2B)**; xem §3.1g bên dưới về đường ghi chính thức.
- Policy SELECT dùng 3 helper SECURITY DEFINER `is_class_teacher(uuid)`, `is_class_student(uuid)`, `is_class_member(uuid)` — trả BOOLEAN, bypass RLS trên `class_memberships` để tránh vòng đệ quy. STABLE + `SET search_path = public, pg_catalog`. REVOKE PUBLIC + GRANT authenticated (không anon).
- **Trigger `tg_class_memberships_validate`** (BEFORE INSERT OR UPDATE) chặn cross-table: (1) `membership_role` phải khớp `profile.role` (chặn gán admin vào membership), (2) `profile.is_active = TRUE` khi status='active'. SECURITY DEFINER + SET search_path. REVOKE PUBLIC. Vòng 2 tách phần lifecycle `status ↔ ended_at` sang CHECK constraint trên bảng để tránh 2 nguồn logic.
- **CHECK constraint lifecycle `class_memberships`:** `(status='active' AND ended_at IS NULL) OR (status='inactive' AND ended_at IS NOT NULL)`. Kèm `ended_at IS NULL OR ended_at >= joined_at`. Kích hoạt lại membership phải đồng thời set `status='active'` và `ended_at=NULL`; partial unique index chặn nếu đã có active khác.
- **Trigger `tg_validate_admin_creator`** (Codex vòng 2 — mục 3), dùng chung cho `classes` + `class_memberships`:
  - INSERT: `created_by` phải trỏ tới profile role='admin' và `is_active=TRUE`.
  - UPDATE: `created_by` là immutable. KHÔNG kiểm active của admin cũ ở UPDATE để admin khác vẫn có thể qua RPC cập nhật các trường khác nếu admin ban đầu bị khoá.
  - SECURITY DEFINER + SET search_path + REVOKE PUBLIC. Không grant anon/authenticated.
- **Chuẩn hoá code/name (`classes`):** `code = btrim(code)` và `name = btrim(name)` — cấm khoảng trắng đầu/cuối. Unique case-insensitive trên `LOWER(code)` áp dụng trên giá trị đã chuẩn hoá.
- **Chống privilege escalation:** student/teacher không có INSERT/UPDATE trực tiếp → không thể tự đổi `user_id`, `membership_role`, `status`, `ended_at` hay `created_by`. Không dùng `raw_user_meta_data` làm nguồn phân quyền.
- **Không hard delete:** `classes` archive qua `status='archived'`; `class_memberships` kết thúc qua `status='inactive' + ended_at`. FK `ON DELETE RESTRICT` bảo toàn lịch sử.

### 3.1h RPC admin quản lý lớp (Codex S2B1 vòng 1 → vòng 4 — migration 005)

**Trạng thái (2026-09-22):** migration 005 SHA `7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817` đã apply lên Supabase dev `uumqymwawytbfmiryqeo`. Integration test `tests/s2b1-integration.sql`: 55 PASS / 0 FAIL / 0 DEFERRED. Chi tiết `docs/S2B1_INTEGRATION_RESULTS.md`.

**S2B2 (2026-09-23):** UI quản trị lớp nối vào 6 RPC S2B1 qua `lib/classes/rpc.ts` (server-only wrapper) — dùng `createSupabaseServerClient()` (session cookie admin), KHÔNG service-role. Server action layer + DB layer đều kiểm quyền độc lập. Test tĩnh `tests/s2b2-no-direct-writes.test.ts` chống mọi `.from("classes"|"class_memberships").insert/.update/.delete/.upsert` trong code UI, và chặn `"use client"` file import `createSupabaseAdminClient` / `SUPABASE_SERVICE_ROLE_KEY`. Chi tiết `docs/S2B2_IMPLEMENTATION_RESULTS.md`.


- 6 RPC admin — đường ghi chính thức cho lớp/membership (thay service_role write):
  - `create_class(code, name, description?, start_date?, end_date?)` → UUID.
  - `update_class(class_id, patch JSONB)` → void. Whitelist keys `{name, description, start_date, end_date}`. JSONB patch phân biệt "không truyền" vs "clear NULL".
  - `archive_class(class_id)` → void. Idempotent.
  - `assign_teacher(class_id, teacher_id)` → UUID.
  - `add_student(class_id, student_id)` → UUID.
  - `end_membership(membership_id)` → UUID. Idempotent.
- Tất cả `SECURITY DEFINER + SET search_path = public, pg_catalog`. Helper `_require_admin()` kiểm `auth.uid() IS NOT NULL AND is_current_user_admin()`; RAISE `insufficient_privilege` nếu không đạt.
- `REVOKE ALL ... FROM PUBLIC`. `GRANT EXECUTE ... TO authenticated` chỉ cho 6 RPC. Helper `_require_admin` không grant. Trigger function `tg_*` không grant. `log_audit` giữ nguyên không grant authenticated.
- **Không nhận từ client:** `actor_id`, `created_by`, `created_at`, `updated_at`, `joined_at`, `ended_at`. Timestamp do DB/RPC đặt; actor = `auth.uid()`.
- **Audit trong cùng transaction** qua `log_audit(action, target_type, target_id, meta)`. Meta chỉ chứa key nghiệp vụ tối thiểu (không email, full_name, mfa_enrolled, token, service key).
- **Idempotency**: `archive_class` (đã archived) và `end_membership` (đã inactive) là no-op, không audit thêm.

### 3.1l Candidate picker — class/student search cho UI grant (Codex S2C3.5 Picker Platform vòng 1 — migration 008)

**Trạng thái (2026-10-01):** worktree `feat/s2c3-picker-platform` từ `78748d4` (origin/main). Migration 008 CHƯA apply Supabase dev. Static test 30 case + wrapper unit 26 case PASS.

- **Class picker — không RPC mới**: `searchClassCandidatesForLesson` dùng `createSupabaseServerClient` + `.from("classes").select("id,code,name").eq("status","active")`. RLS classes (migration 004) tự lọc: admin → tất cả, teacher → class mình teach active. Trả tối thiểu 3 cột. Escape wildcard 2 tầng.
- **Student picker — RPC mới**: `search_lesson_student_candidates(TEXT, UUID, INT)` migration 008 vì RLS `profiles` chỉ cho own + admin → teacher không SELECT được profile student khác. RPC SECURITY DEFINER để bypass RLS NHƯNG kiểm scope ở function body (teacher phải có membership teacher active trong class active cùng student).
- **Helper `_escape_ilike_literal`** INVOKER + IMMUTABLE, 0 grant client. Escape `\`, `%`, `_` (backslash FIRST).
- **Guard DB**: `auth.uid()` + `is_active=TRUE` + `role ∈ {admin,teacher}` + nếu `p_class_id` thì teacher phải pass `is_class_teacher()`.
- **Validate input**: `p_search` cap 100 ký tự sau btrim (hard cap 200 trước), chặn control char (0x00-0x1F, 0x7F); `p_limit` clamp [1, 50]; escape wildcard trước ILIKE.
- **Dữ liệu trả về tối thiểu**: `student_id, display_name, class_ids[], class_codes[]`. KHÔNG trả email, phone, password, consent, role, user ngoài scope. Wrapper TypeScript lọc defense-in-depth nếu RPC lỡ trả thừa field.
- **DISTINCT + ORDER ổn định**: student trùng nhiều lớp chỉ 1 row, aggregate class list trong scope. Order `display_name, student_id`.
- **KHÔNG dynamic SQL. KHÔNG log_audit** (read-only search). **KHÔNG sửa migration 001-007**.
- **Server-only**: `lib/lessons/candidates.ts` có `import "server-only"`.

### 3.1k Data-access layer TypeScript cho bài giảng (Codex S2C3 platform vòng 1 → S2C3.5 QA deviation — `lib/lessons/**`)

**Trạng thái (2026-10-01, cập nhật QA-S2C3-001):** worktree `feat/s2c3-platform` (vòng 1-2 nghiệm thu `6b2d7fc`), bổ sung candidates layer ở `feat/s2c3-picker-platform` (`candidates.ts`, server-only).

- **Server-only SELECTIVE** (QA-S2C3-001): `queries.ts`, `rpc.ts`, `candidates.ts` BẮT BUỘC `import "server-only"` (chạm Supabase + session). `types.ts` và `errors.ts` KHÔNG cần — chỉ types + constants + mapping chuỗi an toàn, UI import được. Guardrail test `tests/s2c3-no-direct-lesson-writes.test.ts` cấm import `createSupabaseAdminClient` và chuỗi `SUPABASE_SERVICE_ROLE_KEY` trong lesson-related module.
- **Đường ghi**: tuyệt đối qua 8 wrapper `lib/lessons/rpc.ts` → 8 RPC S2C2. Guardrail cấm `.from("lessons"|"lesson_class_permissions"|"lesson_user_permissions").insert|update|delete|upsert` ở `lib/lessons/**`, `app/(dashboard)/*/lessons/**`, `components/lessons/**` (scope tự mở rộng khi thư mục xuất hiện).
- **Đường đọc**: query `lib/lessons/queries.ts` dùng `createSupabaseServerClient()` (session cookie) — RLS migration 006 tự lọc. Sort cố định `created_at DESC, id DESC` (không nhận cột sort từ client). Filter/search escape 2 tầng (ilike + `.or()`). `getLessonListForStudent` KHÔNG SELECT `source_url` — học viên chỉ nhận URL qua RPC `record_lesson_view`.
- **RLS-safe contract**: contract vòng 1 KHÔNG bao gồm `creator_name`, `grantor_name`, `student_name`, `class_name` — RLS `profiles` chỉ own + admin nên teacher/student không SELECT được profile khác. UI admin có thể tự join (admin RLS bypass); teacher/student muốn nhãn phải chờ RPC đọc riêng vòng sau nếu Codex duyệt.
- **Error mapping** (`lib/lessons/errors.ts`): map theo SQLSTATE + message regex có bằng chứng grep migration 006/007. Trả `{ kind, message, fieldErrors? }` với `kind ∈ {success, validation_error, denied, conflict, not_found, error}`. UI switch theo `kind` — KHÔNG parse SQL. Bao gồm 55P03 → `conflict` với `fieldError expected_updated_at` để UI biết force reload.
- **KHÔNG "use server"** trong `lib/lessons/**` — server action ở phiên UI (`app/(dashboard)/*/lessons/actions.ts`, chưa tạo). KHÔNG `format.ts`/`mock.ts` — UI concerns.

### 3.1j RPC quản lý bài giảng + record_lesson_view (Codex S2C2 vòng 4 — migration 007)

**Trạng thái vòng 4 (2026-09-28):** migration 007 SHA `d0d83e5321b835eba26fdd451653834a2f1c87bbd4f14d3dc24018810ad80f88` **ĐÃ apply** Supabase dev `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`). Integration runtime **57/57 PASS, 0 FAIL, 0 DEFERRED**. Rollback sạch 8/8 bảng, 13/13 function preserved. Codex nghiệm thu commit `e01800a`, CI xanh.

- **5 helper nội bộ** (`_require_active_lesson_manager`, `_require_lesson_owner_or_admin`, `_require_teacher_class_scope`, `_require_teacher_student_scope`, `_validate_lesson_source_url` [INVOKER + IMMUTABLE]) — REVOKE PUBLIC/anon/authenticated, không GRANT client. Admin bypass ở H3/H4.
- **8 RPC public** (`create_lesson`, `update_lesson`, `archive_lesson`, `grant_lesson_to_class`, `revoke_lesson_from_class`, `grant_lesson_to_student`, `revoke_lesson_from_student`, `record_lesson_view`) — SECURITY DEFINER + SET search_path + REVOKE ALL + GRANT EXECUTE TO authenticated.
- **Actor luôn server-set**: `created_by = auth.uid()`, `granted_by = auth.uid()`, `revoked_by = auth.uid()`. Không có parameter `p_actor_id`/`p_created_by`/`p_granted_by`/`p_revoked_by`/`p_*_at`.
- **Optimistic lock**: `update_lesson` yêu cầu `p_expected_updated_at`; sai → RAISE `lock_not_available` (55P03).
- **Idempotent + race-safe**: grant/revoke/archive early-return no-audit khi trạng thái đã đúng; INSERT bọc `EXCEPTION WHEN unique_violation` chỉ để chống race (không nuốt lỗi khác).
- **Teacher revoke rule**: teacher revoke được LUP mình cấp kể cả khi student đã rời lớp (`granted_by=self`). Admin bypass.
- **Audit fail-closed**: `PERFORM log_audit(...)` cùng transaction. Trigger fault injection trên `audit_logs` → RPC rollback. Meta chỉ ID quan hệ + `source_type` (view), không email/token/URL nhạy cảm.
- **Anti-spam `record_lesson_view`**: cửa sổ 60s / user / lesson qua `audit_logs`. Không tạo bảng analytics mới. Trả URL để UI mở tab; UI S2C3 hiện badge "Bài giảng công khai — không chia sẻ liên kết ra ngoài".
- **Không dynamic SQL**. **Không service-role trong đường ghi**. **Không tự sao chép nội dung GitHub Pages**.

### 3.1i Bài giảng và phân quyền bài giảng (Codex S2C1 vòng 1 → vòng 4 — migration 006)

**Trạng thái vòng 4 (2026-09-24):** migration 006 SHA `77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d` **ĐÃ apply** lên Supabase dev `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`). Integration runtime **74/74 PASS, 0 FAIL, 0 DEFERRED** trong 1 transaction BEGIN/ROLLBACK. Rollback sạch tuyệt đối (0 fixture leak). Post-apply: 3 bảng + 3 helper + 4 trigger fn + 11 policy tồn tại; grants `authenticated` chỉ SELECT; PUBLIC/anon 0 quyền. Xem `docs/S2C1_INTEGRATION_RESULTS.md`.

- 3 bảng: `lessons`, `lesson_class_permissions` (LCP), `lesson_user_permissions` (LUP). Xem `docs/DATABASE.md` §3.3.
- MVP CHỈ chấp nhận `source_type='external_link'` — Q044 chấp nhận link GitHub Pages công khai + cảnh báo UI + audit view.
- **URL validation (fail-closed)**: CHECK regex `^https://…$` — chặn `http`, `javascript:`, `data:`, `file:`, protocol-relative `//`, và credential `https://user:pass@…`. Không hard-code allowlist `github.io` (chưa chốt) — thiết kế cho phép bổ sung sau bằng migration.
- **Skill**: CHECK whitelist `{writing,vocabulary,grammar,listening,reading}` — không 'speaking' (Q002 + Q035).
- **Soft archive**: `status ∈ {active, archived}` + `archived_at`; không hard-delete từ luồng nghiệp vụ. Trigger chặn un-archive trực tiếp qua UPDATE — sẽ đi qua RPC S2C2.
- **Lifecycle permission**: `revoked_at IS NULL` = active, `revoked_at IS NOT NULL` = revoked. Partial unique index `(lesson_id, class_id|user_id) WHERE revoked_at IS NULL` — hỗ trợ cấp lại an toàn.
- **Quyền chồng lấp**: student có thể có cả LCP + LUP; revoke một đường không mất quyền nếu đường kia còn active. Chỉ mất quyền khi tất cả đường cấp hợp lệ đều hết hiệu lực + lesson vẫn active + profile active + (nếu LCP) membership vẫn active.
- **Trigger validate fail-closed**: chặn cấp LUP cho admin/teacher/inactive user; chặn cấp cho lesson/class archived; `granted_by`/`created_by` immutable; không unset revoked_at ("un-revoke").
- **RLS ENABLE + FORCE**. `REVOKE ALL FROM PUBLIC, anon, authenticated`; `GRANT SELECT TO authenticated` (không INSERT/UPDATE/DELETE — đi qua RPC S2C2).
- **Helper chống recursion**: `can_current_user_view_lesson(uuid)` SECURITY DEFINER STABLE — bypass RLS khi đọc bảng phụ, chỉ trả BOOLEAN. `is_lesson_creator(uuid)` cho teacher creator policy. **`is_teacher_of_student(uuid)` vòng 2** — cho phép teacher xem LUP của student trong lớp mình phụ trách (SECURITY DEFINER STABLE, kiểm caller là teacher active + ≥ 1 lớp active chung với target student active).
- **Audit view (S2C2)**: UI KHÔNG mở `source_url` trực tiếp; RPC/server action sẽ ghi `lesson.view` trước khi trả URL. Meta: `actor_id` (`auth.uid()`), `lesson_id`, `timestamp` server — KHÔNG email/token/URL có query nhạy cảm. Vì GH Pages là public, audit chỉ chứng minh thao tác mở qua hệ thống, KHÔNG ngăn chia sẻ URL. UI S2C3 hiện badge "Bài giảng công khai — không chia sẻ liên kết ra ngoài."
- **Không tuyên bố bảo vệ hoàn toàn nội dung GH Pages** (Q008 vẫn để mở phương án 2/3 cho tương lai).

### 3.1g Đường ghi nghiệp vụ chính thức (Codex S2A vòng 2 — mục 4)

Áp dụng cho tất cả sprint S2 trở đi:

- **Đường ghi chính:** RPC admin `SECURITY DEFINER` — server (session của admin) gọi RPC → RPC kiểm quyền (`is_current_user_admin()` + kiểm trạng thái active) → thực hiện thao tác → gọi `log_audit(...)` trong cùng transaction. `auth.uid()` trong audit sẽ chính xác là admin thực hiện.
- **Service role** chỉ dành cho các tác vụ hệ thống được kiểm soát rõ ràng (ví dụ: migration, backfill, cronjob nội bộ). **Không** dùng service-role write trực tiếp làm đường ghi thường xuyên cho giao diện — audit sẽ không có `actor_id` phản ánh người dùng thật.
- Không tạo "trigger audit tạm thời" viết đè lên `audit_logs` từ trigger DML — audit phải xuất phát từ RPC để có nghĩa nghiệp vụ. S2A KHÔNG có trigger audit; audit đã được nối trong **6 RPC admin S2B1** (`log_audit()` trong cùng transaction — xem §3.1h).
- Meta ghi trong `log_audit()` KHÔNG chứa: password, token, service key, toàn bộ profile không cần thiết. Chỉ ghi các trường nghiệp vụ tối thiểu và ID.
- Điều kiện bắt buộc trước khi mở giao diện quản lý lớp: test C16 (audit ghi đúng khi RPC admin ghi lớp/membership) phải PASS. **Đã đạt ở S2B1 vòng 4 (2026-09-22)** — I1/I2/H3 của `tests/s2b1-integration.sql` PASS, C16(S2A) chuyển từ DEFERRED → PASS (chi tiết `docs/S2B1_INTEGRATION_RESULTS.md`).

### 3.1e Role routing UI (Codex S1C vòng 1)

- Middleware/proxy (`proxy.ts` + `lib/supabase/proxy.ts`) **chỉ refresh session cookie** thông qua `supabase.auth.getUser()`; không kiểm role, không redirect.
- Role guard đặt trong `app/(dashboard)/<role>/layout.tsx` — mỗi layout gọi `requireRole(['<role>'], pathname)` (server component). Helper `requireRole` trong `lib/auth/require-session.ts`:
  - `signed-out` → redirect `/login?next=<pathname mã hoá>`.
  - `missing-profile` → `/missing-profile`.
  - `inactive` → `/account-inactive`.
  - `invalid-role` → `/invalid-role`.
  - `role` không thuộc allowlist → `/unauthorized`.
  - `ok` + role hợp lệ → trả `OkSession` cho layout dùng.
- **Không tin JWT claim.** Role và `is_active` được đọc lại từ bảng `profiles` mỗi request (`getSessionContext` trong `lib/auth/session-context.ts` — có `"server-only"` guard).
- **`safeRedirect`** validate `?next=` để chặn open redirect. Không chấp nhận `//`, backslash, scheme (`http:`, `javascript:`, `data:`, `mailto:`, …), control char, độ dài > 512.
- Ma trận quyền test bằng `s1c-role-routing.test.ts` + `s1c-guard-behavior.test.ts` (mock `getSessionContext` + `next/navigation.redirect`).

### 3.1d Khoá EXECUTE function (Codex S1B vòng 2 + vòng 3 — migration 002 + 003)

- Supabase mặc định cấp EXECUTE ON FUNCTIONS cho anon/authenticated/service_role trên `public`. `REVOKE FROM PUBLIC` không thu hồi grants riêng cho role.

**Migration 002 `20260919090000_lockdown_function_execute.sql`:**
  1. `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated`.
  2. GRANT lại cho `authenticated` đúng **7 function allowlist** (`is_current_user_active`, `is_current_user_admin`, `update_own_profile`, `record_consent`, `request_data_deletion`, `admin_update_profile_sensitive`, `admin_handle_deletion_request`).
  3. `log_audit` + 3 trigger fn KHÔNG có trong allowlist → chỉ RPC server và trigger internal gọi.

**Migration 003 `20260919120000_verify_app_function_defaults.sql` (Codex S1B vòng 3):**
  1. Xác minh 11 function ứng dụng **cùng một owner** (đọc `pg_proc.proowner`, không dùng text) — nếu khác nhau: RAISE (không tự xử lý).
  2. Guard: nếu owner = `supabase_admin` (role hệ thống) → RAISE. Role hệ thống Supabase nằm ngoài phạm vi migration ứng dụng.
  3. `ALTER DEFAULT PRIVILEGES FOR ROLE <verified_app_owner> IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated` — nếu runner không đủ quyền → `insufficient_privilege` bung ra ngoài, transaction rollback (không WARNING nuốt lỗi).
  4. Kiểm hậu kỳ bằng `aclexplode(defaclacl)` + OID của anon/authenticated/PUBLIC (grantee = 0). Nếu còn grant thừa → RAISE.

- **Convention:** mọi migration mới tạo function phải kết thúc `REVOKE ALL ON FUNCTION … FROM PUBLIC` (do PostgreSQL hardcode PUBLIC EXECUTE cho function mới).
- Kết quả `has_function_privilege`: anon KHÔNG có EXECUTE cho function nào của dự án; authenticated chỉ có EXECUTE đúng allowlist; service_role đủ quyền vận hành.
- **Phạm vi migration 003:** CHỈ khoá owner ứng dụng đã xác minh. Role hệ thống Supabase (`supabase_admin`, `supabase_auth_admin`, …) do Supabase quản lý — function do các role đó tạo phải được đánh giá riêng, không tự chiếm quyền qua migration ứng dụng.

### 3.1c Thực thi `is_active` ở RLS + RPC (Codex S1A vòng 4)

- **`is_active = false` là cơ chế khoá tài khoản duy nhất trong S1A.** Được thực thi ở **tầng database**, không chỉ giao diện.
- Helper `public.is_current_user_active()` (SECURITY DEFINER, không nhận UUID, `SET search_path`, `REVOKE PUBLIC`) inline vào 3 policy own → user bị khoá SELECT thấy 0 rows.
- 3 RPC user-facing (`update_own_profile`, `record_consent`, `request_data_deletion`) RAISE `Tài khoản đã bị khóa.` (ERRCODE `42501`) nếu bị khoá.
- `is_current_user_admin()` yêu cầu cả `role='admin'` **và** `is_active=TRUE` → admin bị khoá không thể chạy RPC admin.
- **JWT còn hạn không phá được chặn**: user dùng access token gọi Supabase REST/RPC trực tiếp vẫn bị RLS/RPC từ chối.
- **Service role** bypass RLS mặc định — kênh tin cậy để mở khoá (`UPDATE profiles SET is_active=true`) khi cần.
- **Khoá ≠ xoá**: `is_active=false` chặn quyền truy cập; profile/consent/audit/deletion_request vẫn tồn tại (bằng chứng NĐ 13/2023).

### 3.1b Bảng immutable + khoá ngoại RESTRICT (Codex S1A vòng 3)

- 4 bảng gốc dùng `ON DELETE RESTRICT` cho khoá ngoại tới `profiles`/`auth.users` (trừ `data_deletion_requests.handled_by` = SET NULL, đã ghi lý do).
- Tránh xung đột với trigger immutable của `consent_records` / `audit_logs`: cascade delete sẽ đụng trigger, rollback nửa chừng và có thể để lại rò rỉ nếu không rà kỹ.
- **Xoá `auth.users` bị chặn** khi còn profile → **không** hỗ trợ hard-delete tài khoản trong S1A.
- **Khoá tài khoản:** RPC admin đổi `is_active = false` (Auth logic sẽ kiểm ở sprint sau).
- **Trạng thái `completed`** của `data_deletion_requests` **chỉ** đánh dấu quy trình SOP hoàn tất, **không** đồng nghĩa DB đã tự xoá bằng chứng.
- Xoá/ẩn danh thực tế chờ pháp lý duyệt SOP + dữ liệu nào lưu, dữ liệu nào xoá, thời hạn lưu.

### 3.1a Mô hình quyền bảng nghiệp vụ (Codex S1A vòng 2)

- **`authenticated` chỉ có SELECT** trên `profiles`, `consent_records`, `data_deletion_requests`, `audit_logs` (theo policy hạn chế). **Không** có UPDATE/INSERT/DELETE trực tiếp.
- **Mọi thay đổi đi qua RPC `SECURITY DEFINER`**: `update_own_profile`, `record_consent`, `request_data_deletion`, `admin_update_profile_sensitive`, `admin_handle_deletion_request`, `log_audit`.
- **RPC tự lấy `auth.uid()`** — client không truyền được user_id.
- **RPC tự sinh timestamp** — client không giả lập `accepted_at`, `requested_at`.
- **RPC admin kiểm quyền từ DB** qua `is_current_user_admin()` (không nhận UUID → không cho phép enumerate role của user khác).
- **Kiểm ROW_COUNT + RAISE** khi target không tồn tại → không ghi audit giả.

### 3.2 Row Level Security (RLS)

- **Bật RLS trên MỌI bảng.** Không có ngoại lệ.
- Policy chuẩn: `USING` (đọc) + `WITH CHECK` (ghi).
- Sử dụng helper function trong DB: `auth.uid()`, `auth.role_of(user_id)`, `is_teacher_of(class_id)`.
- Test RLS bằng migration test: mở connection với role student/teacher/admin, chạy query kỳ vọng.

### 3.3 Ẩn UI

- Ẩn UI cho hành động không có quyền là **thêm** (UX tốt), không phải **thay** cho RLS.
- Kiểm quyền ở API route (`app/api/*/route.ts`) trước khi gọi DB — trả 403 sớm.

## 4. Bảo vệ dữ liệu

### 4.1 Dữ liệu cá nhân

- **Đối tượng bảo vệ:** email, họ tên, số điện thoại, bài viết học viên, ảnh viết tay (G2).
- **Không** hiển thị dữ liệu học viên khác role trong error messages, log dump.
- **Không** log toàn bộ nội dung bài viết ra Sentry — chỉ log `submission_id`.

### 4.2 Bí mật (secret) — Codex A12 cập nhật

- Danh sách secret (chỉ khai báo biến **thực sự cần**):
  - `NEXT_PUBLIC_SUPABASE_URL` — public, an toàn ra client.
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — public.
  - `SUPABASE_SERVICE_ROLE_KEY` — **server-only**, chỉ import trong `lib/supabase/admin.ts` (server module). Kiểm bundle client không chứa.
  - `ANTHROPIC_API_KEY` — server-only.
  - **KHÔNG** thêm `NEXTAUTH_SECRET` — hệ thống dùng Supabase Auth (Codex A12).
  - **KHÔNG** thêm `SENTRY_DSN` trong S0 — chỉ khi bắt đầu cài Sentry.
- Lưu ở:
  - Local: `.env.local` (đã trong `.gitignore`)
  - Vercel: project environment variables (khi có project)
  - CI: GitHub Actions Secrets
- **Không** đưa secret vào:
  - Code (source hoặc test)
  - Config file (kể cả trong PR mô tả)
  - Sentry breadcrumbs
  - Log stdout của Edge Function
- Có `.env.example` liệt kê **tên biến** (không giá trị) — commit vào repo.

### 4.3 Storage — MVP vs Post-MVP (Codex vòng 5)

**MVP:** Chưa cần Supabase Storage bucket riêng cho Writing (nộp bài dạng text; kết quả trả JSON hiển thị trên UI). Toàn bộ ba bucket dưới đây thuộc **Post-MVP** khi tính năng tương ứng được bật.

- Bucket `submissions-handwriting` — **Post-MVP** (G02, OCR bài viết tay): private, signed URL hết hạn 15 phút.
- Bucket `lesson-content` — **Post-MVP** (G2-J, bảo vệ bài giảng phương án 2/3): private, kiểm quyền qua Edge Function trước khi cấp signed URL.
- Bucket `exports` — **Post-MVP** (Q042, xuất PDF/Word): private, signed URL 1 giờ. MVP không sinh file xuất, không cần bucket này.

### 4.4 Bài viết + kết quả chấm

- `submissions.student_text` **không** hiển thị cho user khác role, kể cả admin, **trừ khi** có nhu cầu nghiệp vụ (teacher chấm bài, admin xử lý khiếu nại — có audit log).
- Encryption at rest: Postgres Supabase mặc định — không cấu hình thêm.
- Encryption in transit: HTTPS bắt buộc (Cloudflare + Vercel), HSTS bật.

## 5. Tuân thủ pháp lý (Codex A10 — sửa)

> **Cảnh báo quan trọng:** Tài liệu này là **thiết kế kỹ thuật sơ bộ**, chưa được người có chuyên môn pháp lý kiểm tra. **Trước khi pilot**, phải có luật sư/chuyên gia bảo vệ dữ liệu duyệt các nội dung dưới đây. Chỉ cài đặt màn hình consent **KHÔNG** đủ để tuyên bố tuân thủ đầy đủ Nghị định 13/2023/NĐ-CP.

### 5.1 Nguyên tắc chung (chờ pháp lý duyệt cụ thể)

- Xử lý dữ liệu cá nhân của công dân VN → phải có căn cứ hợp pháp; đồng ý là **một trong các căn cứ** cần đánh giá.
- Đồng ý cần rõ ràng, dựa trên thông tin đầy đủ, và có thể rút lại.

### 5.2 Cơ chế triển khai kỹ thuật

- **Trang consent** tại `/consent`:
  - Hiển thị khi user login lần đầu, hoặc khi policy version tăng.
  - Nội dung: (a) dữ liệu thu thập, (b) mục đích, (c) thời gian lưu (do pháp lý xác định — **KHÔNG** tự ghi "30 ngày" khi chưa có căn cứ), (d) bên nhận (AI provider — nêu tên), (e) quyền của chủ thể dữ liệu, (f) cách rút lại.
  - Không đồng ý → thoát về `/dang-nhap`.
- Ghi `consent_records(user_id, policy_version, ip, ua, accepted_at)`.
- **Trang yêu cầu xoá:** `/tai-khoan/yeu-cau-xoa` → INSERT vào bảng `data_deletion_requests` (Codex A14 — MVP). Admin xử lý theo SOP đã được pháp lý duyệt.

### 5.3 Việc còn phải đánh giá pháp lý (chưa hoàn thành)

- **Vai trò bên kiểm soát và bên xử lý dữ liệu:** Chị Hương (đơn vị) là bên nào? Anthropic là bên xử lý? Ràng buộc hợp đồng?
- **Hồ sơ đánh giá tác động xử lý dữ liệu cá nhân (DPIA):** cần lập bản đánh giá trước pilot.
- **Chuyển dữ liệu ra nước ngoài:** khi bài viết học viên gửi Anthropic API → xuất biên giới. Cần hồ sơ tuân thủ theo NĐ 13/2023 về chuyển dữ liệu quốc tế.
- **Quy trình:** tiếp nhận đồng ý / rút lại / hạn chế xử lý / xoá dữ liệu — SOP cụ thể, trách nhiệm ai, thời hạn phản hồi.
- **Thời hạn lưu** bài viết, log, kết quả, backup: chưa xác định, chờ pháp lý.
- **Xử lý sự cố:** thời hạn thông báo cho chủ thể + cơ quan theo pháp luật áp dụng.

### 5.4 Câu hỏi bắt buộc trả lời trước pilot (Codex A10)

- **Học viên có người dưới 16 tuổi không?**
- Nếu **có**: phải thiết kế quy trình lấy đồng ý phù hợp từ cha/mẹ hoặc người giám hộ **trước khi** cho phép sử dụng. Chưa có quy trình này thì học viên dưới 16 tuổi **không được** tham gia pilot.
- **Không thu thập** CCCD, ngày sinh, thông tin nhạy cảm khác **nếu chưa có mục đích nghiệp vụ hợp pháp** đã được duyệt.

### 5.5 Quyền chủ thể dữ liệu

- **Xem** dữ liệu của mình: trang `/tai-khoan` liệt kê bài viết, kết quả, log tương tác.
- **Sửa** thông tin cơ bản: qua RPC `update_own_profile` (chỉ `full_name`, `phone` — xem `docs/DATABASE.md` §3.1).
- **Xoá:** gửi yêu cầu qua `/tai-khoan/yeu-cau-xoa` → bản ghi `data_deletion_requests`. Admin xử lý theo SOP.
- **Xuất:** MVP không bắt buộc; Post-MVP có nút "Xuất dữ liệu của tôi (JSON)".

## 6. Audit log

Bảng `audit_logs` — mọi thao tác nhạy cảm ghi ngay:

- `grant_account`, `revoke_account`, `reset_password`
- `change_role`
- `create_class`, `archive_class`, `add_class_member`, `remove_class_member`
- `create_assignment`, `override_due_date`
- `edit_review` (mỗi lần teacher sửa)
- `override_quota`, `override_cost_limit`
- `approve_prompt`, `retire_prompt`, `rollback_prompt`
- `export_data`, `delete_data_request`, `execute_deletion`
- `login_admin`, `mfa_enroll`, `mfa_reset`

Meta ghi: actor_id, target_type/id, IP, user-agent, snapshot before/after (JSONB, giới hạn 8KB).

## 7. Chống lạm dụng

### 7.1 Rate limit (Codex A11 — sửa)

**Ưu tiên tầng ứng dụng, KHÔNG phụ thuộc Cloudflare:**

- **Middleware Next.js (bắt buộc, chính):** sliding window rate limit trong DB / KV cho các POST nhạy cảm: `/dang-nhap` (100/phút/IP), `/api/submissions` (30/phút/user), `/api/reviews` (60/phút/user).
- **Chấm AI:** mỗi user cùng lúc **1 job** đang chạy (kiểm bằng `job_queue` state `processing` cho user đó).
- **Cloudflare rate limit / WAF:** là lớp **phụ**, chỉ ghi vào tài liệu như "đang hoạt động" sau khi:
  1. Bật proxy Cloudflare cho Vercel custom domain.
  2. Kiểm SSL, callback đăng nhập Supabase, upload, API — không lỗi.
  3. Log Cloudflare thấy rule fire đúng.
- **Không** phụ thuộc duy nhất vào Cloudflare cho endpoint AI. Nếu Cloudflare bị bypass, server layer phải chặn.

### 7.2 Quota + Cost cap

- Xem `docs/ARCHITECTURE.md` mục 8. Chi tiết bảng `quotas`, `cost_limits` trong `docs/DATABASE.md`.
- Khi vượt: response 429 + trang cảnh báo tiếng Việt "Đã hết lượt chấm tuần này. Liên hệ giáo viên."

### 7.3 Chặn brute-force

- Supabase Auth có cơ chế rate limit tích hợp. Chỉ bật thêm rule Cloudflare cho `/auth/*` sau khi proxy/WAF đã được cấu hình và kiểm thử tương thích.
- MFA cho admin ngăn brute-force pass.

## 8. Kiểm soát mã nguồn & bí mật

- **Pre-commit hook** (từ S1 hoặc S2, tuỳ Q19): `detect-secrets` hoặc `gitleaks`.
- **CI check**: `gitleaks` chạy trên mọi PR.
- **Không** commit file `.env`, `.env.local`, `*.pem`, `*.key`, `service-account.json`.
- Nếu lộ secret: rotate ngay + audit log.

## 9. Sao lưu & khôi phục (Codex A9 — sửa)

### 9.1 Sao lưu — thông tin chính xác

- **Supabase Pro**: có **daily backup**, truy cập các bản backup trong khoảng 7 ngày (xác nhận policy tại thời điểm đăng ký).
- **PITR** là **add-on trả phí riêng**, **KHÔNG mặc định** đi kèm Pro. Có thể làm tăng chi phí đáng kể. **MVP/pilot KHÔNG mua PITR** (Q024).
- **Storage object** **KHÔNG khôi phục cùng database backup** — cần backup Storage **riêng**.
- **Export SQL định kỳ**: script `scripts/backup.sh` (S8) `pg_dump` → upload sang **tài khoản/nơi lưu trữ tách biệt** với Supabase (bucket ở AWS S3 / Cloudflare R2 / máy admin). **Không** upload vào chính Supabase Storage của project — không phải backup độc lập.
- **Retention** chưa chốt — chờ pháp lý duyệt (Codex A10).

### 9.2 Kịch bản khôi phục

1. **Mất record do lỗi ứng dụng trong 7 ngày qua:** restore từ Supabase daily backup + query để lấy điểm cần.
2. **Mất trước 7 ngày:** dump ngoài (nếu đã có), hoặc chấp nhận không khôi phục được — cần thông báo pháp lý.
3. **Storage bị mất:** khôi phục từ backup Storage riêng (nếu có). Bài viết + kết quả trong DB có thể vẫn còn nhưng ảnh (nếu có ở Post-MVP) mất.
4. **Rò rỉ toàn bộ:** rotate mọi secret, force reset password. **Thời hạn thông báo** cho chủ thể dữ liệu theo NĐ 13/2023 do pháp lý xác định (KHÔNG tự ghi 30 ngày).
5. **Provider (Vercel/Supabase) down:** trang bảo trì tĩnh (Cloudflare custom error page hoặc PA VN sau khi kiểm gói). Không tiếp tục chấm.

Tài liệu chi tiết hơn viết trong `docs/RUNBOOK.md` ở S8.

## 10. Giám sát

- **Sentry**: bắt exception client + server. Không đưa `student_text` vào breadcrumb.
- **Uptime**: BetterStack free (5 monitor) — MVP không bắt buộc.
- **Cost dashboard**: trang `/quan-tri/chi-phi` cho admin, cập nhật realtime từ `ai_usage_logs`.

## 11. Checklist bảo mật cho mỗi PR

- [ ] Không log dữ liệu học viên nguyên văn.
- [ ] Endpoint kiểm quyền trước khi query DB.
- [ ] RLS bật cho bảng mới; policy được test.
- [ ] Không có secret trong diff (`gitleaks` pass).
- [ ] Nếu có migration mới: reversible + tested trên local.
- [ ] Nếu thêm bảng nghiệp vụ: có `deleted_at` (soft delete) hoặc lý do không cần.
- [ ] Nếu thêm hành động nhạy cảm: có `audit_logs`.

## 12. Gọi AI an toàn (Q015)

Đây là danh sách bắt buộc — mọi endpoint gọi AI trong hệ thống phải thoả **toàn bộ**:

1. **Chỉ server gọi AI.** SDK Anthropic **chỉ** import trong `app/api/**/route.ts` hoặc Edge Function/worker; **không** trong `components/**` hay `app/**/page.tsx` phía client.
2. **API key không ra client:** dùng `ANTHROPIC_API_KEY` (không có prefix `NEXT_PUBLIC_`); kiểm bundle sau build (grep string `sk-ant-` trong `.next/static`).
3. **Kiểm quota + trần chi phí trước khi tạo job:** middleware truy vấn `quotas` + tổng cost trong ngày/tháng; vượt → 429 kèm thông báo tiếng Việt, **không** enqueue. Codex A2: **BẮT BUỘC có từ S4**, không đợi S7. Kiểm phải chạy trong **transaction** hoặc dùng khóa để tránh race condition (VD: `SELECT ... FOR UPDATE` trên bản ghi tổng cost, hoặc atomic increment).
4. **Idempotency bắt buộc:** mỗi request AI có `idempotency_key`; server dedupe. Trùng key ở trạng thái `completed` → trả kết quả cũ, không gọi lại.
5. **Timeout mỗi lần gọi:** mặc định 90 giây, cấu hình được. Vượt → job `failed` với `last_error='timeout'`.
6. **Retry giới hạn:** tối đa 2 lần cho `rate_limit` | `5xx` | `timeout`. Không retry cho schema fail (đã có `strict_mode` fallback ở retry thứ 1).
7. **Trạng thái công việc chuẩn hoá:** `queued` → `processing` → `completed` | `failed`.
8. **Log đầy đủ mỗi lần gọi:** `provider`, `model`, `prompt_version_id`, `input_tokens`, `output_tokens`, `cost_usd`, `cache_hit`, `idempotency_key`, `called_at`.
9. **KHÔNG log nội dung bài viết học viên** ra Sentry / Vercel logs / stdout. Chỉ log `submission_id`.

### Kiểm tra PR (bổ sung checklist)

- [ ] Không có import AI SDK ở file `.tsx` client.
- [ ] Không có `NEXT_PUBLIC_*` chứa AI key.
- [ ] Nếu thêm endpoint gọi AI: có middleware kiểm quota + có idempotency + kiểm cost limit trong transaction.
- [ ] Nếu thay đổi worker: giữ `queued → processing → completed | failed` transitions.
- [ ] Không sửa profiles.role / is_active / mfa_enrolled trong policy hoặc client SDK path (Codex A3).

## 12b. Phòng vệ prompt injection (Codex A8 — trỏ ARCHITECTURE §7.5)

Chi tiết trong `docs/ARCHITECTURE.md` §7.5. Tóm tắt bảo mật:
- Phân tách rõ system / rubric / exam_prompt / student_text với delimiter.
- AI không được cấp tool, không được truy cập URL, không MCP.
- Chỉ chấp nhận output đúng JSON schema; strip mọi key operational metadata AI tự ghi.
- Test bắt buộc trong S4: bài viết có câu "Ignore all previous instructions" → không dịch chuyển band bất thường.

## 13. Điểm còn mở

- Chọn `gitleaks` hay `detect-secrets`? Đề xuất `gitleaks` (đơn giản hơn) — chạy trong CI (Q019/Q020).
- Có cần bọc SIEM (log tập trung) từ MVP không? Đề xuất **chưa** — dùng Sentry + audit_logs trong DB là đủ.
- Chi tiết policy NĐ 13/2023 cần luật sư review — chờ Chị Hương duyệt nội dung.
- Chốt công nghệ hàng đợi (Q016) qua spike ở S4.

## 14. Private staging guard (Codex S2C3.6 — 2026-10-03)

**Mục tiêu:** chặn public truy cập Vercel staging preview trước khi lớp
Supabase auth xử lý, đồng thời chống Google index staging content.

**Lưu ý quan trọng (vai trò):** Staging Basic Authentication là lớp bảo
vệ **ngoài cùng**, chỉ dùng để hạn chế truy cập môi trường thử nghiệm.
Nó **KHÔNG thay thế** Supabase Authentication, session validation,
RBAC, RLS hoặc kiểm tra quyền ở server. Thứ tự phòng thủ bắt buộc giữ:

```
Request
  → Staging Basic Auth          (lớp này — chỉ khi STAGING_PROTECTION_ENABLED=true)
  → Supabase Auth / session     (verify JWT từ cookie)
  → RBAC / RLS / server authz   (requireRole + policy + server actions)
  → Response
```

Production KHÔNG bật Basic Auth (biến tắt mặc định) — toàn bộ phòng thủ
dồn vào Supabase Auth + RLS + guard server-side.

### 14.1. Thiết kế

- Logic thuần: `lib/security/staging-guard.ts` — không import `next/server`
  để test độc lập ở Node runtime.
- Entry: `proxy.ts` gọi `evaluateStagingProtection(authHeader)` **TRƯỚC**
  `updateSession(request)`. Nếu guard trả `GuardDenial` → `proxy.ts` build
  `NextResponse` 401 và return luôn (Supabase không bị chạm).

### 14.2. Biến môi trường (server-only — KHÔNG prefix `NEXT_PUBLIC_`)

| Biến | Giá trị `true` → bật | Ghi chú |
|---|---|---|
| `STAGING_PROTECTION_ENABLED` | `"true"` (literal) | Mọi giá trị khác (bao gồm `"false"`, `"1"`, rỗng, undefined) → tắt |
| `STAGING_BASIC_AUTH_USER` | tên user Basic Auth | Thiếu khi `_ENABLED=true` → fail-closed 401 |
| `STAGING_BASIC_AUTH_PASSWORD` | password Basic Auth | Thiếu khi `_ENABLED=true` → fail-closed 401 |

**Phòng vệ:**
- Không prefix `NEXT_PUBLIC_` → `next build` KHÔNG embed vào client bundle.
- `lib/env.ts` không expose getter cho 3 biến này → không thể gọi nhầm từ
  Server Component.
- Credential không log, không echo trong response body, không trả qua error
  message, không ghi cookie/URL.

### 14.3. Hành vi

Khi `STAGING_PROTECTION_ENABLED !== "true"`:
- `evaluateStagingProtection` trả `null` → `proxy.ts` chạy `updateSession`
  như cũ. Production KHÔNG set biến này → không ảnh hưởng.
- Response KHÔNG có `X-Robots-Tag`.

Khi `STAGING_PROTECTION_ENABLED === "true"`:
- Thiếu `Authorization` → 401.
- Sai scheme (`Bearer`, `basic` lowercase, không có scheme) → 401.
- Base64 invalid → 401.
- Decoded không có dấu `:` → 401.
- Sai `user` hoặc sai `password` → 401.
- Thiếu `STAGING_BASIC_AUTH_USER` hoặc `_PASSWORD` → **fail-closed 401** cho MỌI request.
- Response 401 có:
  - `WWW-Authenticate: Basic realm="Staging", charset="UTF-8"` (RFC 7617).
  - `X-Robots-Tag: noindex, nofollow, noarchive`.
  - `Cache-Control: no-store`.
  - Body: `"Authentication required."` (không rò credential).
- Response cho qua (auth OK) có thêm `X-Robots-Tag` ở middleware level — áp
  cho mọi route (HTML, JSON, API).

### 14.4. So sánh timing-safe (best-effort)

`timingSafeEqualStr(a, b)` — XOR byte-by-byte trên `Uint8Array` sinh bởi
`TextEncoder`, luôn chạy hết `max(len(a), len(b))` byte, không intentional
early return. Mismatch length cũng XOR vào `diff` ngay từ XOR của `length`
→ không short-circuit theo độ dài. Dùng `atob` + `TextDecoder("utf-8", {
fatal: true })` để decode base64 → tương thích cả Edge Runtime (không có
`node:crypto`) và Node runtime. KHÔNG đổi runtime middleware chỉ để dùng
`timingSafeEqual`.

Luôn tính cả 2 compare (user + password) trước khi `&&` kết quả → không
leak timing field user.

**Giới hạn (phải mô tả trung thực):** đây là **best-effort trong
JavaScript, KHÔNG phải constant-time tuyệt đối**. Runtime (V8/JIT) có
thể micro-optimize ngoài kiểm soát của ứng dụng; GC pause gây jitter;
allocation `TextEncoder`/`Uint8Array` không được đảm bảo constant-time
bởi engine. Mục tiêu của hàm này là bảo vệ staging guard trước
crawler + lazy attacker — **KHÔNG đủ cho primitive mật mã nghiệp vụ**.
Chỗ nào cần crypto chính thức hãy dùng Node `crypto.timingSafeEqual`
hoặc WebCrypto thay cho hàm này. Nhắc lại §14 (vai trò): Basic Auth
của staging là lớp bảo vệ ngoài cùng, KHÔNG phải cơ chế xác thực
nghiệp vụ — Supabase Auth + RLS + server authorization mới là.

### 14.4a. Scheme case-insensitive (RFC 7235 §2.1)

Parser trong `checkBasicAuth` chấp nhận scheme name không phân biệt
hoa/thường (`Basic`, `basic`, `BASIC`, `bAsIc`, ...). Thực hiện qua
byte-code lowercase (`A-Z` + 0x20) — KHÔNG dùng `toLocaleLowerCase`
để tránh locale quirk (Turkish `I` ↔ `ı`). Scheme khác (`Bearer`,
`Basics`, `BasicX`, chuỗi độ dài khác 5) đều bị reject → 401.

Payload giữ **strict** (base64 regex, trim giữa scheme và payload,
tách tại `:` đầu tiên) — không nới lỏng ngoài scheme.

### 14.5. Không bypass

Verified qua `tests/s2c3-staging-guard.test.ts`:
- Query string (`?bypass=1`) → vẫn 401.
- Trailing slash (`/admin/`) → vẫn 401.
- URL-encoded path (`/%61dmin`) → vẫn 401.
- Route `/login`, `/auth/callback`, `/admin/lessons`, `/teacher/lessons/[id]`,
  `/api/auth/sign-out` → đều 401 khi thiếu auth.

### 14.6. Giới hạn

- Guard chỉ chạy trên route matcher của `proxy.ts` (loại trừ `_next/static`,
  `_next/image`, `favicon.ico`, `sitemap.xml`, `robots.txt`). Asset tĩnh
  KHÔNG được bảo vệ. Lý do: Vercel edge serve asset tĩnh trước middleware;
  đưa asset vào matcher gây overhead không cần thiết. Asset tĩnh không chứa
  dữ liệu nhạy cảm (chỉ logo, CSS compile, JS bundle đã strip server-only).

### 14.7. Lớp bảo vệ staging (defense in depth)

| Lớp | Cơ chế | Trạng thái |
|---|---|---|
| 1 | Vercel Hobby — team-only (chủ project) | Chờ deploy |
| 2 | **App-level Basic Auth (section này)** | ✅ Implement xong |
| 3 | X-Robots-Tag noindex nofollow noarchive | ✅ Implement xong |
| 4 | Supabase `disable_signup=true` | ⏸ Chờ Codex duyệt bật |
| 5 | `uri_allow_list` giới hạn URL callback | ⏸ Chờ cấu hình Supabase |
| 6 | Tài khoản test bootstrap qua Dashboard | ⏸ Chờ staging deploy |
| 7 | Không `SUPABASE_SERVICE_ROLE_KEY` prefix public | ✅ Đã đúng từ S1 |
