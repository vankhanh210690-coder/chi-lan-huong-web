# DECISIONS — Nhật ký quyết định

Mỗi quyết định có: **mã Q**, ngày, người quyết, bối cảnh, quyết định, hệ quả. Không xoá quyết định cũ — chỉ ghi quyết định thay thế và tham chiếu ngược.

---

## Q077 — S2C3.6 Private Staging Guard + staging infra decisions (2026-10-03)

**Người quyết:** Codex giao task Private Staging Preflight → chốt hạ tầng chọn Vercel Hobby + tái dùng Supabase dev, bảo vệ bằng app-level Basic Auth.

**Bối cảnh:**
- Preflight (báo cáo `/Users/macbook/Desktop/levienlanhuong-qa/S2C3_PRIVATE_STAGING_PREFLIGHT.md`) kết luận `BLOCKED — NEED ACCOUNT CONNECTION` do Vercel CLI/project/integration chưa có.
- Trước khi deploy, cần implement lớp bảo vệ sẵn trong code để staging preview không public cả khi URL lọt.
- Vercel Deployment Protection kiểu share-link có password yêu cầu plan Pro ($20/user/month) — Sếp chọn Hobby free cho giai đoạn kiểm thử → cần app-level gate thay thế.

**Quyết định thi hành:**

1. **Hạ tầng staging (giai đoạn kiểm thử — Codex chốt):**
   - Vercel Hobby (free). KHÔNG mua Pro trong vòng này.
   - Tái dùng Supabase dev project `uumqymwawytbfmiryqeo` (chi-lan-huong-web-dev).
   - KHÔNG kết nối tên miền chính `levienlanhuong.com`.
   - KHÔNG dùng dữ liệu thật.
   - Bảo vệ bằng app-level Basic Authentication (section này).
   - Bắt buộc noindex/nofollow/noarchive.

2. **Hạ tầng production (dự kiến — chưa triển khai):**
   - Vercel Pro cho ứng dụng Next.js, Supabase Pro cho DB/auth/backup.
   - AI trả phí theo hạn mức.
   - Monitoring, logging, backup, rollback phù hợp.
   - Chỉ nâng cấp/mua gói sau khi (i) staging được nghiệm thu, (ii) có dự toán chi phí, (iii) chủ dự án phê duyệt, (iv) có kế hoạch backup/monitoring/rollback.
   - **KHÔNG tự mua/nâng cấp** dịch vụ trong các nhiệm vụ sắp tới.
   - **KHÔNG ghi giá dịch vụ cố định vào source** vì giá có thể thay đổi.

3. **Tách biệt staging ↔ production:**
   - Project Vercel riêng.
   - Project Supabase riêng (khi production).
   - Database riêng.
   - Biến môi trường riêng (preview/production scope ở Vercel).
   - URL callback riêng (`uri_allow_list` Supabase).
   - Tài khoản + dữ liệu + hạn mức AI + logging + backup riêng.
   - Thiết kế hiện tại cho phép chuyển staging → production **không phải viết lại**.

4. **App-level Basic Auth guard:**
   - File: `lib/security/staging-guard.ts` (pure logic, không import `next/server` để test ở Node runtime).
   - Entry: `proxy.ts` gọi `evaluateStagingProtection` **TRƯỚC** `updateSession` Supabase.
   - 3 biến server-only: `STAGING_PROTECTION_ENABLED` (literal `"true"` mới bật), `STAGING_BASIC_AUTH_USER`, `STAGING_BASIC_AUTH_PASSWORD`.
   - Fail-closed: bật mà thiếu config → mọi request 401.
   - Timing-safe compare qua XOR byte-by-byte (TextEncoder + Uint8Array) — tương thích Edge Runtime. KHÔNG đổi runtime middleware.
   - 401 response có `WWW-Authenticate` + `X-Robots-Tag` + `Cache-Control: no-store`.
   - Cho qua → thêm `X-Robots-Tag: noindex, nofollow, noarchive` ở middleware.
   - Production KHÔNG set `STAGING_PROTECTION_ENABLED` → guard bypass hoàn toàn, hệ thống hoạt động như cũ.

5. **Test regression:** 36 case trong `tests/s2c3-staging-guard.test.ts`.

6. **Không mở rộng ngoài phạm vi:**
   - KHÔNG mutation Supabase (không set `disable_signup`, `uri_allow_list`, `site_url` trong task này).
   - KHÔNG deploy Vercel.
   - KHÔNG tạo/link project.
   - KHÔNG cài CLI.
   - KHÔNG tạo tài khoản/fixture.
   - KHÔNG đụng DNS/domain/hosting PA.

**Hệ quả:**
- PR Draft `chore/private-staging-guard` sẵn sàng merge trước vòng deploy. Code đã có guard, không ảnh hưởng production (biến tắt mặc định).
- Trước deploy staging, Codex phải giao thêm: (i) cài Vercel CLI, (ii) link project, (iii) set 4 env vars (3 staging + Supabase URL/anon/service-role/site-url), (iv) cấu hình Supabase `disable_signup=true` + `uri_allow_list`, (v) bootstrap tài khoản test, (vi) smoke test theo checklist §10 preflight.

**Tham chiếu:**
- `docs/SECURITY.md` §14 — mô tả đầy đủ guard behavior.
- `docs/ARCHITECTURE.md` §3 — row Staging + Production trong bảng Stack.
- `S2C3_PRIVATE_STAGING_PREFLIGHT.md` (ngoài repo) — bối cảnh preflight.

---

## Q076 — S2C3.5 Picker Platform vòng 1: class picker tái sử dụng RLS + student picker RPC migration 008 + QA-S2C3-001 doc deviation (2026-10-01)

**Người quyết:** Codex giao task Picker Foundation sau khi S2C3 UI vòng 2 phát hiện UX problem (form grant yêu cầu paste UUID).

**Bối cảnh:**
- UI vòng 2 (uncommitted trên UI worktree) có `GrantPermissionForm` yêu cầu paste UUID lớp/học viên — không thân thiện.
- Codex điều tra: `listClasses` CÓ sẵn (RLS lọc theo role) → dùng được cho class picker. `searchCandidates` KHÔNG đủ cho student picker (chỉ hoạt động với classId pre-set).
- RLS `profiles` chỉ cho admin + own → teacher KHÔNG select được profile của student khác → bắt buộc cần RPC bypass RLS kiểm scope ở DB.

**Quyết định thi hành:**

1. **Worktree + branch tách biệt:**
   - `chi-lan-huong-web-picker` branch `feat/s2c3-picker-platform` từ `78748d4` (origin/main sau merge PR #2 Brand UI).
   - Không đụng worktree UI (`chi-lan-huong-web-s2c3-ui`), không đụng worktree platform cũ (`chi-lan-huong-web-platform` ở `6b2d7fc`).

2. **Class picker — TÁI SỬ DỤNG, không RPC mới:**
   - Wrapper `searchClassCandidatesForLesson(filter)` trong `lib/lessons/candidates.ts`.
   - Dùng `createSupabaseServerClient` + `.from("classes").select("id, code, name").eq("status","active")`.
   - RLS tự lọc: admin thấy tất cả (`classes_select_admin`), teacher thấy class mình teach (`classes_select_teacher` qua `is_class_teacher(id)`).
   - Trả tối thiểu `{id, code, name}` — không description, dates, created_by.
   - Search escape wildcard `escapeIlikeLiteral` (TS); limit cap 50.

3. **Student picker — Migration 008 mới + wrapper:**
   - Migration `20261001120000_lesson_candidate_search.sql`.
   - 1 helper nội bộ `_escape_ilike_literal(TEXT)` INVOKER + IMMUTABLE (không grant client).
   - 1 RPC public `search_lesson_student_candidates(p_search TEXT, p_class_id UUID, p_limit INT)` DEFINER + STABLE.
   - Signature: trả `TABLE(student_id UUID, display_name TEXT, class_ids UUID[], class_codes TEXT[])`. KHÔNG trả email/phone/role/password.
   - Guard: `auth.uid()` + `is_active=TRUE` + `role ∈ {admin,teacher}` + teacher scope qua `class_memberships`.
   - Teacher scope: student phải thuộc ≥ 1 class active mà teacher đang teach active. Nếu `p_class_id`, teacher phải pass `is_class_teacher()`.
   - Validate input: search cap 100 chars, chặn control char (0x00-0x1F, 0x7F), hard cap 200 trước regex (chống DoS), escape `%` `_` `\` qua `_escape_ilike_literal`, limit clamp [1,50].
   - DISTINCT student + aggregate class_ids/class_codes trong scope (teacher không thấy class mình không phụ trách).
   - Order ổn định `display_name, student_id`.
   - KHÔNG dynamic SQL, KHÔNG log_audit (read-only), KHÔNG sửa migration 001-007.
   - REVOKE PUBLIC/anon/authenticated; GRANT EXECUTE TO authenticated chỉ cho RPC (helper 0 grant).

4. **Wrapper TypeScript `lib/lessons/candidates.ts`:**
   - Server-only (`import "server-only"`).
   - `normalizeClassCandidateFilter` + `normalizeStudentCandidateFilter` validate client-side.
   - `requireManagerSession()` guard trước Supabase client.
   - Parse response RPC + defense-in-depth filter row sai shape (lọc email/phone/role nếu lỡ trả).
   - Shape output: `LessonClassCandidate` (3 field) và `LessonStudentCandidate` (4 field).
   - Lỗi parse qua `LessonQueryError` + `mapPostgresError`.

5. **QA-S2C3-001 documentation deviation:**
   - Bối cảnh: contract vòng 1-2 nói "mọi file trong `lib/lessons/**` server-only" nhưng thực tế `types.ts` và `errors.ts` không có `import "server-only"` (chỉ types + mapping constant — không chạm DB/secret).
   - Quyết định: cho phép UI import `lib/lessons/types.ts` + `lib/lessons/errors.ts`. CHỈ các module truy vấn/mutation (`queries.ts`, `rpc.ts`, `candidates.ts`) bắt buộc server-only.
   - Không sửa code types/errors chỉ để khớp tài liệu cũ.
   - Cập nhật contract rõ ràng điều kiện.

6. **Test:**
   - `tests/migration-008-static.test.ts` — 30 case (helper + RPC signature + guard + search_path + grants + escape + no dynamic SQL + migration 001-007 SHA không đổi).
   - `tests/s2c3-picker-candidates.test.ts` — 26 case (normalize, escape, guard role, mock Supabase, parse shape, filter row sai).
   - `tests/S2C3_PICKER_INTEGRATION_PLAN.md` — 15 case canonical plan. **CHƯA CHẠY** (chờ Codex duyệt apply).

**Hệ quả:**
- UI vòng kế tiếp (Codex giao sau khi nghiệm thu) có thể dùng `searchClassCandidatesForLesson` + `searchStudentsInManagerScope` thay vì paste UUID.
- Migration 008 là migration mới đầu tiên sau S2C2 vòng 4; cần runtime verification trước khi apply chính thức.
- Cross-ref: Q075 (S2C3 vòng 2), Q073 (S2C2 vòng 4), Q070 (S2C2 vòng 1), docs/S2C3_PLATFORM_CONTRACT.md.

**Trạng thái:** CHƯA apply migration, CHƯA commit, CHƯA push. Chờ Codex nghiệm thu ZIP v1 (`chi-lan-huong-s2c3-picker-platform-v1.zip`).

---

## Q075 — S2C3 platform vòng 2: gia cố manager guard + guardrail + LessonQueryError.kind (2026-09-28)

**Người quyết:** Codex flag 5 nhóm lỗi/gia cố sau khi kiểm tra ZIP v1 (SHA `84012bb4…234a`); yêu cầu sửa TRƯỚC khi nghiệm thu.

**Bối cảnh:**
- Vòng 1: `getLessonListForManagement` + `getLessonDetail` SELECT `source_url` mà không guard role. RLS `lessons_select_student_via_permission` cho phép student SELECT hàng lesson active có LUP/LCP → student session có thể gọi nhầm 2 hàm này và nhận `source_url` mà không qua `record_lesson_view`. Phá vỡ contract "URL chỉ cấp qua audit ghi".
- Guardrail regex có cờ `/g` → giữ `lastIndex` giữa các `.test()` → có thể bỏ sót vi phạm.
- Detector `{0,200}` bị né được bằng chain dài.
- `LessonQueryError` chỉ có message → UI khó phân loại denied/conflict/not_found/error.
- `Boolean(r.is_public_warning)` sai — `Boolean("false") === true`.

**Quyết định thi hành:**

1. **Manager guard (`requireManagerSession()`):**
   - Server-only nội bộ `lib/lessons/queries.ts`.
   - Dùng `getSessionContext()` — chỉ cho `status="active"` AND `role ∈ {admin,teacher}`.
   - Chạy TRƯỚC `createSupabaseServerClient()`. Fail → throw `LessonQueryError` `kind="denied"`.
   - Áp cho `getLessonListForManagement` + `getLessonDetailForManagement` (đổi tên từ `getLessonDetail` để tránh UI import nhầm).
   - `getLessonListForStudent` / `getLessonClassPermissions` / `getLessonUserPermissions` KHÔNG cần guard (không trả `source_url` / `LessonRow`).
   - `callRecordLessonView` trong `rpc.ts` giữ nguyên — là đường duy nhất cấp `source_url` cho student.

2. **Guardrail detector rebuild:**
   - Bỏ cờ `/g` — không dùng regex có state.
   - Split content theo `;` hoặc dòng trống → mỗi statement scan độc lập.
   - Match `.from(<generic>?)("|'|\`<table>...\`)` + verify phần sau có `.<verb>(<generic>?)(`.
   - Thêm 13 detector self-test: cùng dòng / multi-line / chain > 200 ký tự / generic / backtick / single/double quote / KHÔNG false-positive `.select`/`.rpc` / không lastIndex leak.

3. **Test phân quyền query mới (`tests/s2c3-lessons-query-authorization.test.ts`):**
   - 5 role deny (anonymous / missing-profile / inactive / invalid-role / active student) — assert `LessonQueryError.kind === "denied"` VÀ `createSupabaseServerClient` KHÔNG bị gọi.
   - 2 role allow (active teacher / active admin) — assert Supabase client được tạo, `.from("lessons")` được gọi.
   - Rename check: source `queries.ts` KHÔNG có `getLessonDetail(?!For)` export.
   - Column set assert: `LESSON_COLUMNS_FOR_STUDENT` KHÔNG chứa `source_url`, `slug`, `created_by`, `updated_at`, `archived_at`.
   - Static export audit: mọi `.select(LESSON_COLUMNS_FULL)` phải có `await requireManagerSession()` phía trước.

4. **`LessonQueryError` refactor:**
   - Thêm `readonly kind: LessonQueryErrorKind = Exclude<LessonActionKind,"success">`.
   - Thêm `readonly fieldErrors?: Partial<Record<LessonFieldName, string>>`.
   - Helper `throwFromPostgres(err)` gọi `mapPostgresError(err)` một lần và throw đúng kind/message/fieldErrors.
   - Export type `LessonQueryErrorKind`.

5. **`callRecordLessonView` strict parse:**
   - `parseViewResult()` nội bộ với `typeof === "boolean"` cho `is_public_warning` (KHÔNG `Boolean(x)`).
   - `lesson_id`, `title`, `source_url` phải `typeof === "string"` VÀ length > 0.
   - Shape sai → trả `kind="error"` an toàn.
   - 11 case test bổ sung: true / false / "false" reject / "true" reject / empty source_url / empty lesson_id / lesson_id sai kiểu / title rỗng / title null / array rỗng / 42501 denied.

**Hệ quả:**
- Contract cấp cột: `source_url` chỉ đi qua manager guard hoặc `record_lesson_view`. Documented rõ "RLS bảo vệ HÀNG, application guard bảo vệ CỘT/LUỒNG" ở §0 contract.
- UI phải catch `LessonQueryError` và switch theo `err.kind` — KHÔNG parse `err.message`.
- Guardrail sẽ bắt được vi phạm dù chain dài, multi-line, generic type — không phụ thuộc file order.
- Cross-ref: Q074 (S2C3 vòng 1), Q073 (S2C2 vòng 4), `docs/S2C3_PLATFORM_CONTRACT.md` v2.

**Trạng thái:** Đang chờ Codex nghiệm thu ZIP v2 (`chi-lan-huong-s2c3-platform-review-v2.zip`). Chưa commit, chưa push, chưa merge.

---

## Q074 — S2C3 platform vòng 1: 2-session workflow + data-access layer + contract UI (2026-09-28)

**Người quyết:** Codex duyệt kế hoạch S2C3 platform sau khi nghiệm thu S2C2 (commit `e01800a`); phân công 2 phiên làm việc song song (platform + UI/UX) trên 2 branch tách biệt.

**Bối cảnh:**
- Phiên platform: xây pure server-only data-access layer trong `lib/lessons/**` từ base `e01800a`.
- Phiên UI: nghiên cứu UI/UX trên branch `feat/s2c3-ui-design` — không tác động ở vòng này.
- 8 RPC S2C2 (migration 007 SHA `d0d83e53…d80f88`) đã Codex nghiệm thu, không sửa migration.

**Quyết định thi hành:**

1. **Worktree:** tạo `/Users/macbook/Documents/AI/chi-lan-huong-web-platform` branch `feat/s2c3-platform` từ base `e01800a`. Không đụng branch/worktree UI.
2. **File platform tạo:**
   - `lib/lessons/types.ts` — types + constants + `LessonActionKind` (7 loại: success/validation_error/denied/conflict/not_found/error) + `RpcResult<T>` + `CreateLessonInput` + `UpdateLessonPatch`. KHÔNG `format.ts`, KHÔNG `mock.ts`.
   - `lib/lessons/errors.ts` — `mapPostgresError` + `mapUnknownError`; SQLSTATE + regex mapping DỰA CHÍNH XÁC vào migration 006/007 (bằng chứng grep). Trả `{ kind, message, fieldErrors? }`. KHÔNG lộ SQL/stack.
   - `lib/lessons/rpc.ts` — 8 wrapper (create/update/archive/grant×2/revoke×2/record_view). Session-scoped Supabase client. Không throw, trả `RpcResult<T>`.
   - `lib/lessons/queries.ts` — 6 query đọc + `normalizeLessonFilter` + escape utils. Sort cố định `created_at DESC, id DESC` (không nhận cột sort từ client). `getLessonListForStudent` KHÔNG trả `source_url`.
   - `docs/S2C3_PLATFORM_CONTRACT.md` — single source of truth cho UI.
   - `tests/s2c3-{no-direct-lesson-writes,lessons-rpc-shape,lessons-errors-map,lessons-queries-normalize}.test.ts` — 4 file test guardrail + unit.
3. **RLS-safe contract (III.3 Codex):** RLS `profiles` chỉ own + admin → teacher/student KHÔNG SELECT được profile khác. Giảm contract: BỎ `creator_name`, `grantor_name`, `student_name`, `class_code`, `class_name`, `active_student_count` khỏi vòng 1. UI muốn tên → admin tự join (bypass RLS) hoặc chờ RPC đọc riêng vòng sau. Không tạo migration mới.
4. **`LessonActionKind` bổ sung:** `conflict` cho `55P03` (optimistic lock — có bằng chứng migration 007 dòng 509-510, 582-583); `not_found` cho `P0002`/`23503`; `validation_error` cho `22023`/`23514`/`23505`/`23502`; `denied` cho `42501`; `success` khi ok; `error` GENERIC fallback.
5. **Không tạo `app/(dashboard)/*/lessons/actions.ts`** ở vòng platform — UI session tạo thin `"use server"` action gọi lại `@/lib/lessons/rpc`.
6. **Guardrail tự mở rộng:** scan `lib/lessons/**` + `app/(dashboard)/{admin,teacher,student}/lessons/**` + `components/lessons/**` (hoạt động khi thư mục chưa tồn tại). Cấm `.from(<lesson_table>).insert|update|delete|upsert`, cấm import `createSupabaseAdminClient`, cấm `SUPABASE_SERVICE_ROLE_KEY`.
7. **Merge strategy:** PLATFORM-FIRST. Platform merge trước → UI rebase lên main mới. UI dùng types + service thật từ `lib/lessons/**` (không mock trong production path).

**Hệ quả:**
- Contract vòng 1 giới hạn: UI không có tên (creator/class/student) qua platform layer — cần workaround admin-side hoặc chờ vòng sau.
- Guardrail sẽ tự cover UI ngay khi UI merge (không cần sửa test).
- 55P03 conflict path là first-class citizen: UI switch theo `kind === "conflict"` để force reload thay vì hiển thị error thô.
- Migration 001-007 SHA giữ nguyên (không đụng SQL, không apply lại).
- Cross-ref: `docs/S2C3_PLATFORM_CONTRACT.md`, Q073 (S2C2 vòng 4), Q070 (S2C2 vòng 1 RPC), Q066-Q069 (S2C1).

**Trạng thái:** Đang chờ Codex nghiệm thu ZIP v1 (`chi-lan-huong-s2c3-platform-review-v1.zip`). Chưa commit, chưa push, chưa merge.

---

## Q073 — S2C2 vòng 4: apply migration 007 + integration runtime 57/57 PASS (2026-09-26)

**Người quyết:** Codex duyệt apply sau khi nghiệm thu ZIP v3.
**Bối cảnh:** Vòng 3 khoá migration 007 SHA `d0d83e5321b835eba26fdd451653834a2f1c87bbd4f14d3dc24018810ad80f88`; Codex cho phép apply lên Supabase dev + chạy integration runtime.

**Quyết định thi hành:**

1. **Xác minh xuất phát:** HEAD `f40b726…` khớp, Node 24.21.0 (từ `.nvmrc`), migration 001-006 SHA giữ nguyên, migration 007 SHA khớp.

2. **Verify Supabase dev:** project ref `uumqymwawytbfmiryqeo` (không đụng project khác), DB service ACTIVE_HEALTHY, migration 001-006 objects nguyên (16/16 pre-007 function + 7/7 bảng), migration 007 objects chưa tồn tại (0/13 function).

3. **Apply migration 007 qua Composio** `SUPABASE_BETA_RUN_SQL_QUERY` (consistent với S2C1 vòng 4 — không dùng CLI migration flow):
   - Payload: JSON `{ref, query}` với query 43,926 char UTF-8.
   - Response: `successful: true`, DDL executed (13 CREATE FUNCTION + REVOKE/GRANT).
   - Không sửa migration trong lúc apply, không apply lại 001-006, không `db reset`, không drop schema, không `--force`.

4. **Verify catalog post-apply (đọc pg_proc/pg_policies/pg_default_acl, không grep):**
   - 5 helper: 4 SECURITY DEFINER (stable) + **1 SECURITY INVOKER + IMMUTABLE** (H5 `_validate_lesson_source_url`) — đúng vòng 3.
   - 8 RPC: SECURITY DEFINER + volatile + TABLE return đúng cho `record_lesson_view`.
   - 13/13 function có `search_path = public, pg_catalog`.
   - Helper H1-H5: 0 grant PUBLIC/anon/authenticated.
   - RPC R1-R8: chỉ `authenticated: EXECUTE`, không grant PUBLIC/anon.
   - Không có default privilege function-scope làm lộ client.
   - Migration 001-006 objects nguyên.

5. **Chạy integration test** `tests/s2c2-integration.sql` (57 case canonical):
   - Lần chạy đầu: 3 FAIL (T5, X1, I4).
   - Điều tra: 3 lỗi là test-harness assumption về RLS / same-transaction `now()`, KHÔNG phải migration bug.
     - **T5**: policy `audit_select_admin` trên `audit_logs` chỉ cho admin SELECT → teacher_1 không thấy audit row. Fix: chuyển claim sang admin trước `SELECT EXISTS`, đổi lại về teacher_1 sau.
     - **X1**: policies trên `lessons` chỉ cho creator/admin/enrolled SELECT → teacher_3 đọc `updated_at` ra NULL → RPC RAISE `Thiếu lesson_id hoặc expected_updated_at` (ERRCODE 22023) thay 42501. Fix: pre-fetch `v_ts` khi còn admin, rồi mới switch teacher_3.
     - **I4**: trigger `lessons_touch_updated_at` dùng `now()` = `transaction_timestamp()` (constant trong 1 tx) → 2 lần UPDATE trong cùng tx nhận cùng `updated_at` → không mô phỏng stale bằng đọc-lại-row. Fix: truyền `p_expected_updated_at = now() - interval '1 hour'` (KNOWN không khớp) → RPC RAISE `lock_not_available` 55P03 ngay double-check. Kiểm cùng semantic optimistic lock (server không apply write khi expected lệch), không phụ thuộc trigger.
   - Fix chỉ chạm `tests/s2c2-integration.sql` — **migration 007 SHA giữ nguyên** `d0d83e53…d80f88`.
   - Lần chạy thứ 2: **TOTAL=57 · PASS=57 · FAIL=0 · DEFERRED=0**. Fail-closed script không RAISE → xác nhận đủ canonical + không missing/extra.
   - Bao phủ 7 A + 7 T + 7 X + 6 S + 3 AN + 20 I + 4 V + 3 H.

6. **Concurrency runtime `pg_advisory_xact_lock`** — **STATIC VERIFIED / RUNTIME CONCURRENCY DEFERRED**. Static test đã verify (regex xác nhận lock TRƯỚC EXISTS-check + key kết hợp actor+lesson + xact scope + không session-level + không nuốt lỗi audit). Harness Composio 1 transaction, không tách 2 psql session — cần harness hai session để verify runtime race. Hoãn tới khi Codex cung cấp.

7. **Rollback verify:** 8/8 bảng post-ROLLBACK = 0, 0 trigger/function tạm, **13/13 migration 007 function preserved**. Rollback sạch tuyệt đối.

8. **Quality gates local (Node 24.21.0):** install / format:check / lint / typecheck / test (**690/690 PASS**) / build / git diff --check — tất cả PASS.

9. **Docs:** `docs/S2C2_INTEGRATION_RESULTS.md` (mới); cập nhật `PROJECT_STATUS.md`, `DECISIONS.md` (file này), `tests/s2c2-integration.sql`. `docs/S2C2_IMPLEMENTATION_RESULTS.md`/`S2C2_VONG_3_REPORT.md` giữ nguyên vì mô tả state pre-runtime vẫn đúng.

**Hệ quả:**
- Migration 007 apply trên Supabase dev. Integration 57/57 PASS. Migration 001-006 SHA không đổi.
- Không commit/push/deploy. Không cấu hình DNS/domain/hosting. Không tạo tài khoản/dữ liệu học viên thật. Không bắt đầu S2C3.
- Chờ Codex duyệt commit + chuyển S2C3.

## Q072 — S2C2 vòng 3: pin Node 24 + H5 SECURITY INVOKER + siết validation URL (2026-09-25)

**Người quyết:** Kỹ sư triển khai chính (Claude), theo brief Codex vòng 3.
**Bối cảnh:** Codex vòng 2 nghiệm thu và flag 3 điểm:
- Mục 2: 3 test glob API FAIL không thể coi là "pre-existing" khi chưa chứng minh; phải điều tra + fix.
- Mục 3: `_validate_lesson_source_url` chỉ xử lý chuỗi — không cần `SECURITY DEFINER`; đổi sang `SECURITY INVOKER`.
- Mục 4: Siết validation URL cover thêm authority rỗng (`https:///`, `https://?`, `https://#`), backslash, tab/newline dạng gây tách, protocol-relative, URL quá dài.

**Quyết định:**

1. **Mục 2 — Nguyên nhân gốc 3 test FAIL glob API là môi trường, không phải bug:**
   - Test dùng `import { glob } from "node:fs/promises"` — API Node 22+. Shell Claude Code khởi động Node 20.20.2 mặc định.
   - `package.json engines.node = ">=24.21.0 <25"` + `.nvmrc = 24.21.0` đã pin sẵn từ trước.
   - Vòng 2 báo `686/689 PASS` là do quên `nvm use` trong shell — code test không có lỗi.
   - Fix: chạy `nvm use 24.21.0` trước mọi lệnh. Không sửa source test, không skip, không xoá.
   - Kết quả vòng 3: **690/690 PASS** dưới Node 24 (36 file, 92 test cho migration-007-static.test.ts).

2. **Mục 3 — Helper H5 chuyển `SECURITY DEFINER` → `SECURITY INVOKER`:**
   - Hàm thuần xử lý chuỗi (btrim, char_length, position, split_part, regex ~/!~) — không đọc/ghi DB, không cần bypass RLS → đặc quyền tối thiểu = INVOKER.
   - Giữ `IMMUTABLE` (pure).
   - Giữ `SET search_path = public, pg_catalog` — bảo vệ khỏi caller có search_path độc hại (dùng `pg_catalog` functions).
   - Giữ `REVOKE ALL FROM PUBLIC, anon, authenticated` + KHÔNG `GRANT` — client không gọi trực tiếp.
   - RPC `SECURITY DEFINER` (owner postgres) vẫn gọi H5 được nhờ ownership: dưới definer, effective role là owner; owner có execute rights qua ownership dù bị REVOKE (REVOKE không tác động lên owner).
   - Static test bổ sung: describe "cấu trúc chung" chia `HELPERS_DEFINER` (H1-H4) + `HELPERS_INVOKER` (H5); test riêng verify H5 có `SECURITY INVOKER` + KHÔNG có `SECURITY DEFINER` + `IMMUTABLE` + `SET search_path`.

3. **Mục 4 — Siết validation URL:**
   - Thêm block `IF position('\' in v_url) <> 0 THEN RAISE 'backslash không hợp lệ'` — chặn URL bị escape sai/gây tách.
   - Thêm extract authority: `v_authority := split_part(v_url, '/', 3)` rồi cắt tại `?` và `#` → nếu `char_length = 0` → RAISE `authority rỗng`. Chặn `https:///path`, `https://?query`, `https://#fragment`.
   - Đổi kiểm prefix HTTPS strict sang `starts_with(v_url, 'https://')` (rẻ hơn regex + rõ ý định).
   - Regex `!~` giữ nguyên như double-check cuối cùng — bảo đảm charset an toàn.
   - Position `@` chuyển sang kiểm trên `v_authority` (đã trích) thay vì split lại trong biểu thức.
   - Integration cases bổ sung: I14 `https:///path`, I15 `https://?q=x`, I16 `https://#frag`, I17 backslash trong URL, I18 tab bên trong, I19 protocol-relative `//host`, I20 length >2048.

4. **Không tự HTTP crawl URL. Không tuyên bố URL "đã an toàn tuyệt đối".** Helper chỉ validation cú pháp.

5. **Không đụng migration 001-006** (6 SHA verify không đổi — dùng `shasum -a 256`).

**Hệ quả:**
- Migration 007 vòng 3. Integration CHƯA CHẠY (57 case canonical).
- Docs cập nhật: `docs/S2C2_IMPLEMENTATION_RESULTS.md` (section 0.1 mới), `docs/S2C2_VONG_3_REPORT.md` (báo cáo 14 mục), `PROJECT_STATUS.md`, `DECISIONS.md` (file này), `tests/S2C2_INTEGRATION_PLAN.md`.
- ZIP v3 tại `/Users/macbook/Documents/AI/chi-lan-huong-s2c2-review-v3.zip` (loại trừ `.git`/`node_modules`/`.next`/`coverage`/`.env*`/ZIP/DOCX/tsbuildinfo/next-env).
- Không commit/push/deploy. Không bắt đầu S2C3.

## Q071 — S2C2 vòng 2: sửa 3 mục Codex flag (revoke class OR-rule + URL validation helper + advisory lock view) (2026-09-22)

**Người quyết:** Kỹ sư triển khai chính (Claude), theo brief Codex vòng 2 (Q077).
**Bối cảnh:** Codex nghiệm thu ZIP v1 (SHA-256 `20afde9e…7b59d08`) chấp nhận thiết kế tổng thể nhưng flag 3 điểm sửa bắt buộc trước khi apply:
- Mục 2: `revoke_lesson_from_class` không đối xứng với `revoke_lesson_from_student` — teacher bị gỡ khỏi lớp mất khả năng thu hồi LCP mình đã cấp.
- Mục 3: Validation `source_url` chỉ dựa CHECK constraint DB — không kiểm được `javascript:`, userinfo `user:pass@`, whitespace, control chars ở tầng RPC; `update_lesson` đi đường vòng qua `p_patch` không cùng tuyến với `create_lesson`.
- Mục 4: `record_lesson_view` chống spam 60s bằng EXISTS-check + INSERT — hai request đồng thời của cùng `(actor, lesson)` có thể vượt cả EXISTS check song song rồi tạo 2 audit.

**Quyết định:**

1. **Mục 2 — `revoke_lesson_from_class` refactor đối xứng:**
   - Thay `PERFORM public._require_teacher_class_scope(p_class_id)` bằng cấu trúc OR:
     - `v_still_scope := public.is_class_teacher(p_class_id)`;
     - `SELECT granted_by INTO v_grantor FROM lesson_class_permissions WHERE ... AND revoked_at IS NULL`;
     - `IF NOT v_still_scope AND (v_grantor IS DISTINCT FROM v_uid) THEN RAISE 'insufficient_privilege'`.
   - Admin bypass giữ nguyên. No-op + no-audit khi không có active permission giữ nguyên.
   - Cases integration: `T7_TEACHER_REVOKE_CLASS_AS_GRANTOR_AFTER_REMOVED` (positive, teacher_1 bị `end_membership` khỏi class_1 vẫn revoke được LCP granted_by=self) + `X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR` (negative, teacher_3 IS creator nhưng không phải grantor + không phải teacher của class → 42501).

2. **Mục 3 — Helper H5 `_validate_lesson_source_url(TEXT) RETURNS TEXT`:**
   - SECURITY DEFINER, IMMUTABLE, SET search_path = public, pg_catalog.
   - REVOKE ALL FROM PUBLIC, anon, authenticated. KHÔNG GRANT (nội bộ).
   - `btrim` trước khi kiểm.
   - Ràng buộc: length ∈ [12, 2048]; regex `^https://[A-Za-z0-9._~%+-]+(:\d{1,5})?(/...)?(\?...)?(#...)?$`; không control chars (`[[:cntrl:]]`); không whitespace bên trong (`\s`); không userinfo (`position('@' in split_part(v_url,'/',3)) = 0`).
   - ERRCODE `check_violation` (23514) cho mọi lỗi validation; message tiếng Việt.
   - `create_lesson` gọi `v_url := public._validate_lesson_source_url(p_source_url)`; INSERT dùng `v_url` (đã trim). Meta audit bỏ `title`/`source_url`, chỉ giữ `slug` + `skill`.
   - `update_lesson`: nhánh `IF p_patch ? 'source_url'` gọi cùng helper (không đường vòng).
   - KHÔNG tự crawl URL. KHÔNG audit URL.
   - Cases: `I10_UPDATE_URL_HTTP_BLOCKED`, `I11_UPDATE_URL_JAVASCRIPT_BLOCKED`, `I12_URL_USERINFO_BLOCKED`, `I13_URL_TRIMMED_BEFORE_STORE`.

3. **Mục 4 — `record_lesson_view` advisory lock:**
   - Thêm `PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_lesson_id::text, 0))` NGAY TRƯỚC EXISTS-check 60s.
   - Transaction scope → tự release trên COMMIT/ROLLBACK (an toàn với connection pool).
   - Key kết hợp `(actor, lesson)` — hai request đồng thời cùng cặp serial hoá qua lock; các cặp khác vẫn chạy song song không deadlock.
   - Không dùng session-level `pg_advisory_lock` (dễ leak).
   - Không nuốt lỗi audit (không `EXCEPTION WHEN OTHERS`).

4. **Header migration 007:** bump comment "vòng 1 → vòng 2" + bổ sung 3 section chú thích (teacher revoke rule, anti-spam + advisory lock, source URL validation). SHA sẽ cập nhật khi ZIP v2.

5. **Tests:**
   - Static `tests/migration-007-static.test.ts`: 78 → 91 test (thêm 13 vòng 2 — helper H5 body + REVOKE, create/update dùng helper, meta audit không title/URL, revoke class OR-rule, advisory lock TRƯỚC EXISTS-check + không session-level + không nuốt lỗi audit). 91/91 PASS.
   - Integration `tests/s2c2-integration.sql`: 44 → 50 canonical case (thêm T7/X7/I10-I13). `H_FUNCTION_COUNT` cập nhật 4→5 helper. `v_expected_count` 44→50. CHƯA CHẠY (chờ apply vòng 2).

6. **Không đụng migration 001-006** (6 SHA verify không đổi). Không apply/commit/push/deploy/S2C3.

**Hệ quả:**
- Migration 007 sang vòng 2 (SHA-256 cần tính lại khi ZIP v2). Integration CHƯA CHẠY.
- Docs cập nhật: `docs/S2C2_IMPLEMENTATION_RESULTS.md` (thêm section 0/11, cập nhật 2.1/4/7/9/10), `PROJECT_STATUS.md`, `DECISIONS.md` (file này).
- Không commit/push/deploy. Không bắt đầu S2C3.

## Q070 — S2C2 vòng 1: RPC quản lý bài giảng + phân quyền + record_lesson_view (2026-09-24)

**Người quyết:** Kỹ sư triển khai chính (Claude), theo brief Codex S2C2.
**Bối cảnh:** S2C1 hoàn tất (commit `f40b726`, migration 006 apply dev, 74/74 integration PASS). S2C2 xây RPC nghiệp vụ + audit + record_lesson_view. Không UI (S2C3).

**Quyết định (Migration 007 — SHA `e6b7c2a820c4c9d3edf647c10ad500aac9f23209296b282cd0a44bce832b18e6`):**

1. **4 helper nội bộ** (KHÔNG grant client): `_require_active_lesson_manager`, `_require_lesson_owner_or_admin(uuid)`, `_require_teacher_class_scope(uuid)`, `_require_teacher_student_scope(uuid)`. Admin bypass ở H3/H4.

2. **8 RPC public** (GRANT authenticated):
   - `create_lesson(...)` → UUID (`created_by = auth.uid()`, source_type cứng `external_link`).
   - `update_lesson(uuid, expected_updated_at TIMESTAMPTZ, patch JSONB)` → TIMESTAMPTZ. Optimistic lock + payload rỗng bị chặn + whitelist keys không bao gồm `status/created_by/timestamps`.
   - `archive_lesson(uuid)` → UUID (idempotent, không audit khi đã archived).
   - `grant_lesson_to_class(uuid, uuid)` → UUID (idempotent, race-safe bằng partial unique index).
   - `revoke_lesson_from_class(uuid, uuid)` → UUID or NULL (no-op nếu không active).
   - `grant_lesson_to_student(uuid, uuid)` → UUID.
   - `revoke_lesson_from_student(uuid, uuid)` → UUID or NULL. **Teacher revoke rule (Codex mục 3.8):** teacher revoke được nếu creator lesson VÀ (student còn scope OR `granted_by=self`). Admin bypass.
   - `record_lesson_view(uuid)` → TABLE(lesson_id, title, source_url, is_public_warning).

3. **Anti-spam view (Codex mục 3.9):** cửa sổ 60s / user / lesson. Query `audit_logs` với index `(target_type, target_id, created_at DESC)` (migration 001). Nếu đã có audit trong cửa sổ → SKIP audit (không tạo bản ghi thứ hai), vẫn trả URL. Không tạo bảng analytics mới. Meta audit CHỈ `{source_type}`, không URL/token.

4. **Optimistic lock (Codex mục 3.3):** `update_lesson` yêu cầu `p_expected_updated_at`. Check `v_cur.updated_at IS DISTINCT FROM p_expected_updated_at` TRƯỚC UPDATE + `WHERE updated_at = p_expected_updated_at` (double-check race) → RAISE `lock_not_available` (SQLSTATE 55P03) nếu conflict.

5. **Audit fail-closed:** mọi RPC mutation `PERFORM log_audit` cùng transaction. Không `EXCEPTION WHEN OTHERS` bọc. Trigger fault injection trên `audit_logs` → RPC rollback (verify runtime bằng test I9 với marker `S2C2_I9_AUDIT_FAULT_INJECTED`).

6. **Actor server-set:** `created_by/granted_by/revoked_by = auth.uid()`. KHÔNG parameter `p_actor_id`/`p_created_by`/`p_granted_by`/`p_revoked_by`/`p_*_at`. Static test verify không tồn tại.

7. **Idempotency:** grant → nếu FOUND active permission, RETURN existing id + không audit. Revoke → nếu no active, RETURN NULL + không audit. archive → nếu status='archived', RETURN + không audit. `EXCEPTION WHEN unique_violation` chỉ để chống race, không nuốt lỗi khác.

8. **Test canonical (fail-closed):** 44 case = 7 A + 6 T + 6 X + 6 S + 3 AN + 9 I + 4 V + 3 H. Cuối script kiểm missing/extra/count mismatch + `FAIL > 0` + `DEFERRED > 0` + `PASS != expected` → RAISE.

9. **Không sửa migration 001-006** (6 SHA verify không đổi). Không dynamic SQL. Không import extension. Không dùng service-role trong đường ghi.

**Hệ quả:**
- Migration 007 CHƯA apply. Integration CHƯA CHẠY. Không có PASS runtime.
- Docs mới: `docs/S2C2_IMPLEMENTATION_RESULTS.md`, `tests/S2C2_INTEGRATION_PLAN.md`.
- Docs cập nhật: `PROJECT_STATUS.md`, `docs/DATABASE.md`, `docs/SECURITY.md` (§3.1j mới), `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`.
- Không commit/push/deploy. Không bắt đầu S2C3.

## Q069 — S2C1 vòng 4: apply migration 006 + integration runtime 74/74 PASS (2026-09-24)

**Người quyết:** Codex duyệt apply sau khi nghiệm thu ZIP v3.
**Bối cảnh:** Vòng 3 khoá migration 006 (SHA `77f1c688…7698d`); Codex cho phép apply lên Supabase dev + chạy integration runtime. Không sửa migration 006, không commit/push.

**Quyết định thi hành:**

1. **Gia cố harness trước apply (Codex vòng 4 mục 2):**
   - **H1_FUNCTION_COUNT (mục 2.1)**: bổ sung case runtime đếm chính xác 3 helper + 4 trigger = 7 function bằng `SELECT COUNT(*) FROM pg_proc WHERE proname IN (...)`. FAIL nếu thiếu hoặc thừa. Trước đây `FOR ... LOOP` chỉ duyệt function tồn tại — không FAIL khi thiếu.
   - **DEFERRED = 0 (mục 2.2)**: TỔNG KẾT bổ sung `IF v_defer > 0 THEN RAISE`. Chuyển S2C2 yêu cầu tất cả canonical case PASS, không DEFERRED.
   - Fail-safe cuối: `IF v_pass <> v_expected_count THEN RAISE`.
   - Canonical count cập nhật `73 → 74` (thêm `H1_FUNCTION_COUNT`).

2. **Sửa harness runtime (không đụng migration 006 SHA):**
   - Fixture `classes`: bảng migration 004 không có cột `archived_at` — sửa INSERT active + UPDATE archived thay vì INSERT archived trực tiếp (2 vị trí: setup Class Archived + TS6 archive Class 1).
   - Kiểu biến `v_temp_id UUID` không phù hợp cho `pg_proc.oid` — thêm `v_fn_oid OID` chuyên cho H1 loops.
   - `pg_temp.rec/pass/fail/defer` LANGUAGE sql (owner-only) bị `permission denied` khi test chuyển `SET LOCAL role anon/authenticated`. Sửa: LANGUAGE plpgsql + SECURITY DEFINER + GRANT USAGE pg_temp + EXECUTE cho anon/authenticated (transaction-scoped, rollback drops mọi thứ).

3. **Apply migration 006 (Codex vòng 4 mục 4):**
   - Gửi nguyên file (SHA `77f1c688…7698d`, 37,286 byte) qua `SUPABASE_BETA_RUN_SQL_QUERY` với `ref='uumqymwawytbfmiryqeo'`.
   - Không apply lại migration 001-005. Không dùng service-role trong source/log.
   - Verify catalog post-apply: 3 bảng + 3 helper + 4 trigger fn + 11 policy + RLS ENABLE+FORCE 3 bảng + grants `authenticated` chỉ SELECT + PUBLIC/anon 0.

4. **Chạy integration test (Codex vòng 4 mục 5):**
   - Gửi `tests/s2c1-integration.sql` qua `SUPABASE_BETA_RUN_SQL_QUERY`. BEGIN … ROLLBACK.
   - **Kết quả: TOTAL=74, PASS=74, FAIL=0, DEFERRED=0.** Canonical check khớp.
   - Bao phủ: 1 setup + 8 H1 + 3 H2 + 4 H3 + 4 A + 5 T + 7 S + 3 OV + 18 I + 9 R + 3 ARC + 8 TS = 73 + `H1_FUNCTION_COUNT` mới = **74**.

5. **Rollback verify (Codex vòng 4 mục 6):**
   - Read-only sau rollback: `lessons=0, lcp=0, lup=0, s2c1_classes=0, memberships=0, test_users=0, profiles=0, audit_logs=0`. Sạch tuyệt đối.
   - Migration 006 production objects vẫn nguyên: 3 bảng + 3 helper + 4 trigger fn + 11 policy.

6. **Docs (Mục 7):** `docs/S2C1_INTEGRATION_RESULTS.md` (mới); cập nhật `PROJECT_STATUS.md`, `DECISIONS.md` (file này), `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/S2C1_IMPLEMENTATION_RESULTS.md`, `tests/S2C1_INTEGRATION_PLAN.md`. Ghi rõ ngày apply, project ref, SHA, PASS/FAIL/DEFERRED, canonical count, bằng chứng rollback.

**Hệ quả:**
- Migration 001-005 SHA KHÔNG đổi. Migration 006 SHA vòng 3 (`77f1c688…7698d`) khớp bản đã apply.
- Không commit/push/deploy. Không tạo tài khoản/dữ liệu thật.
- Không bắt đầu S2C2 (chờ Codex phân công).

## Q068 — S2C1 vòng 3: fix 4 nhóm hành vi theo Codex nghiệm thu ZIP v2 (2026-09-23)

**Người quyết:** Kỹ sư triển khai chính (Claude), theo Codex nghiệm thu ZIP v2 (SHA `f102dd8d…8fe227`).
**Bối cảnh:** Codex vòng 3 phát hiện 4 nhóm sai:
- (II) TS3 hiện gọi `pg_temp.pass('TS3_TEACHER2_LESSON_CREATOR_SEES_OWN', ...)` như ghi chú, không có assertion — PASS giả.
- (III) Helper `is_teacher_of_student` không verify trạng thái hiện tại của target profile — tài khoản student có thể bị khoá sau khi permission/membership tạo, helper vẫn trả TRUE.
- (IV) H1 loop chỉ sweep 2 helper (`is_lesson_creator`, `can_current_user_view_lesson`), bỏ sót `is_teacher_of_student` vòng 2 thêm. Note "2 helper" / "6 function" sai.
- (V) Số case danh nghĩa 70 lệch runtime do `H2_ANON_ALL` là fallback, `SETUP_ARCHIVE_LIFECYCLE` chỉ ghi FAIL, TS3 PASS giả.

**Quyết định:**
1. **TS3 rewrite (Mục II)**: fixture `v_teacher_3` mới (teacher active, KHÔNG phụ trách lớp, KHÔNG là creator). Test `TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP`: cấp LUP student_a trên lesson_2 → chuyển session sang teacher_3 → SELECT LUP theo `id` → PASS khi `COUNT=0`. Không dùng `pass()` làm ghi chú.
2. **Helper target profile check (Mục III)**: bổ sung SELECT `role, is_active` vào biến target, kiểm `role='student' AND is_active=TRUE`. Fail-closed. Runtime test `TS8_TARGET_PROFILE_INACTIVE`: khoá profile student_a (giữ membership active) → teacher_1 phụ trách Class 1 không thấy LUP.
3. **H1 3 helpers (Mục IV)**:
   - `H1_HELPER_PUBLIC_LEAK` sweep 3 helper + kiểm cả PUBLIC (grantee=0) và anon.
   - **`H1_HELPER_AUTH_EXEC` mới**: verify authenticated có EXECUTE trên 3 helper; trigger function KHÔNG cấp EXECUTE cho PUBLIC/anon/authenticated.
   - `H1_SECDEF_SEARCH_PATH` sweep 7 function (3 helper + 4 trigger). Note cập nhật "7 function" thay "6".
   - `TS7` gộp existence + grants thành 1 case `TS7_HELPER_GRANTS` (không đếm trùng).
4. **Canonical case list + kiểm tổng (Mục V)**:
   - Xoá `H2_ANON_ALL` fallback. H2_ANON_LESSONS/LCP/LUP tự có PASS/FAIL branch với note nếu RLS cấm.
   - `SETUP_ARCHIVE_LIFECYCLE` → `H_SETUP_ARCHIVE_LIFECYCLE` có PASS branch (case thật).
   - Cuối script: `v_canonical CONSTANT TEXT[]` liệt kê **73 test_id**; kiểm missing/extra/count mismatch → RAISE EXCEPTION. `v_expected_count CONSTANT INT := 73`.
5. **Static test bổ sung (Mục VII)**:
   - Kiểm helper `is_teacher_of_student` có block verify target profile.
   - Kiểm H1 sweep 3 helper trong integration script (loop `p.proname IN (...)`).
   - Kiểm TS3 mới có SELECT COUNT assertion (không phải pass() ghi chú).
   - Kiểm TS8 tồn tại + có UPDATE `is_active = FALSE` + khôi phục fixture sau test.
   - Kiểm canonical harness có `v_expected_count`, `v_canonical`, message MISSING/EXTRA/COUNT mismatch.
   - Kiểm fixture teacher_3 không có INSERT class_memberships với role teacher.
6. **Docs (Mục VI)**: rà `tests/S2C1_INTEGRATION_PLAN.md`, `docs/S2C1_IMPLEMENTATION_RESULTS.md`, `PROJECT_STATUS.md`, `DECISIONS.md`, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`. Không tuyên bố runtime PASS; điều kiện chuyển S2C2 để ở thì tương lai. Cập nhật tổng canonical = 73 (thay 70).

**SHA migration 006 sau sửa:** `77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d` (thay `505924a2…d3b35` vòng 2).

**Hệ quả:**
- Migration 001-005 KHÔNG đổi SHA.
- Migration 006 CHƯA apply. Integration CHƯA CHẠY (không có PASS runtime).
- Không commit/push/deploy. Không tạo tài khoản/dữ liệu thật.
- Không bắt đầu S2C2.

## Q067 — S2C1 vòng 2: fix 4 nhóm hành vi theo Codex nghiệm thu ZIP v1 (2026-09-23)

**Người quyết:** Kỹ sư triển khai chính (Claude), theo Codex nghiệm thu ZIP v1 (SHA `a0fc72e8…a42e89`).
**Bối cảnh:** Codex nghiệm thu vòng 1 phát hiện 4 nhóm sai:
- (II) Fixture integration INSERT trực tiếp `status='archived'` mâu thuẫn với trigger `tg_validate_lesson_creator` — script không chạy được tới các case sau setup.
- (III) Trigger LCP/LUP chỉ chặn unset `revoked_at`; vẫn cho phép đổi timestamp, đổi `revoked_by`, unset `revoked_by`.
- (IV) `NEW.archived_at := now()` bị wrap trong `IF NEW.archived_at IS NULL` — client truyền timestamp giả bypass gán.
- (V) Policy LUP thiếu trường hợp teacher xem LUP của student trong lớp mình phụ trách (khi lesson do teacher khác tạo).

**Quyết định:**
1. **Sửa integration fixture (Mục II)**: INSERT lesson active + UPDATE archived để trigger tự set `archived_at`. Verify `archived_at IS NOT NULL` sau UPDATE. Không tắt trigger.
2. **Revoke immutable (Mục III)**: Nhánh `IF OLD.revoked_at IS NOT NULL THEN` — `revoked_at` và `revoked_by` immutable (cấm mọi thay đổi, kể cả đổi timestamp hoặc revoker). Nhánh `ELSE` chỉ chấp nhận (a) không transition hoặc (b) transition duy nhất với cả 2 trường NOT NULL hợp lệ. Rule đồng bộ NULL/NOT NULL fail-closed. Áp dụng đối xứng LCP + LUP.
3. **Server-set archived_at (Mục IV)**: `NEW.archived_at := now()` KHÔNG conditional. Client truyền gì cũng bị overwrite. Bổ sung immutable check khi `OLD.status='archived' AND NEW.status='archived'` — cấm đổi timestamp đã ghi.
4. **Helper `is_teacher_of_student(uuid)` + policy `lup_select_teacher_of_student` (Mục V)**: SECURITY DEFINER + STABLE + SET search_path + REVOKE PUBLIC + GRANT authenticated. Kiểm caller teacher active, target ≠ caller, ≥ 1 lớp active chung với target là student active. Policy USING `is_current_user_active() AND is_teacher_of_student(user_id)` — chống recursion RLS bằng helper.
5. **Static test bổ sung (Mục VII)**: kiểm semantics, không chỉ tìm chuỗi. Trích thân function bằng regex `FUNCTION public\.XXX\(\)[\s\S]*?\$\$;` rồi kiểm cấu trúc bên trong. Chống dynamic SQL + chống import http/plpython/plperl.
6. **Integration test bổ sung (Mục III/IV/V)**: R×9 + ARC×3 + TS×7 = 19 case mới. Tổng vòng 2: **70 case** (51 cũ + 19 mới). Vẫn CHƯA CHẠY — không được ghi PASS.
7. **Docs (Mục VI)**: sửa `tests/S2C1_INTEGRATION_PLAN.md`, `docs/S2C1_IMPLEMENTATION_RESULTS.md`, `PROJECT_STATUS.md` — không tuyên bố runtime PASS. `DECISIONS.md` giữ Q066 nguyên văn + thêm Q067 này. Không hồi tố.

**SHA migration 006 sau sửa:** `505924a2727dc7356916dc9625a0ef8505deb6893f88fd51f1b34731dd8d3b35` (thay `bb73dfb4…061f10` của vòng 1).

**Hệ quả:**
- Migration 001-005 KHÔNG đổi SHA (verify shasum).
- Migration 006 CHƯA apply. Integration CHƯA CHẠY.
- Không commit/push/deploy. Không tạo tài khoản/dữ liệu thật.
- Không bắt đầu S2C2.

## Q066 — S2C1 vòng 1: nền tảng dữ liệu bài giảng + phân quyền (2026-09-23)

**Người quyết:** Kỹ sư triển khai chính (Claude), theo yêu cầu Codex S2C1.
**Bối cảnh:** S2B2 đóng (commit `2a75833` + `998c328` deferred runtime). S2C1 xây lớp dữ liệu cho thư viện bài giảng — chỉ schema/RLS/helpers/test, chưa RPC, chưa UI, chưa apply lên Supabase dev.
**Quyết định (Migration 006 — SHA `bb73dfb4e621b5440481d511137ecc8f30a4437b85a2bb636171d93669061f10`):**

1. **3 bảng**: `lessons`, `lesson_class_permissions` (LCP), `lesson_user_permissions` (LUP). Theo Q028 (Codex A6) — tách bảng thay polymorphic.

2. **`lessons`**:
   - `title` + `slug` btrim, không rỗng; `slug` unique case-insensitive qua `LOWER(slug)`; charset `[a-z0-9-]`.
   - `skill` CHECK whitelist `{writing,vocabulary,grammar,listening,reading}` — không 'speaking' (Q002 + Q035).
   - `source_type` CHECK CỨNG `= 'external_link'` (MVP theo Q044) — KHÔNG giữ chỗ giả `internal_html`/`packaged` (Codex mục 4 "Không giữ chỗ giả cho tính năng chưa triển khai"). Bổ sung sau bằng migration mới.
   - `source_url` NOT NULL, CHECK regex `^https://…$` — chặn `http`, `javascript:`, `data:`, `file:`, `//` protocol-relative, và credential `user:pass@host`. Không hard-code allowlist `github.io` (Codex mục 4 — tài liệu chưa chốt allowlist; thiết kế cho phép bổ sung sau).
   - `is_public_warning` BOOLEAN DEFAULT TRUE.
   - Soft archive qua `status ∈ {active, archived}` + `archived_at` với CHECK lifecycle 2 chiều (đồng bộ pattern `classes` S2A). Không dùng `deleted_at`.
   - `created_by` FK profiles `ON DELETE RESTRICT` (đồng bộ S2A convention "bảo toàn lịch sử" — thay `CASCADE` của bản §3.3 gốc).

3. **LCP + LUP**:
   - FK `ON DELETE RESTRICT` cho lesson/class/user/granted_by/revoked_by (KHÔNG CASCADE — đồng bộ S2A).
   - Lifecycle: `revoked_at IS NULL` = active, `revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoked_at >= granted_at` = revoked. CHECK constraint hai chiều.
   - Partial unique index `(lesson_id, class_id|user_id) WHERE revoked_at IS NULL` — hỗ trợ cấp lại sau revoke; chặn 2 active cùng cặp.
   - LUP CHỈ cho `role='student' AND is_active=TRUE` — trigger chặn cấp cho admin/teacher/inactive.
   - LCP chỉ cho lesson active + class active.
   - `granted_by` immutable; không unset `revoked_at` (không "un-revoke").

4. **Helpers** (SECURITY DEFINER + STABLE + SET search_path + REVOKE PUBLIC + GRANT authenticated):
   - `is_lesson_creator(uuid)` — caller là creator?
   - `can_current_user_view_lesson(uuid)` — chống recursion RLS. Kiểm active profile + active lesson + (LUP active hoặc LCP active + class_memberships active với `membership_role='student'`).

5. **RLS ENABLE + FORCE cả 3 bảng**. `REVOKE ALL FROM PUBLIC, anon, authenticated` + `GRANT SELECT TO authenticated`. **Không có** policy INSERT/UPDATE/DELETE — đường ghi chính thức = RPC S2C2 (chưa xây).

6. **10 policy SELECT**:
   - `lessons_select_admin/teacher_own/student_via_permission`.
   - `lcp_select_admin/teacher_of_class/teacher_lesson_creator/student_in_class` (student chỉ khi lesson active + permission active).
   - `lup_select_admin/teacher_lesson_creator/own` (student chỉ chính mình).

7. **Quyền chồng lấp**: revoke một đường không mất quyền nếu đường kia còn active — do policy student check qua `can_current_user_view_lesson` với OR giữa 2 đường LCP/LUP.

8. **Audit view (S2C2 sẽ triển khai)**: RPC `record_lesson_view` (hoặc server action tương đương) phải ghi `log_audit('lesson.view', 'lesson', lesson_id, jsonb_build_object(...))` TRƯỚC khi trả URL. Meta: `actor_id` từ `auth.uid()`, lesson_id, timestamp server — không email, token, URL có query nhạy cảm. UI S2C3 hiện badge "Bài giảng công khai — không chia sẻ liên kết ra ngoài." Vì GH Pages là public, audit chỉ chứng minh mở qua hệ thống, KHÔNG ngăn chia sẻ URL — không tuyên bố bảo vệ hoàn toàn.

9. **Migration 001-005 KHÔNG đổi SHA**. Migration 006 không CREATE OR REPLACE / ALTER / DROP function/table/policy của các migration cũ. Test tĩnh `tests/migration-006-static.test.ts` (62 case) chống hồi quy.

10. **Integration test kế hoạch** tại `tests/S2C1_INTEGRATION_PLAN.md` + file SQL `tests/s2c1-integration.sql` — CHƯA CHẠY (chờ Codex duyệt migration → apply → integration). Fail-closed 3-way pattern giống S2B1 vòng 4. Fixture UUID cố định, `_test_epoch = transaction_timestamp()`, 51 case bao phủ H/A/T/S/OV/I.

**Hệ quả:**
- Docs mới: `docs/S2C1_IMPLEMENTATION_RESULTS.md`, `tests/S2C1_INTEGRATION_PLAN.md`.
- Docs cập nhật: `docs/DATABASE.md` §3.3 (thay CASCADE→RESTRICT, xoá internal_html/packaged giả, dùng status thay deleted_at), §4 (fix `class_members`→`class_memberships`), §5 (thêm ghi chú migration 006 chưa apply); `docs/SECURITY.md` §3.1i mới; `docs/ARCHITECTURE.md` §4.5 mới + §9 nhắc Q044 đã chốt; `docs/IMPLEMENTATION_PLAN.md` (thay S2C dự kiến bằng S2C1/S2C2/S2C3 rõ ràng, sửa `class_members` trong "Bảng dữ liệu liên quan"); `PROJECT_STATUS.md`.
- KHÔNG apply migration 006. KHÔNG commit/push. KHÔNG tạo tài khoản/dữ liệu thật trên Supabase dev. KHÔNG chuyển sang S2C2.

## Q001 — Kiến trúc tổng thể (2026-09-17, cập nhật vòng 2 & vòng 5)

**Người quyết:** Codex duyệt có điều kiện (vòng 1) → cập nhật (vòng 2 + vòng 5).
**Bối cảnh:** Dự án bắt đầu từ số 0, cần chọn stack.
**Quyết định:** Next.js **stable đã khoá trong dự án (hiện tại là 16.3.5)** với TypeScript strict + Supabase (Postgres + Auth + Storage) + Vercel + Cloudflare + Anthropic Claude.
**Sửa vòng 2:** Bỏ mô tả "PA Việt Nam giữ vai trò landing tĩnh, chạy song song Vercel theo đường dẫn". Chi tiết vai trò từng dịch vụ chuyển sang **Q013**.
**Sửa vòng 5 (Codex 2026-09-18):** không ghi cứng "Next.js 14" — S0 đã verify phiên bản stable tại thời điểm chạy và pin vào `package.json` + `pnpm-lock.yaml`. Bản đang khoá: **Next.js 16.3.5**. Nếu nâng cấp sau này, cập nhật cả lockfile + `DECISIONS.md`.
**Hệ quả:** Toàn bộ tài liệu `docs/*` bám theo stack này + Q013.

## Q002 — Loại Speaking khỏi phạm vi (2026-09-17)

**Người quyết:** Chủ dự án + Codex.
**Bối cảnh:** ieltsscience.fun có nhánh Speaking nhưng brief Chị Hương chỉ yêu cầu Writing.
**Quyết định:** Không triển khai Speaking. Không giữ chỗ cho Speaking trong DB, URL, prompt hay UI. Nếu sau này cần, sẽ đánh giá lại như một dự án mở rộng.
**Hệ quả:** Bỏ toàn bộ 6 page Speaking trong bảng đối chiếu; DB không có `speaking_*`.

## Q003 — Không đăng ký tự do, không link mời trong MVP (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** ieltsscience.fun có self-signup + link mời lớp. Brief Chị Hương yêu cầu nội bộ.
**Quyết định:** MVP chỉ có admin/teacher cấp tài khoản. Không có form đăng ký công khai. Không có link mời. Chuyển link mời sang **Giai đoạn 2**.
**Hệ quả:** Không cần captcha, không cần email verification chống spam; DB không có `invitations` trong MVP.

## Q004 — Bảo toàn phiên bản kết quả AI (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** AI chấm có thể sai, giáo viên phải sửa được, nhưng bằng chứng ban đầu phải giữ.
**Quyết định:** Bảng `ai_evaluations` **immutable** (append-only). Bảng `teacher_reviews` lưu bản đã sửa, có FK ngược về `ai_evaluations.id`, ghi `edited_by`, `edited_at`, `diff_json`. Không cho phép UPDATE/DELETE trên `ai_evaluations` (enforce bằng RLS + trigger).
**Hệ quả:** Xem chi tiết trong `docs/DATABASE.md`.

## Q005 — MVP không highlight lỗi inline (2026-09-17)

**Người quyết:** Chủ dự án + Codex.
**Bối cảnh:** Highlight inline (gạch chân trên từng từ) làm UI phức tạp, khó cho AI trả về ổn định.
**Quyết định:** MVP chỉ hiển thị **danh sách lỗi** gồm: đoạn/câu có lỗi, loại lỗi, giải thích, gợi ý sửa, ví dụ câu đã sửa. Chuyển highlight inline sang **Giai đoạn 2**.
**Hệ quả:** JSON schema `errors[]` giữ đơn giản; UI không cần thư viện annotation phức tạp.

## Q006 — MVP không OCR bài viết tay (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** OCR làm phát sinh: provider mới, storage ảnh, kiểm định độ chính xác, thời gian lưu.
**Quyết định:** MVP chỉ nhận **nhập text trực tiếp**. Upload ảnh viết tay chuyển sang **Giai đoạn 2**. DB có bảng `submissions.source_type = 'text' | 'handwriting'` để không phải migrate lại.
**Hệ quả:** Không cần Google Vision / Mathpix trong MVP. Không cần bảng `submission_images` trong MVP.

## Q007 — Prompt phải có versioning + quy trình duyệt (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** Prompt chấm là "trái tim" hệ thống; sửa trực tiếp production sẽ hỏng dữ liệu chấm.
**Quyết định:**
- Mỗi prompt có 4 trạng thái: `draft` → `testing` → `approved` → `retired`.
- Trạng thái `approved` mới được `criteria_sets` tham chiếu để chấm bài thật.
- Ghi `created_by`, `approved_by`, `activated_at`, `json_schema_version`, `test_cases_id`.
- Có nút "quay lại phiên bản trước" (không xoá phiên bản cũ).
**Hệ quả:** DB có bảng `prompt_versions` + `prompt_test_cases`. Xem `docs/DATABASE.md` và `docs/ARCHITECTURE.md`.

## Q008 — Bảo vệ bài giảng: chưa chốt phương án, phân tích 3 lựa chọn (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** GitHub Pages công khai, không thể bảo vệ hoàn toàn chỉ bằng auth trên site.
**Quyết định:** Ba phương án đã phân tích trong `docs/ARCHITECTURE.md` mục "Bảo vệ bài giảng". **Chưa chọn**. Sau khi có bản mẫu bài giảng thực tế + kiểm tra HTML/CSS/JS/media, sẽ chọn 1 phương án và ghi vào Q-xxx.
**Hệ quả:** MVP mặc định dùng **Phương án 1** (link GitHub Pages) với cảnh báo tường minh trên UI + audit log ai xem bài giảng nào. Không hứa "bảo vệ hoàn toàn".

## Q009 — Tiêu chí VSTEP: chờ Chị Hương duyệt chuyên môn (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** Brief cấm tự chốt tiêu chí VSTEP.
**Quyết định:** Trong `docs/REQUIREMENTS.md` và `docs/ARCHITECTURE.md`, mọi mục về tiêu chí VSTEP đều được đánh dấu `[CHỜ CHỊ HƯƠNG DUYỆT]`. Prompt chấm VSTEP sẽ ở trạng thái `draft` cho đến khi có bản duyệt chuyên môn.
**Hệ quả:** MVP có thể ra mắt IELTS trước; VSTEP có thể phát hành trong đợt riêng khi tiêu chí đã duyệt.

## Q010 — Consent theo NĐ 13/2023 là bắt buộc lần đầu đăng nhập (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** Học viên là công dân VN, dữ liệu học tập là dữ liệu cá nhân.
**Quyết định:** Trang `/consent` bắt buộc trước khi vào `/hoc`, `/writing`, `/quan-tri`. Có checkbox + nút "Đồng ý" + link tới `policy.md`. Ghi `consent_records(user_id, version, ip, ua, accepted_at)`. Học viên có quyền yêu cầu xoá dữ liệu (route `/tai-khoan/yeu-cau-xoa`).
**Hệ quả:** Bảng `consent_records` + trang consent nằm trong MVP S1.

## Q011 — Bảng đối chiếu tham chiếu, không sao chép (2026-09-17)

**Người quyết:** Chủ dự án.
**Quyết định:** Không sao chép tên "Writify", màu, logo, prompt, đề bài, hay UI cụ thể của ieltsscience.fun. Chỉ tham chiếu **cấu trúc chức năng** (student/teacher dashboard, kết quả có 4 tiêu chí, evaluation history…) là kiến trúc chuẩn ngành.

## Q012 — Loại hoàn toàn 9 hạng mục khỏi MVP (2026-09-17) — **THAY BỞI Q042 (vòng 5)**

**Người quyết:** Codex vòng 2 → cập nhật vòng 5 (2026-09-18).
**Danh sách chuyển sang Giai đoạn 2 (ghi rõ trong `docs/IMPLEMENTATION_PLAN.md`):**
1. Highlight lỗi trực tiếp trên từng từ/câu.
2. OCR bài viết tay.
3. Biểu đồ tiến bộ nâng cao.
4. Chế độ thi thử có đồng hồ.
5. Xuất Word + Google Docs.
6. Link mời tham gia lớp.
7. Chấm song song để hiệu chỉnh AI.
8. Tự đồng bộ bài giảng từ GitHub.
9. Chế độ thi VSTEP 2 phần trong 1 phiên.

~~Xuất PDF **có thể** làm trong MVP nếu không ảnh hưởng tiến độ (không bắt buộc).~~

**Sửa vòng 5:** Câu điều kiện "PDF nếu kịp tiến độ" đã bị **thay bởi Q042** — xuất PDF **và** Word đều là Post-MVP, không có đường tắt. Toàn bộ nhánh xuất báo cáo chuyển hẳn sang Post-MVP.

---

## Q013 — Kiến trúc tên miền (2026-09-17, cập nhật vòng 5)

**Người quyết:** Codex vòng 2 → cập nhật vòng 5 (2026-09-18).
**Bối cảnh:** Draft vòng 1 mô tả "trang chủ chạy PA Việt Nam, `/hoc /writing /quan-tri` chạy Vercel" — mô tả này sai kỹ thuật (DNS không route theo path).
**Quyết định (cập nhật vòng 5):**
- **Phương án ưu tiên (chốt MVP):** toàn bộ `levienlanhuong.com` (bao gồm `/`, `/hoc`, `/writing`, `/quan-tri`) chạy chung trên Vercel. Supabase quản lý tài khoản/DB/lưu trữ.
- **Cloudflare — giai đoạn đầu CHỈ quản lý DNS và bảo vệ tên miền** (proxy = DNS-only nếu chưa test tương thích). WAF/rate limit riêng của Cloudflare **chưa triển khai nếu chưa cần**; rate limit bắt buộc ở tầng ứng dụng/server (`docs/SECURITY.md` §7.1). Chỉ khi có ràng buộc rõ ràng và đã test proxy + SSL + callback Supabase mới bật WAF/proxy Cloudflare.
- **PA Việt Nam Enterprise 1:** chưa tham gia luồng chạy chính. Có thể giữ cho email, trang tạm, backup — sau khi kiểm tra tính năng gói (Q2).
- **Phương án phụ (không ưu tiên):** `levienlanhuong.com` PA + `app.levienlanhuong.com` Vercel — chỉ dùng nếu có ràng buộc hợp đồng/tài chính.
- **Không** dùng Cloudflare Worker reverse proxy theo path trong MVP.
**Hệ quả:** Cập nhật `docs/ARCHITECTURE.md` §2, §4, §11 (đã sửa vòng 2); vòng 5 chỉ tinh chỉnh phần Cloudflare.

## Q014 — Chi phí hạ tầng: phân tầng dev / preview / production (2026-09-17)

**Người quyết:** Codex vòng 2.
**Bối cảnh:** Draft vòng 1 ghi "Vercel Hobby + Supabase Free = 0đ đủ MVP" — sai định hướng vì (a) Vercel Hobby cho **cá nhân, phi thương mại**, (b) Supabase Free không đủ ổn định cho pilot.
**Quyết định:**
- Local development: không phát sinh phí.
- Preview / thử nghiệm kỹ thuật **cá nhân**: có thể dùng gói phù hợp sau khi kiểm ToS.
- Pilot & production **cho đơn vị**: **Vercel Pro** + **Supabase Pro**.
- Chi phí phải ghi giá thực tế + thuế **tại thời điểm đăng ký**, không lấy giá cache trong tài liệu.
- Mỗi lần đăng ký gói mới: ghi hoá đơn/screenshot vào DECISIONS với mã Q mới.
**Hệ quả:** Cập nhật `docs/ARCHITECTURE.md` §12; cập nhật `docs/IMPLEMENTATION_PLAN.md` chi phí S8.

## Q015 — Ràng buộc bắt buộc khi gọi AI (2026-09-17)

**Người quyết:** Codex vòng 2.
**Bối cảnh:** Draft vòng 1 nói "gửi bài vào hàng đợi rồi gọi Claude" — thiếu chi tiết an toàn.
**Quyết định:** 8 điều kiện bắt buộc cho mọi lần gọi AI:
1. Chỉ server gọi AI. API key không xuất hiện ở client.
2. Kiểm quota + trần chi phí trước khi tạo job. Vượt → 429, không enqueue.
3. Idempotency: mỗi request gắn `idempotency_key`; trùng key completed → dùng lại kết quả.
4. Timeout mỗi lần gọi AI: mặc định 90 giây.
5. Retry giới hạn: max 2 lần cho lỗi transient; không retry vô hạn.
6. Trạng thái công việc chuẩn hoá: `queued` → `processing` → `completed` | `failed`.
7. Log đầy đủ: model, `prompt_version_id`, tokens, cost, cache_hit, idempotency_key.
8. Không log nội dung bài viết học viên (chỉ `submission_id`).
**Hệ quả:** Cập nhật `docs/ARCHITECTURE.md` §7 chi tiết; cập nhật `docs/DATABASE.md` bảng `job_queue`; cập nhật `docs/SECURITY.md` mục AI.

## Q016 — Công nghệ hàng đợi CHƯA chốt — cần thử nghiệm (2026-09-17)

**Người quyết:** Codex vòng 2.
**Bối cảnh:** Không tự tuyên bố "đã dùng Supabase Edge Functions" khi chưa thử nghiệm.
**Quyết định:** Đây là **quyết định kiến trúc chưa chốt**. Trong S4 sẽ chạy spike so sánh 3 phương án:
- (a) `job_queue` trong Postgres + worker Vercel Cron/Edge Function.
- (b) Supabase Edge Functions + `pg_cron`.
- (c) Hàng đợi bên ngoài (QStash / Upstash).
Tiêu chí chọn: chi phí, độ trễ, khả năng scale, khả năng debug.
**Hệ quả:** `docs/ARCHITECTURE.md` §3 đánh dấu "cần thử nghiệm"; `docs/IMPLEMENTATION_PLAN.md` S4 có mục spike.

## Q017 — Package manager: pnpm (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:** Dùng **pnpm** cho toàn dự án. Lock version pnpm trong `package.json` field `packageManager`.

## Q018 — Runtime: Node.js 24 LTS (2026-09-17)

**Người quyết:** Codex vòng 2.
**Bối cảnh:** Draft vòng 1 đề xuất Node.js 20 LTS. Node.js 20 đã hết vòng đời hỗ trợ.
**Quyết định:**
- Runtime **Node.js 24 LTS**.
- Khóa phiên bản cụ thể trong `.nvmrc` (ví dụ `24.4.1`), không dùng chung chung "latest" hay chỉ "24".
- Khi cần nâng minor/patch, cập nhật `.nvmrc` + `engines` trong `package.json` + rerun CI.

## Q019 — Chuẩn code: bật ESLint + Prettier + TS strict + CI secret-scan; TẠM CHƯA Husky/lint-staged/commitlint trong S0 (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:**
- Bật: ESLint, Prettier, TypeScript strict mode, GitHub Actions CI, secret-scan trong CI (gitleaks).
- **Chưa cần** trong S0: Husky, lint-staged, commitlint. Chỉ bổ sung khi nhóm phát triển thực sự cần (khi có ≥2 người cùng commit hoặc gặp commit chuẩn).
**Hệ quả:** IMPLEMENTATION_PLAN S0 bỏ Husky/lint-staged/commitlint.

## Q020 — CI: GitHub Actions (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:** Dùng GitHub Actions cho CI (lint, typecheck, build, secret-scan). Vercel Preview khi đã có Vercel project (từ sau khi Q3 chốt tài khoản).

## Q021 — KHÔNG push GitHub / tạo repo online trước khi xác nhận tài khoản sở hữu (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:** S0 chỉ `git init` local. **Không** đẩy lên GitHub. **Không** tạo repository online. Chờ Q3 (chốt tài khoản GitHub cá nhân/tổ chức) và Q014 (chốt gói) rồi mới liên kết remote.

## Q022 — KHÔNG tạo tag phiên bản trước khi hoàn thành nghiệm thu S0 (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:** Không tag `v0.0.1-init` hay bất kỳ tag nào trước khi Codex nghiệm thu S0. Sau khi nghiệm thu S0 mới bàn về strategy versioning.

---

## Vòng 3 — Codex kiểm tra trực tiếp bộ tài liệu (2026-09-18)

## Q023 — Cache kết quả chấm phải scope theo học viên và bao gồm đề bài (2026-09-18)

**Người quyết:** Codex vòng 3 (A1).
**Bối cảnh:** Cache key vòng 2 chỉ gồm `normalized_text + criteria_set_key + prompt_version_id` và lowercase — có thể chia sẻ kết quả nhầm giữa học viên và bỏ qua thay đổi đề.
**Quyết định:**
- Cache **chỉ trong phạm vi cùng học viên** — không copy kết quả giữa hai học viên.
- Cache key bao gồm: `student_id`, `student_text` chuẩn hoá tối thiểu (chỉ line-ending + trim whitespace **cuối dòng**, KHÔNG lowercase), `exam_prompt_id`, `SHA256(exam_prompts.prompt_text)`, `criteria_set_id`, `prompt_version_id`, `schema_version`.
- 4 test bắt buộc: khác đề / khác học viên / khác chữ hoa hay dấu câu → không cache hit; cùng tất cả → cache hit.
**Hệ quả:** `docs/ARCHITECTURE.md` §8 viết lại; `docs/DATABASE.md` cột `submissions.cache_key` cập nhật comment; `docs/IMPLEMENTATION_PLAN.md` S4 thêm 4 test C1-C4.

## Q024 — Quota + trần chi phí BẮT BUỘC ở S4 (2026-09-18)

**Người quyết:** Codex vòng 3 (A2).
**Bối cảnh:** Không được để tới S7 mới bảo vệ chi phí trong khi S4 đã gọi AI thật.
**Quyết định:**
- Migration `quotas`, `cost_limits`, `ai_usage_logs` phải có trong S4.
- Middleware kiểm quota + trần cost/ngày + trần cost/tháng **trước khi enqueue**, chạy trong transaction hoặc dùng advisory lock để tránh race condition.
- S7 chỉ xây UI báo cáo + form chỉnh quota; **không** phải "bắt đầu bảo vệ".
**Hệ quả:** `docs/IMPLEMENTATION_PLAN.md` S4 + S7 viết lại; `docs/SECURITY.md` §12 điểm 3 nhấn mạnh transaction.

## Q025 — Khóa quyền chỉnh sửa hồ sơ (2026-09-18)

**Người quyết:** Codex vòng 3 (A3).
**Quyết định:**
- Học viên/giáo viên **không được UPDATE** trực tiếp vào `profiles`.
- Việc đổi `full_name`, `phone` chỉ qua RPC `update_own_profile` (SECURITY DEFINER, chỉ SET đúng 2 cột).
- Đổi `role`, `is_active`, `mfa_enrolled`, `metadata` **chỉ qua admin API server-side** dùng `SUPABASE_SERVICE_ROLE_KEY`.
- `SUPABASE_SERVICE_ROLE_KEY` chỉ import trong module server-only.
- Test bắt buộc: học viên gửi `UPDATE profiles SET role='admin'` → DB/API từ chối.
**Hệ quả:** `docs/DATABASE.md` §3.1 viết lại RLS + RPC + trigger; `docs/IMPLEMENTATION_PLAN.md` S1 thêm test.

## Q026 — Ràng buộc prompt versioning đầy đủ (2026-09-18)

**Người quyết:** Codex vòng 3 (A4).
**Quyết định:**
- Trigger `check_active_prompt_status` verify: tồn tại + status=approved + criteria_set_id khớp; NULL không lọt qua.
- Cùng `criteria_set_id` chỉ có 1 prompt approved (unique partial index).
- Không sửa nội dung prompt đã approved/retired (trigger).
- Kích hoạt qua RPC `activate_prompt_version` chạy trong 1 transaction (retire cũ + activate mới + update criteria_sets).
**Hệ quả:** `docs/DATABASE.md` §3.7 mở rộng.

## Q027 — Teacher review dùng unique partial index (2026-09-18)

**Người quyết:** Codex vòng 3 (A5).
**Quyết định:**
- Bỏ constraint `EXCLUDE` (cần extension `btree_gist`).
- Dùng `CREATE UNIQUE INDEX uniq_one_final_review_per_submission ON teacher_reviews(submission_id) WHERE is_final = TRUE`.
- Quy trình sửa lại đóng gói trong RPC `submit_teacher_review` chạy trong 1 transaction; nếu lỗi → rollback tự động, không mồ côi.
**Hệ quả:** `docs/DATABASE.md` §3.10 viết lại; `docs/IMPLEMENTATION_PLAN.md` S5 giữ nguyên nhưng test constraint đổi.

## Q028 — Tách bảng phân quyền (Codex A6) (2026-09-18)

**Người quyết:** Codex vòng 3 (A6).
**Quyết định:**
- Bỏ `lesson_permissions(scope_type, scope_id)` polymorphic.
- Thay bằng: `lesson_class_permissions(lesson_id, class_id)` và `lesson_user_permissions(lesson_id, user_id)` — có FK CASCADE + UNIQUE đầy đủ.
- Tương tự: `assignment_targets` → `assignment_class_targets` + `assignment_user_targets`.
- RLS + kiểm quyền teacher chủ nhiệm lớp trước khi INSERT `assignment_class_targets`.
**Hệ quả:** `docs/DATABASE.md` cập nhật; `docs/IMPLEMENTATION_PLAN.md` S2 + S3 cập nhật.

## Q029 — JSON schema kết quả AI thắt chặt (2026-09-18)

**Người quyết:** Codex vòng 3 (A7).
**Quyết định:**
- `additionalProperties: false` mọi object.
- Bỏ `metadata` khỏi output AI — server tự thêm (provider, model, tokens, cost, generated_at, prompt_version_id, cache_hit, idempotency_key). Nếu AI trả metadata → validator strip + log warning.
- Bỏ `scale` object khỏi output AI — dùng `scale_min/max/step` từ `criteria_sets` để validate điểm; kiểm `(score-min) % step == 0`.
- Giới hạn: `errors` maxItems=40, `excerpt` maxLength=500, tổng output ≤ 32 KB, criteria maxItems=6.
- Validate `criteria[].key` đúng và đủ theo `criteria_set_key`.
- Validate `errors[].excerpt` phải là substring của `student_text` (nếu không → retry strict_mode).
- `lesson_recommendations` **bỏ** khỏi output AI hoàn toàn (chuyển Post-MVP theo A13).
- `raw_response` mặc định NULL; chỉ ghi khi env `AI_DEBUG_RAW=true` (dev/staging), TTL 7 ngày.
**Hệ quả:** `docs/ARCHITECTURE.md` §5 viết lại; `docs/DATABASE.md` §3.9 update `raw_response`.

## Q030 — Phòng vệ prompt injection (2026-09-18)

**Người quyết:** Codex vòng 3 (A8).
**Quyết định:** 6 yêu cầu (phân tách vùng, chỉ dẫn cứng, không tool, chỉ JSON, test injection, không log nội dung). Chi tiết `docs/ARCHITECTURE.md` §7.5.

## Q031 — Backup và chi phí chính xác (2026-09-18)

**Người quyết:** Codex vòng 3 (A9).
**Quyết định:**
- Supabase Pro có daily backup 7 ngày; **PITR là add-on trả phí riêng, không mặc định đi kèm**.
- **MVP/pilot KHÔNG mua PITR**.
- Storage object không được backup cùng DB — cần backup Storage riêng.
- Backup ngoài phải upload sang **tài khoản/nơi lưu trữ tách biệt** với Supabase, không cùng project.
- Chi phí phân tách: nền tảng (Vercel Pro + Supabase Pro) + AI theo usage; PITR/Sentry trả phí và add-on là tuỳ chọn, không cộng mặc định.
**Hệ quả:** `docs/ARCHITECTURE.md` §10 + §12; `docs/SECURITY.md` §9.

## Q032 — Tuân thủ pháp lý là thiết kế sơ bộ, phải luật sư duyệt (2026-09-18)

**Người quyết:** Codex vòng 3 (A10).
**Quyết định:**
- Ghi rõ tài liệu là **thiết kế kỹ thuật sơ bộ**, chưa phải ý kiến pháp lý.
- Consent màn hình **không đủ** để tuyên bố tuân thủ NĐ 13/2023.
- Không tự ghi "30 ngày" khi chưa có căn cứ đã kiểm tra.
- Câu hỏi bắt buộc: học viên có người dưới 16 tuổi không? Nếu có → phải có quy trình đồng ý phù hợp từ cha/mẹ/người giám hộ trước pilot.
- Không thu CCCD/ngày sinh nếu chưa có mục đích nghiệp vụ hợp pháp.
- Việc cần đánh giá pháp lý: vai trò bên kiểm soát/xử lý, DPIA, chuyển dữ liệu ra nước ngoài, SOP tiếp nhận đồng ý/xoá dữ liệu, thời hạn lưu, xử lý sự cố.
**Hệ quả:** `docs/SECURITY.md` §5 viết lại; `docs/REQUIREMENTS.md` §4.2 thêm cảnh báo.

## Q033 — Cloudflare + rate limit tách rõ (2026-09-18)

**Người quyết:** Codex vòng 3 (A11).
**Quyết định:**
- Giai đoạn đầu Cloudflare **chỉ quản lý DNS**.
- Rate limit **bắt buộc ở tầng ứng dụng/server** (middleware Next.js + kiểm quota DB).
- Cloudflare WAF/proxy chỉ được ghi "đang hoạt động" sau khi đã cấu hình + thử tương thích với Vercel custom domain, SSL, callback Supabase, upload, API.
- Không phụ thuộc duy nhất vào Cloudflare cho endpoint AI.
**Hệ quả:** `docs/ARCHITECTURE.md` §11.2b; `docs/SECURITY.md` §7.1.

## Q034 — S0 và phiên bản công nghệ (2026-09-18)

**Người quyết:** Codex vòng 3 (A12).
**Quyết định:**
- Không hardcode "Next.js 14" — S0 verify phiên bản stable hiện hành và pin lockfile.
- Không hardcode phiên bản Node.js 24.x cụ thể trong tài liệu — S0 dùng phiên bản thật đang cài + ghi vào `.nvmrc` + báo cáo.
- Bỏ `NEXTAUTH_SECRET` khỏi `.env.example` (dùng Supabase Auth).
- Bỏ `SENTRY_DSN` khỏi S0 (Sentry chưa cài).
- shadcn/ui chỉ init cấu hình, không cài hàng loạt.
- Không dùng `act` chỉ để giả lập GitHub Actions nếu máy chưa có.
**Hệ quả:** `docs/ARCHITECTURE.md` §3; `docs/SECURITY.md` §4.2; `docs/IMPLEMENTATION_PLAN.md` S0.

## Q065 — S2B2 vòng 2: sửa 4 nhóm hành vi Codex flag (2026-09-23)

**Người quyết:** Codex nghiệm thu vòng 1 ở mức cấu trúc, flagged 4 nhóm cần sửa.
**Bối cảnh:** Vòng 1 xây được UI + 6 RPC binding + test cấu trúc; nhưng có 4 lỗi hành vi thực tế: candidate limit trước filter, `.or()` không escape đủ ký tự đặc biệt, thiếu `router.refresh()` + try/catch cho mutation/search, dead prop `refreshOnSuccess`.
**Quyết định:**

**Mục I — Candidate exclude-before-limit:**
1. Đẩy `.not("id", "in", (...))` xuống PostgREST TRƯỚC `.limit(25)` → Postgres lọc rồi mới cắt. Chống trường hợp 25 người đầu bảng đã trong lớp → kết quả rỗng.
2. Giới hạn `MAX_EXCLUDE_IDS = 500` UUID cho URL length (~18KB, dưới ngưỡng ~32KB Supabase Cloud/Nginx). Vượt → `ClassQueryError` friendly, đề xuất Codex duyệt RPC đọc chuyên dụng. KHÔNG tự lách bằng service-role hay migration.
3. UUID regex strict → chống injection ký tự lạ vào chuỗi `.in()`.

**Mục II — .or() escape đầy đủ:**
1. Tách 2 tầng: `escapeIlike()` cho SQL wildcard (`\`, `%`, `_`) và `wrapForOrValue()` cho PostgREST quote (`"..."` + escape `\` `"` trong string). `buildSearchOrFilter(search)` kết hợp.
2. Chuỗi truyền vào `.or()` giờ luôn wrap trong dấu nháy đôi → `,`, `(`, `)`, `"`, `'` không phá cấu trúc.
3. Test kiểm CHUỖI THỰC TẾ được truyền vào `.or()` với input `A,B`, `50%`, `(A)"B`, `\`, tiếng Việt — verify không có dấu phẩy/ngoặc "thoát khỏi" quotes.
4. Không dùng approach "xoá âm thầm ký tự hợp lệ" — tên lớp có ký tự đặc biệt vẫn tìm được.

**Mục III — UI refresh + error handling:**
1. `ConfirmActionButton` và `CandidatePicker` gọi `router.refresh()` sau mutation thành công → Server Component render lại danh sách thành viên/lớp ngay, không cần F5.
2. Xoá prop `refreshOnSuccess` (dead prop) — hành vi mặc định LUÔN refresh khi thành công.
3. Try/catch bao quanh `action(...)` VÀ `searchCandidatesAction(...)` — exception ngoài dự kiến → `GENERIC_ACTION_ERROR`/`GENERIC_SEARCH_ERROR` tiếng Việt, không lộ stack.
4. `abortedRef` set true khi dialog đóng → callback của request bay không setState nữa (chống stale update sau khi dialog đóng).
5. `seqRef` tăng dần → callback cũ bị trượt.
6. Chống bấm lặp: `isSubmitting` (từ `useTransition`) + `disabled` + guard `if (isSubmitting) return` ở 3 vị trí + `closeOnBackdrop={!isSubmitting}`.
7. `setLoading(false)` trong `finally` → không kẹt spinner khi throw.
8. Không đóng dialog khi mutation thất bại — người dùng chỉnh lại và bấm lại.
9. Module mới `app/(dashboard)/admin/classes/error-messages.ts` chứa 2 message tiếng Việt.

**Mục IV — Design token + docs:**
1. Bỏ hex hardcode `#EEF4F9` trong `candidate-picker.tsx`. Thêm token `--color-brand-navy-tint` vào `globals.css`. Token đặt tên semantic để palette đổi sang tông tím trong tương lai không phá component.
2. Grep repo: không còn hex hardcode nào trong `app/(dashboard)/admin/classes/**` hoặc `lib/classes/**`.
3. Docs (S2B2_IMPLEMENTATION_RESULTS.md) phân biệt rõ 4 cấp kiểm thử: (1) code/build, (2) component tự động, (3) tích hợp DB, (4) trình duyệt thực tế. Cấp 4 chưa chạy — không tuyên bố đã chạy.

**Test mới (3 file, +34 test → tổng 516/516):**
- `tests/s2b2-candidate-search.test.ts` (4 test) — mock supabase, verify exclude-before-limit.
- `tests/s2b2-search-filter-escape.test.ts` (14 test) — kiểm chuỗi thực tế truyền vào `.or()`.
- `tests/s2b2-ui-behavior.test.ts` (16 test) — source pattern verifier cho `ConfirmActionButton` + `CandidatePicker`: router.refresh, try/catch, abortedRef, seqRef, isSubmitting guard, finally setLoading, refreshOnSuccess đã xoá, error-messages module unit test.

**Hệ quả:**
- Migration 001-005 không đổi SHA.
- Không tạo migration mới.
- Không service-role, không ghi trực tiếp bảng.
- Docs cập nhật: `docs/S2B2_IMPLEMENTATION_RESULTS.md` (vòng 2), `PROJECT_STATUS.md`, `DECISIONS.md` (file này).
- Chưa commit/push/deploy — chờ Codex nghiệm thu ZIP v2.

## Q064 — S2B2 vòng 1: UI quản lý lớp gọi 6 RPC S2B1 (2026-09-23)

**Người quyết:** Kỹ sư triển khai chính (Claude), theo yêu cầu Codex.
**Bối cảnh:** S2B1 hoàn tất — migration 005 đã apply dev, 6 RPC admin sẵn sàng ghi. Cần dựng UI quản lý lớp cho admin để chị Hương thao tác thực tế trước khi mở giao bài / bài giảng.
**Quyết định:**
1. **Route:** 4 route dưới `/admin/classes` — danh sách (`/admin/classes`), tạo (`/admin/classes/new`), chi tiết (`/admin/classes/[classId]`), sửa (`/admin/classes/[classId]/edit`). Không tạo route `/teacher/classes` mới trong S2B2 — placeholder giữ nguyên.
2. **Đường đọc:** `createSupabaseServerClient()` (session cookie admin) → RLS `classes_select_admin` / `memberships_select_admin` / `profiles_select_admin`. Đủ để đọc classes, memberships (mọi status), profiles (candidate teacher/student). Không cần RPC đọc mới, không nới lỏng RLS.
3. **Đường ghi:** 6 RPC S2B1 gọi qua `lib/classes/rpc.ts` bằng `createSupabaseServerClient()`. `auth.uid()` trong RPC = admin. Không service-role. `RpcResult<T>` (không throw).
4. **Server actions:** `app/(dashboard)/admin/classes/actions.ts` + `candidate-actions.ts` — 2 lớp guard (`getSessionContext()` action layer + `_require_admin()` DB layer). Không nhận `actor_id`/`created_by`/`timestamp` từ client.
5. **Ánh xạ lỗi tập trung:** `lib/classes/errors.ts` với SQLSTATE table + message pattern rules. Không lộ SQL/stack/schema/service key.
6. **Component chung mới:** `Dialog` (WAI-ARIA + focus trap + ESC), `Select`, `Textarea`. Dùng portal `createPortal` cho dialog.
7. **UX**:
   - Confirm dialog cho lưu trữ + kết thúc phân công + kết thúc tham gia; label cụ thể (không "OK").
   - Không optimistic update cho archive/end_membership — đợi RPC + revalidatePath.
   - Debounce 300 ms cho search filter + 250 ms cho candidate picker; race-safe qua seqRef.
   - Mobile: bảng đổi thành card list. Dialog full-width bottom sheet trên mobile.
   - `beforeunload` cảnh báo dirty form edit.
8. **Test:** 8 file test mới (74 test) bao phủ role guard × 6 action, RPC binding, error mapping, filter normalization, no-direct-writes, no-client-service-role, admin layout guard, route exist, format helpers. Tổng 482/482 PASS.
9. **Không làm:** S2B2 UI trong S2B2 — bulk operation, restore archived class, teacher-side UI, giao bài, bài giảng, audit UI. Không migration mới.
**Hệ quả:**
- Docs mới: `docs/S2B2_IMPLEMENTATION_RESULTS.md`.
- Docs cập nhật: `PROJECT_STATUS.md`, `DECISIONS.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/SECURITY.md`.
- Migration 001-005 không đổi SHA. Migration 005 không re-apply.
- Chưa commit, chưa push, chưa deploy — chờ Codex nghiệm thu ZIP review.

## Q063 — S2B1 vòng 4: sửa mốc transaction_timestamp() + apply migration 005 + 55/55 integration PASS (2026-09-22)

**Người quyết:** Codex, sau khi review S2B1 vòng 3.
**Bối cảnh:** Vòng 3 flagged 1 lỗi mốc thời gian: `_test_epoch` dùng `clock_timestamp()` — muộn hơn `audit_logs.created_at DEFAULT now()` (= `transaction_timestamp()`) → filter `created_at >= started_at` có thể bỏ sót audit thật.
**Quyết định:**
1. **Sửa `_test_epoch` dùng `transaction_timestamp()`** thay `clock_timestamp()`. Migration 005 không đổi (chỉ integration test và comment).
2. **Preflight Supabase dev** (`chi-lan-huong-web-dev` / `uumqymwawytbfmiryqeo`): `ACTIVE_HEALTHY`, 2 bảng S2A tồn tại, 7 function S2B1 chưa tồn tại, 0 H3 fixture leak, 0 dữ liệu test.
3. **Apply migration 005** nguyên vẹn (SHA `7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817`). Catalog verify: 7 function xuất hiện đúng owner postgres, `prosecdef=true`, `search_path=public, pg_catalog`. PUBLIC/anon không EXECUTE cả 7. authenticated EXECUTE đúng 6 RPC (KHÔNG `_require_admin`). `log_audit` + 5 trigger không grant. Default ACL không đổi.
4. **Chạy `tests/s2b1-integration.sql`**: **55/55 PASS, 0 FAIL, 0 DEFERRED**. Chi tiết:
   - H1: 25 audit fixture, meta không PII.
   - H2: 25 audit fixture, all actor_id = admin_a (IS DISTINCT FROM).
   - H3: exception đúng nguồn (SQLSTATE=P0001 + marker S2B1_H3_AUDIT_FAULT_INJECTED); class LOP-H3 không tồn tại; audit không tăng; function + trigger fixture đã dọn.
   - I1: 7 audit class.create; I2: 2 audit membership.assign_teacher.
   - I3: I1+I2+H3 PASS → đủ điều kiện chuyển C16(S2A) sang PASS.
5. **Post-rollback verify**: 0 fixture (classes/memberships/audit/users), 0 H3 leak, 7 RPC production vẫn tồn tại. Rollback sạch tuyệt đối.
6. **Fix bên trong integration SQL**: `has_function_privilege('PUBLIC', ...)` không hoạt động trên Supabase — Postgres không nhận uppercase. Thay bằng `aclexplode(...) WHERE grantee = 0 AND privilege_type = 'EXECUTE'` cho H4.
7. **Cập nhật C16(S2A) DEFERRED → PASS** trong `docs/S2A_INTEGRATION_RESULTS.md` kèm dẫn chiếu `docs/S2B1_INTEGRATION_RESULTS.md`. Không sửa/che lịch sử trước.
**Hệ quả:**
- Migration 005 apply lên dev; SHA nguyên vẹn.
- Số RPC production trên dev: 7 (`create_class`, `update_class`, `archive_class`, `assign_teacher`, `add_student`, `end_membership`, `_require_admin`).
- Docs mới: `docs/S2B1_INTEGRATION_RESULTS.md`.
- Docs cập nhật: `docs/S2A_INTEGRATION_RESULTS.md`, `PROJECT_STATUS.md`, `DECISIONS.md`.
- Chưa commit, chưa push, chưa deploy, chưa làm UI S2B2.

## Q062 — S2B1 vòng 3: H3 provenance + H1/H2 giới hạn epoch + IS DISTINCT FROM (2026-09-22)

**Người quyết:** Codex, sau khi review S2B1 vòng 2.
**Bối cảnh:** Vòng 2 flagged 4 nhóm test có khả năng PASS giả:
1. H3 dùng `EXCEPTION WHEN OTHERS` — bất kỳ exception nào cũng đủ (RPC chưa grant, `_require_admin` lỗi, migration thiếu function, constraint lớp lỗi trước audit → vẫn PASS).
2. Trigger fault chỉ kiểm `pg_proc`, chưa kiểm `pg_trigger` — có thể còn trigger dư.
3. H2 dùng `actor_id <> admin_uuid` — SQL three-valued logic bỏ qua `actor_id IS NULL`.
4. H1/H2 quét `action LIKE 'class.%' OR 'membership.%'` — có thể lẫn audit cũ trên dev.
**Quyết định (chỉ sửa integration test và docs — KHÔNG sửa migration 005):**
1. **H3 xác minh provenance**: trigger fault `RAISE EXCEPTION 'S2B1_H3_AUDIT_FAULT_INJECTED' USING ERRCODE = 'P0001'`. H3 PASS chỉ khi cả 7 điều kiện đồng thời: (1) có exception, (2) `SQLSTATE = 'P0001'`, (3) `SQLERRM` chứa marker `S2B1_H3_AUDIT_FAULT_INJECTED`, (4) không có lớp `LOP-H3`, (5) audit không tăng, (6) function `_h3_audit_fault` không còn trong `pg_proc`, (7) trigger `_h3_audit_fault_trg` không còn trong `pg_trigger` (loại `tgisinternal`). Nếu exception từ nguồn khác → FAIL với SQLSTATE + SQLERRM (≤ 200 ký tự).
2. **Kiểm cả function và trigger fixture**: thêm `pg_trigger`-based check bên cạnh `pg_proc`.
3. **H2 dùng `IS DISTINCT FROM`**: bắt cả `actor_id IS NULL`. Đòi hỏi có audit fixture để kết luận.
4. **H1/H2 giới hạn vào audit fixture của lần test**: thêm bảng temp `_test_epoch(marker, started_at TIMESTAMPTZ)` đặt sau khi fixtures profiles xong. H1/H2 filter `created_at >= _test_epoch.started_at`. H1 yêu cầu tối thiểu 3 audit fixture; H2 yêu cầu ≥ 1.
5. **Migration 005 KHÔNG đổi**: SHA vẫn `7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817`. Chỉ sửa `tests/s2b1-integration.sql`, `tests/S2B1_INTEGRATION_PLAN.md`, `PROJECT_STATUS.md`, `DECISIONS.md`.
**Hệ quả:**
- SHA migration 005 giữ nguyên; 4 SHA cũ nguyên vẹn.
- Số test local: 410/410 (không đổi — vẫn 60 static test cho migration 005).
- Docs cập nhật.
- Chưa apply, chưa chạy integration, chưa commit/push/deploy, chưa UI.

## Q061 — S2B1 vòng 2: REVOKE tường minh + H3 fault injection + I3 siết (2026-09-22)

**Người quyết:** Codex, sau khi review S2B1 vòng 1.
**Bối cảnh:** Vòng 1 flagged 5 nhóm cần sửa:
1. `REVOKE ALL ... FROM PUBLIC` chưa bao gồm anon/authenticated tường minh.
2. H3 (audit fail → rollback nghiệp vụ) đặt DEFERRED — không được. Phải fault injection thật.
3. I3 chỉ dùng I1+I2 để chuyển C16 → không đủ chứng minh audit-in-transaction.
4. Docs test H3/H5 chưa mô tả chuẩn (H5 dễ hiểu nhầm `_require_admin` là RPC thứ 7).
5. Chỉ có regex static test — không đủ kiểm cú pháp SQL.
**Quyết định:**
1. **REVOKE tường minh** cho cả 7 function (6 RPC + `_require_admin`): `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated;`. Sau đó chỉ GRANT EXECUTE authenticated cho 6 RPC công khai. `_require_admin` không grant lại. Static test bổ sung: fail nếu quay lại chỉ `REVOKE ... FROM PUBLIC;` (không kèm anon+authenticated).
2. **H3 fault injection thật**: trong transaction test, tạo `public._h3_audit_fault()` + trigger `_h3_audit_fault_trg` trên `public.audit_logs` (BEFORE INSERT, RAISE EXCEPTION). Gọi `create_class('LOP-H3','H3 test')` — RPC INSERT lớp trước, `PERFORM log_audit(...)` bị trigger raise → subtransaction PL/pgSQL rollback toàn bộ RPC. Verify: exception raised, `classes.code='LOP-H3'` không tồn tại, `audit_logs` không tăng, fixture đã DROP. Outer ROLLBACK cũng đảm bảo không leak. **H3 chỉ PASS hoặc FAIL — không DEFERRED.**
3. **I3 phụ thuộc I1+I2+H3**: I3 PASS chỉ khi cả ba PASS. Nếu H3 DEFERRED hoặc FAIL, I3 FAIL. Chỉ khi I3 PASS runtime mới đổi C16(S2A) DEFERRED→PASS trong `docs/S2A_INTEGRATION_RESULTS.md` kèm dẫn chiếu S2B1.
4. **Docs test**: `tests/S2B1_INTEGRATION_PLAN.md` — H3 mô tả đúng cơ chế fault injection (không "meta>8KB"); H5 phân biệt rõ `_require_admin` không phải RPC thứ 7. Thêm mục "Đối tượng test tạo ra trong transaction" + post-rollback verification.
5. **Sanity cú pháp**: thêm 5 test regex chặt: mỗi RPC đúng 1 RETURNS, đúng 1 cặp `$$...$$`, LANGUAGE plpgsql, tổng 7 function khai báo, chỉ 6 GRANT EXECUTE authenticated. Nếu môi trường local có PostgreSQL sẽ chạy migration trong DB tạm; hiện KHÔNG có PostgreSQL/Supabase CLI local nên chỉ chạy static + chờ Codex apply có kiểm soát runtime.
**Hệ quả:**
- Migration 005 SHA mới `7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817` (thay `9f9fb424…`). 4 SHA cũ nguyên vẹn.
- Static test 55 → 60 (+5 sanity cú pháp).
- Test tổng: 405 → 410 (+5).
- Docs cập nhật: `PROJECT_STATUS.md`, `DECISIONS.md`, `tests/S2B1_INTEGRATION_PLAN.md`, `tests/s2b1-integration.sql`.
- Chưa apply migration; chưa chạy integration; chưa commit/push/deploy; chưa làm UI S2B2.

## Q060 — S2B1 vòng 1: 6 RPC admin quản lý lớp + audit (2026-09-22)

**Người quyết:** Codex, brief S2B1 ngày 2026-09-22.
**Bối cảnh:** Migration 004 đã Codex nghiệm thu, apply lên dev, commit `d2c7d25` push CI xanh. Cần đường ghi chính thức cho quản lý lớp qua RPC admin có kiểm quyền + audit. Chưa xây UI (S2B2).
**Quyết định:**
1. **Migration 005** `20260922080000_admin_class_rpcs.sql` — SHA `9f9fb42470db54e0eacdfbff7a7fd49013c08f10251cb4458566fb853a080002`. 6 RPC + 1 helper `_require_admin`.
2. **Chữ ký RPC**: xem PROJECT_STATUS §"S2B1 — Migration 005". Cả 6 RPC SECURITY DEFINER + `SET search_path = public, pg_catalog` + REVOKE ALL FROM PUBLIC + GRANT EXECUTE authenticated đúng signature. Không grant anon.
3. **`_require_admin()`** — helper nội bộ SECURITY DEFINER + STABLE. RAISE `insufficient_privilege` nếu `auth.uid() IS NULL` hoặc `NOT is_current_user_admin()`. REVOKE ALL FROM PUBLIC; không grant anon/authenticated (chỉ RPC gọi qua chain).
4. **created_by = auth.uid()**: cứng trong RPC; không nhận actor_id/created_by từ client. Timestamp (`created_at`, `updated_at`, `joined_at`, `ended_at`) cũng do DB/RPC đặt.
5. **archive_class + end_membership IDEMPOTENT**: đã archived / inactive → no-op, không audit thêm. Documented trong static test và integration plan.
6. **update_class dùng JSONB patch** (không COALESCE) — whitelist `{name, description, start_date, end_date}`. Cấm keys khác (`id`, `code`, `created_by`, `status`, timestamps). `name = null` → RAISE. Cho phép clear description/start_date/end_date bằng `null` trong patch. Patch rỗng `{}` → no-op.
7. **assign_teacher / add_student** hardcode `membership_role`; kiểm target: profile tồn tại, đúng role, `is_active=TRUE`; lớp `active`; không trùng membership active.
8. **end_membership** set `status='inactive' + ended_at=now()` — không nhận thời điểm từ client. Không hard-delete.
9. **Audit qua `log_audit()` trong cùng transaction** với meta tối thiểu (không PII/token/service key). RPC thất bại → rollback nghiệp vụ + audit.
10. **Không sửa migration 001-004**. Không tạo bảng mới.
**Hệ quả:**
- Files mới: `supabase/migrations/20260922080000_admin_class_rpcs.sql`, `tests/migration-005-static.test.ts` (55 test), `tests/S2B1_INTEGRATION_PLAN.md` (44 case C1-I3), `tests/s2b1-integration.sql` (fail-closed).
- Test tổng: 350 (trước S2B1) → 405 (+55 static).
- Chưa chạy integration trên Supabase; chờ Codex duyệt.
- Docs cập nhật: `PROJECT_STATUS.md`, `DECISIONS.md`, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`.

## Q059 — S2A vòng 4: fail-closed + đính chính mô tả C1/C40 + baseline migration (2026-09-21)

**Người quyết:** Codex, sau khi review S2A vòng 3.
**Bối cảnh:** Vòng 3 flagged 3 điểm cần sửa:
1. Test harness dùng `passed BOOLEAN` — nếu có FAIL, SELECT vẫn trả row, runner vẫn báo thành công. Không fail-closed.
2. C16 gọi `pg_temp.rec('C16', TRUE, 'DEFERRED_...')` → công cụ tổng hợp có thể tính là PASS.
3. C1 và C40 mô tả quá mức: "Admin A tạo lớp thành công", "Admin B UPDATE" — thực tế dùng trusted database writer (postgres), không qua phiên đăng nhập admin.
**Quyết định:**
1. **Fail-closed harness**: `_test_results` đổi sang cột `status TEXT CHECK IN ('PASS','FAIL','DEFERRED')`. Helper mới `pg_temp.pass/fail/defer`. Sau khi chạy hết case, khối cuối `RAISE EXCEPTION` nếu `count(*) WHERE status='FAIL' > 0` — kèm danh sách FAIL. ROLLBACK cuối vẫn chạy → fixture không leak. Đã demo fail-closed bằng test tạm inject qua Python (không lưu vào source): runner báo `successful=False`, error `'S2A integration FAILED (1 FAIL / 48 PASS / 1 DEFERRED)'`.
2. **C16 → DEFERRED**: dùng `pg_temp.defer('C16', ...)`. Runner hiển thị `PASS=48 / FAIL=0 / DEFERRED=1` tách bạch. Thiết kế 3-way áp dụng cho mọi test deferred trong tương lai, không hard-code C16.
3. **Đính chính C1/C40**:
   - C1: "Trigger + constraint chấp nhận lớp có `created_by` là admin đang hoạt động, khi thao tác đi qua trusted database writer" — không kiểm phiên đăng nhập admin (thuộc S2B).
   - C40: "Trusted database writer vẫn UPDATE được lớp sau khi người tạo lớp bị khoá; trigger UPDATE không phụ thuộc trạng thái hiện tại của người tạo cũ" — không kiểm phiên đăng nhập Admin B.
   Cập nhật ba file: `tests/s2a-integration.sql`, `tests/S2A_INTEGRATION_PLAN.md`, `docs/S2A_INTEGRATION_RESULTS.md`.
4. **Migration history baseline**: ghi vào `docs/DATABASE.md` §5 và `docs/S2A_INTEGRATION_RESULTS.md`: Supabase dev hiện chưa dùng `supabase_migrations.schema_migrations`; trước production/pilot phải baseline có kiểm soát. **Không tự tạo bảng migration history** trong S2A. Không apply lại migration 004.
5. **Không đụng migration 004**: SHA `927825b4…` giữ nguyên. Không apply lại.
**Hệ quả:**
- Số test/case runtime không đổi (49 case).
- Test/quality gate local: 350/350 PASS (không giảm).
- `tests/s2a-integration.sql` rewrite với harness fail-closed 3-way.
- `docs/S2A_INTEGRATION_RESULTS.md` bổ sung mục fail-closed + demo có kiểm soát + baseline migration.
- `docs/DATABASE.md` §5 thêm ghi chú baseline.

## Q058 — S2A vòng 3: apply migration 004 lên dev + 48/49 integration PASS (2026-09-21)

**Người quyết:** Codex, sau khi nghiệm thu file migration ở vòng 2.
**Bối cảnh:** Migration 004 đã Codex duyệt về nội dung (SHA `927825b4…`). Cho phép apply lên Supabase dev `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`) và chạy integration test toàn phần.
**Quyết định:**
1. Apply nguyên vẹn file migration 004 lên dev. Verify bằng catalog:
   - 2 bảng (`classes`, `class_memberships`) tồn tại, RLS ENABLE + FORCE.
   - 5 function (`tg_class_memberships_validate`, `tg_validate_admin_creator`, `is_class_teacher`, `is_class_student`, `is_class_member`) với `prosecdef=true` + `search_path=public, pg_catalog`.
   - 5 trigger đầy đủ (2 trên classes, 3 trên class_memberships).
   - 8 index (unique CI trên `LOWER(code)`, partial unique cho membership active, các btree index).
   - 6 policy SELECT (3/table).
   - Grant: `authenticated SELECT=true`, INSERT/UPDATE/DELETE=false; anon toàn bộ FALSE; owner tất cả `postgres`.
2. Chạy `tests/s2a-integration.sql` — 48/49 PASS, 0 FAIL, 1 DEFERRED (C16 audit RPC). Rollback tuyệt đối sạch: 0 fixture còn lại trên `classes`, `class_memberships`, `auth.users`, `profiles`.
3. Default ACL app owner không bị làm yếu — migration 003 vẫn hiệu lực (C49).
4. **C16 chưa PASS** — cấm mở giao diện quản lý lớp cho tới khi RPC admin S2B có `log_audit()` trong cùng transaction.
**Hệ quả:**
- `docs/S2A_INTEGRATION_RESULTS.md` — kết quả 49 case, catalog verification, rollback verification.
- `tests/s2a-integration.sql` — 49 DO block trong 1 transaction BEGIN/ROLLBACK.
- PROJECT_STATUS.md cập nhật.
- Migration 001-004 SHA nguyên vẹn.
- Không commit, không push, không deploy, chưa chuyển S2B.

## Q057 — S2A vòng 2: chuẩn hoá + lifecycle + admin creator + audit qua RPC (2026-09-21)

**Người quyết:** Codex, sau khi review S2A vòng 1.
**Bối cảnh:** Vòng 1 flagged 4 nhóm cần sửa:
1. Chuẩn hoá code/name — vòng 1 chỉ CHECK `btrim(code)` length, cho phép lưu code có khoảng trắng đầu/cuối, có thể lách unique.
2. Lifecycle membership — vòng 1 chỉ CHECK `ended_at >= joined_at` và `inactive → ended_at NOT NULL`, chưa chặn `active + ended_at NOT NULL`.
3. `created_by` — vòng 1 chỉ FK profile tồn tại, chưa buộc admin+active và chưa immutable.
4. Docs audit — vòng 1 viết "ghi qua service_role hoặc RPC", chưa dứt khoát rằng đường ghi chính là RPC admin.
**Quyết định:**
1. **Chuẩn hoá code/name**: CHECK `code = btrim(code) AND char_length(code) BETWEEN 1 AND 32`. Tương tự `name = btrim(name) AND char_length(name) BETWEEN 1 AND 150`. Không tự ép uppercase (chưa có quyết định nghiệp vụ). Cho phép khoảng trắng ở giữa. Unique `LOWER(code)` áp dụng trên giá trị chuẩn hoá — không lách được.
2. **Lifecycle membership**: thêm CHECK constraint `class_memberships_status_lifecycle` 2 chiều: `(status='active' AND ended_at IS NULL) OR (status='inactive' AND ended_at IS NOT NULL)`. Giữ `ended_at >= joined_at`. Kích hoạt lại phải đồng thời set `status='active'` + `ended_at=NULL`; partial unique index chặn xung đột. Trigger `tg_class_memberships_validate` bỏ phần lifecycle (đã CHECK bao phủ), chỉ giữ kiểm cross-table role/is_active — 1 nguồn logic.
3. **`tg_validate_admin_creator`** — trigger dùng chung classes + class_memberships. INSERT: `created_by` phải trỏ tới profile role='admin' + is_active=TRUE. UPDATE: `created_by` là immutable. SECURITY DEFINER + SET search_path + REVOKE PUBLIC + không grant anon/authenticated (chỉ trigger gọi). Không kiểm active của admin cũ ở UPDATE để admin khác qua RPC vẫn cập nhật được các trường khác nếu admin ban đầu bị khoá.
4. **Docs audit**: `docs/SECURITY.md` thêm §3.1g nói rõ đường ghi chính thức là RPC admin (server session admin → RPC → `log_audit()` cùng transaction). Service role chỉ cho tác vụ hệ thống có kiểm soát, không dùng làm đường ghi thường xuyên của giao diện. Không tạo trigger audit tạm thời ở S2A. Test C16 (audit) là điều kiện bắt buộc trước khi mở UI quản lý lớp — sẽ chạy khi S2B có RPC.
**Hệ quả:**
- Migration 004 SHA mới: `927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad` (thay cho `335eb8bb…`). 3 SHA cũ nguyên vẹn.
- Static test bổ sung cho chuẩn hoá code/name, lifecycle, admin creator, function owner/privilege.
- `tests/S2A_INTEGRATION_PLAN.md` bổ sung case mới; C16 đánh dấu rõ chưa PASS.
- Không apply migration lên Supabase, không tạo tài khoản thật, không cài dependency.

## Q056 — S2A: nền tảng dữ liệu lớp học (2026-09-21)

**Người quyết:** Codex, brief S2A ngày 2026-09-21.
**Bối cảnh:** S1 hoàn tất — cần lớp dữ liệu an toàn cho quản lý lớp học, gán giáo viên, thêm học viên. Codex chốt phạm vi S2A = database + RLS + test, chưa có RPC/UI (dành cho S2B).
**Quyết định:**
1. **Migration 004** `supabase/migrations/20260921090000_create_classes_and_memberships.sql` — SHA `335eb8bbc36fe70a786aaa20a8e046eac6cc89b0656e4189039056217c0023f9`.
2. **Bảng `classes`**: `code` unique case-insensitive (unique index trên `LOWER(code)`), `status ∈ {active, archived}` — không hard delete. FK `created_by` → profiles RESTRICT (bảo toàn lịch sử).
3. **Bảng `class_memberships`**: quan hệ thống nhất user ↔ lớp. `membership_role ∈ {teacher, student}` phải khớp `profile.role` (kiểm bằng trigger vì CHECK không cross-table). `status ∈ {active, inactive}`. Partial unique index `(class_id, user_id) WHERE status='active'` — mỗi người 1 membership active/lớp; cho phép giữ N inactive lịch sử. Học viên có thể ở nhiều lớp; giáo viên có thể phụ trách nhiều lớp và ngược lại.
4. **Trigger validate** `tg_class_memberships_validate()` — SECURITY DEFINER + SET search_path; chặn: gán admin vào membership, gán profile bị khoá vào membership active, đặt inactive mà thiếu `ended_at`. REVOKE PUBLIC. Không dynamic SQL.
5. **Helper chống recursion RLS**: `is_class_teacher(uuid)`, `is_class_student(uuid)`, `is_class_member(uuid)` — SECURITY DEFINER + STABLE + SET search_path. Trả BOOLEAN, không lộ dữ liệu. Bypass RLS trên `class_memberships` khi được policy `classes_select_*` gọi. REVOKE PUBLIC + GRANT authenticated (không anon).
6. **RLS ENABLE + FORCE** cả 2 bảng. `REVOKE ALL FROM PUBLIC, anon, authenticated` + `GRANT SELECT TO authenticated`. **Không cấp policy INSERT/UPDATE/DELETE cho authenticated** — ghi chỉ qua service_role hoặc RPC admin ở S2B.
7. **Audit**: tái sử dụng `log_audit()` migration 001. S2A chưa có RPC ghi nên chưa có gọi audit; sẽ bổ sung trong S2B với meta tối thiểu (không token/password/service key/toàn bộ profile).
8. **Không sửa** migration 001/002/003; SHA khớp Codex nghiệm thu S1B.
9. **Không apply** lên Supabase dev cho tới khi Codex duyệt migration 004.
10. **Không tạo RPC admin cho quản lý lớp trong S2A** (Codex chốt phạm vi). Danh sách RPC dự kiến S2B: `create_class`, `update_class`, `archive_class`, `assign_teacher`, `add_student`, `end_membership`.
**Hệ quả:**
- Files mới: `supabase/migrations/20260921090000_create_classes_and_memberships.sql`, `tests/migration-004-static.test.ts` (+43 test), `tests/S2A_INTEGRATION_PLAN.md` (18 case).
- Docs cập nhật: `PROJECT_STATUS.md`, `DECISIONS.md`, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`.
- Số test: 294 (trước S2A) → 337 (sau).
- Migration 003 vẫn giữ nguyên hành vi vì kiểm 11 function ứng dụng cụ thể; function mới của migration 004 (`tg_class_memberships_validate`, `is_class_teacher/student/member`) không thuộc 11 tên này nên không phá kiểm tra.

## Q055 — S1C vòng 3: sửa 4 nhóm nghiệm thu cuối (2026-09-21)

**Người quyết:** Codex, sau khi review vòng 2.
**Bối cảnh:** Vòng 2 flagged 4 nhóm cuối cần siết chặt:
1. `safeRedirectForRole` kiểm prefix trên chuỗi chưa chuẩn hoá → traversal `/student/../admin`, `/student/%2e%2e/admin` có thể vượt qua.
2. `ROLE_HOME` vẫn còn bản sao trong `safe-redirect.ts`.
3. `buildSiteUrl` chỉ kiểm `path.startsWith("/")`, cho phép `//evil.example` (khi nối với `new URL(path, origin)` sẽ đổi origin).
4. Copy đăng xuất lỗi có câu "đóng trình duyệt để kết thúc phiên" — không chính xác vì cookie phiên có thể sống sau khi đóng trình duyệt.
**Quyết định:**
1. **safeRedirectForRole viết lại**: parse input bằng `new URL(raw, DUMMY_ORIGIN)` (dummy = `https://internal.local`), verify `normalized.origin === DUMMY_ORIGIN`, kiểm role trên `normalized.pathname` (đã được WHATWG URL normalize `..`, `.`). Reject bất kỳ percent-encoding nào trong phần path (không trong query) — route S1C không cần encoding. Trả về `pathname + search + hash` chuẩn hoá, không dùng chuỗi input trực tiếp.
2. **Xoá `ROLE_HOME`** khỏi `safe-redirect.ts`; import `homeForRole` từ `lib/auth/redirect-role.ts` (nguồn duy nhất). Không có vòng import (`redirect-role.ts` không import `safe-redirect.ts`).
3. **buildSiteUrl siết**: reject `//`, backslash, control char, path không bắt đầu `/`, scheme sau `/`, path rỗng. Sau khi build, verify `result.origin === getSiteOrigin(env)` — throw `SiteOriginConfigError` nếu input làm đổi origin.
4. **Sign-out copy**: đổi thành `"Chưa thể đăng xuất. Vui lòng kiểm tra kết nối và thử lại."` (bỏ câu đóng trình duyệt).
**Hệ quả:** +24 test (287 total). Bổ sung test traversal đủ 8 case Codex liệt kê (`/student/../admin`, `/student/%2e%2e/admin`, `/student/%2E%2E/admin`, `/student/%2e/admin`, `/student/%5c../admin`, `/student-evil`, `//evil.example`, `https://evil.example`) + test buildSiteUrl origin match. Không sửa migration, không cài dependency, không đụng Supabase.

## Q054 — S1C vòng 2: sửa 8 nhóm theo nghiệm thu (2026-09-20)

**Người quyết:** Codex, sau khi review vòng 1.
**Bối cảnh:** S1C vòng 1 flagged 8 nhóm cần sửa: (1) inactive không phát hiện được do RLS chặn, (2) redirect sai vai trò, (3) label sai "Email hoặc tên đăng nhập" trong khi code chỉ nhận email, (4) origin lấy từ `request.url`, (5) reset-password luồng chưa chính xác, (6) `homeForRole` bị nhân bản, (7) sign-out không xử lý lỗi, (8) copy "30 phút" ghi cứng.
**Quyết định:**
1. **session-context**: đọc profile qua Admin client (`createSupabaseAdminClient`) sau khi verify user bằng `getUser()`. UUID lấy đúng từ Auth server. Phân biệt 5 trạng thái: `anonymous`/`missing-profile`/`inactive`/`invalid-role`/`active`. DB error → throw `SessionContextError`; KHÔNG rơi thành `missing-profile`.
2. **safeRedirectForRole**: helper mới trong `lib/auth/safe-redirect.ts` — chỉ cho `next` bằng home role hoặc bắt đầu bằng `<home>/`. Fix prefix bug (`/student-evil` KHÔNG match student). Áp dụng đồng nhất tại `/login`, `signInAction`, `/auth/callback`.
3. **UI login**: label "Email", validate format regex trước khi gọi Supabase; message lỗi tiếng Việt, không lộ tài khoản có tồn tại hay không.
4. **site-origin helper**: `lib/auth/site-origin.ts` — server-only, đọc `NEXT_PUBLIC_SITE_URL`, chỉ `http:`/`https:`, production fail-closed nếu thiếu, dev fallback `localhost:3000`. `buildSiteUrl(path)` dùng `new URL(path, origin)`. Callback + forgot-password action gọi helper này.
5. **Reset-password flow**: `/auth/callback` chỉ chuyển `/reset-password` khi `exchangeCodeForSession(code)` thành công. Thiếu code → `/login?error=callback`. Trang `/reset-password` mô tả đúng "đặt/đổi mật khẩu cho phiên đã xác thực" (không tuyên bố recovery-only).
6. **Dedup homeForRole**: giữ 1 nguồn duy nhất tại `lib/auth/redirect-role.ts`; `components/shell/nav-config.ts` re-export.
7. **Sign-out**: route handler try/catch, trả `502 { ok: false }` khi lỗi. Client `SignOutButton` chỉ redirect khi `res.ok`; lỗi hiển thị trong `role="alert" aria-live="polite"` cho screen reader.
8. **Copy trung tính**: bỏ "30 phút" cứng; dùng "Liên kết chỉ có hiệu lực trong một khoảng thời gian nhất định".
**Hệ quả:** +5 file test mới (`s1c-session-context`, `s1c-site-origin`, `s1c-callback`, `s1c-sign-out`, `s1c-admin-client-server-only`), +42 test (263 total). Không tạo migration, không cài dependency mới. Docs `PROJECT_STATUS.md`, `docs/SECURITY.md` cập nhật.

## Q053 — S1C khung Auth UI, role routing, dashboard shell (Codex S1C vòng 1) (2026-09-20)

**Người quyết:** Codex, dựa trên đặc tả bàn giao 2026-09-20 (`Dac_ta_ban_giao_san_pham_levienlanhuong_com.docx`).
**Bối cảnh:** S1B đã hoàn thành và commit `21cf3d2` push CI xanh. Cần xây khung giao diện thật với đăng nhập Supabase và điều hướng theo vai trò để mở đường cho các sprint nghiệp vụ tiếp theo.
**Quyết định:**
- Route mới theo Codex prompt S1C: `/login`, `/forgot-password`, `/reset-password`, 3 nhánh dashboard `/student/*`, `/teacher/*`, `/admin/*` (21 route shell), 4 status page (`/unauthorized`, `/account-inactive`, `/missing-profile`, `/invalid-role`), `not-found` và `error` boundary. ARCHITECTURE.md tài liệu cũ dùng URL Việt (`/dang-nhap`, `/quan-tri`); Codex chốt English URL trong S1C — cập nhật ARCHITECTURE.md phản ánh URL mới.
- Middleware/proxy chỉ refresh session (không kiểm role); role guard đặt trong `app/(dashboard)/<role>/layout.tsx` gọi helper `requireRole([...], pathname)` server-side.
- Helper mới: `lib/auth/session-context.ts` (đọc user + profile), `lib/auth/require-session.ts` (redirect theo trạng thái), `lib/auth/safe-redirect.ts` (chống open redirect `next` param), `lib/auth/redirect-role.ts` (map role → home).
- Design foundation: CSS variable palette theo đặc tả (`#234E70`, `#2A7F7F`, …), font stack an toàn (không `next/font/google`), 11 UI component + 5 shell component tái sử dụng.
- Tests: 8 file test mới cho S1C — safe-redirect (10), role-routing (13), nav-config (18), no-signup (4), shell-routes (34), server-boundary (2), a11y-labels (7), no-service-role-in-client (2), login-validation (3), guard-behavior (8). Tổng 221/221 static test PASS.
- KHÔNG tạo migration, KHÔNG cài dependency mới, KHÔNG đụng Supabase Dashboard, KHÔNG tạo tài khoản thật.
- Reset-password redirect URL trong Supabase Dashboard chưa cấu hình — ghi rõ trong `PROJECT_STATUS.md` để chị Hương/admin cấu hình sau.
**Hệ quả:** ~35 file mới (auth + dashboard + status + components + tests) + cập nhật `app/layout.tsx`, `app/globals.css`, `app/page.tsx`; docs `PROJECT_STATUS.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/IMPLEMENTATION_PLAN.md`.

## Q052 — Migration 003 xác minh app owner + khoá default privileges (Codex S1B vòng 3) (2026-09-19)

**Người quyết:** Codex S1B vòng 3.
**Bối cảnh:** Migration 002 vòng qua MỌI role có default privileges và nuốt `insufficient_privilege` bằng `RAISE WARNING` → có thể silent-fail với `supabase_admin`. I48 vòng 2 dùng `proacl::text ~ E'\\banon='` (regex) — Codex flag có thể false-PASS.
**Quyết định:**
- Migration bổ sung `20260919120000_verify_app_function_defaults.sql` (KHÔNG sửa migration 001/002).
- Kiểm 11 function ứng dụng cùng một owner qua `pg_proc.proowner` (không dùng text). Khác owner hoặc thiếu → RAISE.
- Guard: nếu owner = `supabase_admin` → RAISE. Role hệ thống Supabase nằm ngoài phạm vi migration ứng dụng — không tự chiếm quyền / sửa default privileges của role hệ thống.
- `ALTER DEFAULT PRIVILEGES FOR ROLE <verified_app_owner> IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated`. Nếu runner không đủ quyền → `insufficient_privilege` bung ra, transaction rollback (KHÔNG `RAISE WARNING` nuốt lỗi).
- Kiểm hậu kỳ bằng `aclexplode(defaclacl)` + OID của anon/authenticated/PUBLIC (grantee = 0) — không dùng text/regex trên ACL. Còn grant thừa → RAISE.
- I48 viết lại: `SET LOCAL role TO <app_owner>`, `CREATE FUNCTION probe`, `REVOKE ALL FROM PUBLIC`, kiểm `aclexplode(COALESCE(proacl, acldefault('f', proowner)))` + OID; probe biến mất sau ROLLBACK.
- I49 thêm: ghi nhận role hệ thống Supabase (`supabase_admin`) nằm ngoài phạm vi migration ứng dụng.
**Hệ quả:** 49/49 integration test PASS; migration 001 SHA `d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4` và migration 002 SHA `3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b` nguyên vẹn; docs SECURITY §3.1d, DATABASE, S1B_INTEGRATION_PLAN, S1B_INTEGRATION_RESULTS cập nhật rõ 3 vòng không mâu thuẫn.

## Q051 — Migration 002 khoá EXECUTE function (Codex S1B vòng 2) (2026-09-19)

**Người quyết:** Codex S1B vòng 2.
**Bối cảnh:** I32 vòng 1 FAIL — Supabase mặc định cấp EXECUTE cho anon/authenticated trên tất cả function schema `public`. `REVOKE FROM PUBLIC` migration 001 không thu hồi grants riêng cho role.
**Quyết định:**
- Migration bổ sung `20260919090000_lockdown_function_execute.sql` (KHÔNG sửa migration 001).
- REVOKE EXECUTE ON ALL FUNCTIONS FROM PUBLIC, anon, authenticated; GRANT lại cho `authenticated` đúng 7 function allowlist.
- `log_audit` + trigger fn KHÔNG allowlist.
- ALTER DEFAULT PRIVILEGES REVOKE EXECUTE FROM anon/authenticated cho MỖI role owner default privileges (vòng lặp qua pg_default_acl, không hardcode). Guard verify owner khớp; WARNING nếu insufficient_privilege sửa role khác.
- **Giới hạn Postgres:** hardcode PUBLIC EXECUTE cho function mới không REVOKE được qua default privileges. Convention: mọi migration tạo function phải `REVOKE ALL ON FUNCTION … FROM PUBLIC` explicit.
**Hệ quả:** 48/48 integration test PASS; docs SECURITY §3.1d, DATABASE §3.1, S1B_INTEGRATION_PLAN cập nhật.

## Q050 — Thực thi `is_active=false` ở RLS + RPC (Codex S1A vòng 4) (2026-09-19)

**Người quyết:** Codex S1A vòng 4.
**Bối cảnh:** Vòng 3 chốt khoá tài khoản = `is_active=false`, nhưng chưa thực thi ở tầng DB. JWT còn hạn của user bị khoá vẫn truy cập được Supabase REST/RPC.
**Quyết định:**
- Thêm helper `public.is_current_user_active()` (SECURITY DEFINER, không nhận UUID, SET search_path, REVOKE PUBLIC, GRANT authenticated).
- Inline vào 3 policy own: `profiles_select_own`, `consent_select_own`, `deletion_select_own` (`… AND is_current_user_active()`).
- Thêm check vào 3 RPC user-facing (`update_own_profile`, `record_consent`, `request_data_deletion`) — sau `auth.uid() IS NULL`, RAISE `Tài khoản đã bị khóa.` (ERRCODE 42501).
- `is_current_user_admin()` giữ nguyên yêu cầu `role='admin' AND is_active=TRUE` (đã có từ vòng 2).
- Service role vẫn bypass RLS làm kênh mở khoá tin cậy.
- Khoá tài khoản **không đồng nghĩa** xoá dữ liệu.
**Hệ quả:** Cập nhật migration + 12 static test mới + 10 integration test I37–I46 + docs (DATABASE.md, SECURITY.md, ARCHITECTURE.md).

## Q049 — Không hard-delete tài khoản trong S1A; FK dùng ON DELETE RESTRICT (2026-09-18)

**Người quyết:** Codex S1A vòng 3.
**Bối cảnh:** Migration 001 vòng 2 có xung đột thiết kế — `profiles/consent/audit` dùng `CASCADE`/`SET NULL` trong khi `consent_records`/`audit_logs` có trigger immutable, dẫn tới rollback nửa chừng khi xoá `auth.users`.
**Quyết định:**
- Đổi mọi FK tới `auth.users`/`profiles` sang `ON DELETE RESTRICT` (trừ `data_deletion_requests.handled_by` giữ SET NULL vì không immutable).
- Không hỗ trợ hard-delete tài khoản trong S1A.
- Khoá tài khoản = `is_active = false` qua RPC admin.
- Trạng thái `completed` của `data_deletion_requests` chỉ đánh dấu SOP tuân thủ hoàn tất, KHÔNG đồng nghĩa "database đã tự xoá dữ liệu".
- Xoá/ẩn danh thực chờ SOP pháp lý duyệt trong sprint sau (Q010/Q032 vẫn còn mở).
**Hệ quả:** Cập nhật migration + tests (static I36) + `docs/DATABASE.md` + `docs/SECURITY.md` + `docs/ARCHITECTURE.md` + `PROJECT_STATUS.md` + `tests/S1B_INTEGRATION_PLAN.md`.

## Q048 — Phiên bản thực tế đã cài ở S0 (2026-09-18)

**Người quyết:** Kỹ sư triển khai (ghi nhận thực tế trên máy, tuân Q018/Q034).
**Quyết định:**
- **nvm v0.40.7** cài qua `git clone --depth=1 --branch v0.40.7 https://github.com/nvm-sh/nvm.git ~/.nvm` (user-space, không sudo/brew).
- **Node.js v24.21.0** (LTS Krypton, latest patch tại 2026-09-18) cài qua `nvm install --lts=krypton`.
- **npm 11.19.0** (đi kèm Node 24.21.0).
- **pnpm 12.4.2** (latest stable tại 2026-09-18) kích hoạt qua `corepack prepare pnpm@12.4.2 --activate`.
- **Corepack 0.36.0** (đi kèm Node 24.21.0).
- **Next.js 16.3.5** khởi tạo qua `pnpm create next-app@latest`. App Router, TypeScript strict, Tailwind 4.
- **Vitest 3.2.7** cho smoke test.
- **Shell profile sửa:** chỉ `~/.zshrc` (append 4 dòng load nvm, không đụng file khác).
- **Không** cài binary hệ thống (không dùng sudo, không dùng brew).
- **Không** đụng Node.js system 20.20.2 ở `/usr/local/bin/node` — nvm chỉ override PATH khi shell load.
**Hệ quả:** Ghi phiên bản này vào `PROJECT_STATUS.md` mục "S0 — Kết quả thực tế".

## Q035 — Dọn mâu thuẫn scope (2026-09-18)

**Người quyết:** Codex vòng 3 (A13).
**Quyết định:**
- `lessons.skill` bỏ ví dụ `speaking-tham-khảo` (Q002 đã cấm giữ chỗ Speaking).
- Kết quả AI hiển thị ngay cho học viên với badge tham khảo — đã chốt, không còn Q13 mở.
- VSTEP Part 1 và Part 2 nộp tách — đã chốt, không còn Q14 mở.
- PDF chuyển hẳn Post-MVP.
- Liên kết lỗi ↔ bài giảng chuyển hẳn Post-MVP.
- MVP chỉ cần giáo viên nhập link + phân quyền bài giảng.
- Không yêu cầu chủ dự án trả lời TOÀN BỘ câu hỏi trước S0; chỉ các quyết định trực tiếp ảnh hưởng sprint tương ứng mới là blocker.
**Hệ quả:** `docs/REQUIREMENTS.md`, `docs/DATABASE.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/REFERENCE_COMPARISON.md`.

## Q036 — Bảng data_deletion_requests trong MVP (2026-09-18)

**Người quyết:** Codex vòng 3 (A14).
**Quyết định:** Thêm bảng `data_deletion_requests` với các trường tối thiểu vào MVP S1. Mọi transition status ghi audit log. Xoá/anonymize thực tế theo SOP pháp lý duyệt.
**Hệ quả:** `docs/DATABASE.md` §3.14a; `docs/IMPLEMENTATION_PLAN.md` S1.

---

## PHẦN B — Codex quyết định thay chủ dự án (2026-09-18)

## Q037 — MVP dùng email + mật khẩu, Google SSO để sau

**Người quyết:** Codex vòng 3 (Phần B).
**Hệ quả:** UI login đơn giản, không cần OAuth flow ở MVP; giữ chỗ để bật Google SSO Post-MVP.

## Q038 — Admin ban đầu là Chị Hương

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** Chị Hương là admin đầu tiên. Có thể thêm admin khác **sau** qua quy trình kiểm soát (audit log + verify offline + MFA bắt buộc).

## Q039 — Tài khoản dịch vụ tạo riêng cho dự án

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** Tài khoản GitHub/Vercel/Supabase/Cloudflare/Anthropic phải được tạo **riêng cho dự án** hoặc bàn giao quyền sở hữu rõ ràng cho đơn vị Chị Hương. Không phụ thuộc lâu dài vào tài khoản cá nhân của người phát triển.
**Hệ quả:** Q3/Q21 giờ có ràng buộc: không dùng cá nhân dev để đăng ký production.

## Q040 — MVP hiển thị kết quả AI ngay với nhãn tham khảo

**Người quyết:** Codex vòng 3 (Phần B) — thay Q13.
**Quyết định:** Sau khi AI chấm xong, học viên xem ngay kết quả kèm badge "Kết quả AI tham khảo – chưa được giáo viên duyệt". Không chờ giáo viên duyệt mới hiển thị.

## Q041 — VSTEP Part 1 và Part 2 nộp riêng

**Người quyết:** Codex vòng 3 (Phần B) — thay Q14.
**Quyết định:** MVP nộp tách. Chế độ thi 2 phần trong 1 phiên tính giờ → Post-MVP.

## Q042 — PDF chuyển Post-MVP

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** Xuất PDF không phải MVP. Chuyển hẳn Post-MVP để giảm phạm vi.

## Q043 — Liên kết tự động lỗi ↔ bài giảng chuyển Post-MVP

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** MVP không có `lesson_error_links` / gợi ý tự động. Chỉ có giáo viên nhập link + phân quyền bài giảng.

## Q044 — Giai đoạn thử nghiệm chấp nhận link GitHub Pages công khai

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** Chấp nhận Phương án 1 (link GH Pages) trong MVP với **thông báo rõ trên UI**: "Bài giảng công khai — không chia sẻ link ra ngoài". Giáo viên và học viên biết trước khi truy cập.

## Q045 — Chưa mua PITR

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** MVP dùng daily backup của Supabase Pro + dump ngoài ở nơi tách biệt. PITR chỉ mua khi có đánh giá nhu cầu cụ thể và được chủ dự án duyệt.

## Q046 — Chưa bật Google SSO

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** MVP chỉ email + password. Google SSO là G16 (Post-MVP nếu cần).

## Q047 — Chưa triển khai OCR và Speaking

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:**
- OCR bài viết tay: Post-MVP (G02).
- Speaking: ngoài scope hoàn toàn (Q002).

---

## Câu hỏi chờ trả lời (chủ dự án + Chị Hương)

Đánh số nối tiếp báo cáo Bước 1 (câu 1-12) và câu hỏi từ nghiên cứu tham chiếu (13-16). Bổ sung câu 17-20 phát sinh trong Bước 2.

**Về tài sản & hạ tầng (còn mở, sẽ hỏi khi vào sprint tương ứng):**
- **Q1.** Tên miền `levienlanhuong.com` — đã mua? DNS trỏ đâu? Ai giữ tài khoản?
- **Q2.** Gói PA VN Enterprise 1 — link/screenshot cPanel: có PHP/MySQL/Node.js/SSH? Dung lượng? Hạn?
- **Q3.** Tài khoản GitHub/Vercel/Supabase/Cloudflare — chốt tài khoản riêng cho dự án (Q039). Ai giữ credentials?
- **Q4.** ~~Ai là admin~~ → Codex đã quyết Q038: Chị Hương.
- **Q5.** ~~Login~~ → Codex đã quyết Q037: email + password. Google SSO Post-MVP.

**Về nghiệp vụ MVP (hỏi khi vào S3-S4, KHÔNG blocker cho S0):**
- **Q6.** Lớp pilot đầu tiên?
- **Q7.** Ngân hàng đề IELTS/VSTEP sẵn?
- **Q8.** Ngân sách AI/tháng + trần chi phí/ngày (thiết lập ở S4).
- **Q9.** Số lượt chấm mặc định/học viên/tuần?
- **Q10.** ~~Consent lần đầu login~~ → đã chốt (Codex Q032).

**Về bài giảng:**
- **Q11.** ~~Chấp nhận Giai đoạn 1 GH Pages công khai~~ → Codex đã quyết Q044: chấp nhận + thông báo rõ.
- **Q12.** Có logo / brand color / hình ảnh Chị Hương muốn dùng cho website không?

**Về UX:**
- **Q13.** ~~Chấm nhanh AI vs chờ giáo viên~~ → Codex đã quyết Q040: hiển thị AI ngay + badge.
- **Q14.** ~~VSTEP tách hay gộp~~ → Codex đã quyết Q041: tách.
- **Q15.** ~~Gợi ý bài giảng~~ → Codex đã quyết Q043: Post-MVP.
- **Q16.** ~~PDF~~ → Codex đã quyết Q042: Post-MVP.

**Về Bước 3 (khởi tạo repo):**
- ~~Q17. Package manager~~ → **đã chốt Q017: pnpm.**
- ~~Q18. Node.js version~~ → **đã chốt Q018: Node.js 24 LTS, khóa phiên bản cụ thể trong `.nvmrc`.**
- ~~Q19. Husky~~ → **đã chốt Q019: bật ESLint/Prettier/TS strict/CI secret-scan; TẠM CHƯA Husky/lint-staged/commitlint trong S0.**
- ~~Q20. CI~~ → **đã chốt Q020: GitHub Actions.**

**Câu hỏi mới phát sinh vòng 2:**
- **Q21.** Chị Hương/anh có sẵn tài khoản GitHub cá nhân/tổ chức để em push code, hay chờ tạo mới? *(Ràng buộc Q021: không push cho tới khi có xác nhận.)*
- **Q22.** Khi vào pilot (S8), chấp nhận đăng ký Vercel Pro + Supabase Pro (ước ~60-120 USD/tháng + thuế) không? Hay cần đợt đánh giá chi phí riêng?
- **Q23.** Có ràng buộc hợp đồng nào buộc PA VN phải phục vụ nội dung tiếp cận công khai không? (Nếu có → xét phương án phụ trong Q013.)
