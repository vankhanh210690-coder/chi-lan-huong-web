# S2C2 — RPC quản lý bài giảng, phân quyền và record_lesson_view

**Ngày:** 2026-09-24 (vòng 1) → 2026-09-22 (vòng 2) → 2026-09-25 (vòng 3).
**Sprint trước:** S2C1 (commit `f40b726`, CI xanh; migration 006 apply dev; 74/74 integration PASS).
**Trạng thái vòng 3:** Fix 3 test glob API bằng chạy đúng Node 24 (đã pin trong `.nvmrc` + `engines.node`), refactor H5 sang `SECURITY INVOKER`, siết validation URL (thêm backslash + authority rỗng + kiểm dài); tests bổ sung 8 case tích hợp (I14-I20 + 1 static test invoker). **CHƯA apply migration 007, integration CHƯA CHẠY, chưa commit/push, chờ Codex nghiệm thu vòng 3.**

## 0.1. Delta vòng 3 (so với vòng 2)

Codex vòng 2 chốt 3 điểm điều chỉnh + 1 yêu cầu môi trường:

1. **Mục 2 vòng 3 — 3 test FAIL glob API là môi trường, không phải bug:**
   - Root cause: shell session của Claude Code khởi động Node 20.20.2 (mặc định macOS), trong khi `package.json engines.node = ">=24.21.0 <25"` và `.nvmrc = 24.21.0`. API `glob` từ `node:fs/promises` chỉ khả dụng từ Node 22+.
   - Fix: chạy `nvm use 24.21.0` trước mọi lệnh — `.nvmrc` đã có sẵn từ trước; không sửa source test. CI runner phải load `.nvmrc`.
   - Không skip/xoá/loại test khỏi cấu hình.
   - Kết quả: **690/690 PASS** dưới Node 24 (36 file test — thêm 1 test SECURITY INVOKER cho H5).

2. **Mục 3 vòng 3 — H5 chuyển `SECURITY DEFINER` → `SECURITY INVOKER`:**
   - Hàm chỉ xử lý chuỗi, không đọc/ghi DB → không cần bypass RLS → đặc quyền tối thiểu.
   - Giữ `IMMUTABLE` (pure function của input).
   - Giữ `SET search_path = public, pg_catalog` — bảo vệ khỏi caller có search_path độc hại.
   - Giữ `REVOKE ALL FROM PUBLIC, anon, authenticated` + KHÔNG `GRANT` — client không gọi trực tiếp; RPC `SECURITY DEFINER` (owner postgres) vẫn gọi được nhờ ownership.
   - Static test bổ sung: `describe("cấu trúc chung")` chia `HELPERS_DEFINER` (H1-H4) và `HELPERS_INVOKER` (H5); test riêng verify H5 có `SECURITY INVOKER` + KHÔNG có `SECURITY DEFINER` + `IMMUTABLE` + `SET search_path`.

3. **Mục 4 vòng 3 — Siết validation URL:**
   - Bổ sung check backslash `\` (dùng `position('\' in v_url)`).
   - Bổ sung check authority rỗng: trích `v_authority := split_part(v_url, '/', 3)` rồi cắt tại `?` và `#` → nếu `char_length = 0` → RAISE. Chặn `https:///path`, `https://?query`, `https://#fragment`.
   - Dùng `starts_with(v_url, 'https://')` cho prefix HTTPS strict (rẻ + rõ ý định hơn regex).
   - Regex vẫn double-check cuối cùng — chống ký tự lạ ngoài charset an toàn.
   - Bổ sung integration case I14-I20: authority-empty-slash, authority-empty-query, authority-empty-fragment, backslash, tab-inside, protocol-relative, too-long (>2048).
   - Vẫn KHÔNG tự HTTP crawl. Vẫn KHÔNG tuyên bố URL "đã an toàn tuyệt đối".

## 0. Delta vòng 2 (so với vòng 1)

Codex vòng 1 (ZIP v1 SHA-256 `20afde9e…7b59d08`) chốt 3 điểm sửa bắt buộc:

1. **Mục 2 — `revoke_lesson_from_class` đối xứng với student:**
   - Thay `PERFORM _require_teacher_class_scope(...)` cứng bằng logic OR-based:
     `NOT is_current_user_admin() → creator=self ✓ AND (is_class_teacher(class) OR granted_by=self)`.
   - Teacher bị gỡ khỏi lớp vẫn thu hồi được LCP mình cấp; admin bypass; no-op no-audit khi không active.
   - Case tích hợp: `T7_TEACHER_REVOKE_CLASS_AS_GRANTOR_AFTER_REMOVED` + chiều denial `X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR`.

2. **Mục 3 — Kiểm soát `source_url` qua helper dùng chung:**
   - Thêm helper H5 `_validate_lesson_source_url(TEXT) RETURNS TEXT` — SECURITY DEFINER, IMMUTABLE, REVOKE ALL FROM PUBLIC/anon/authenticated (KHÔNG GRANT).
   - Chấp nhận: HTTPS tuyệt đối, length ∈ [12, 2048].
   - Chặn: NULL/whitespace-only/empty, control chars, whitespace bên trong, `javascript:`/`data:`/`file:`/`http:`, relative URL, `user:pass@` userinfo. ERRCODE `check_violation` (23514).
   - `btrim` trước lưu — không audit URL — không tự crawl.
   - `create_lesson` gán `v_url := public._validate_lesson_source_url(p_source_url)` và INSERT với `v_url`.
   - `update_lesson` gọi cùng helper trong nhánh `IF p_patch ? 'source_url'` — KHÔNG đường vòng qua CHECK constraint bảng.
   - Cases tích hợp: `I10_UPDATE_URL_HTTP_BLOCKED`, `I11_UPDATE_URL_JAVASCRIPT_BLOCKED`, `I12_URL_USERINFO_BLOCKED`, `I13_URL_TRIMMED_BEFORE_STORE`.
   - Meta audit `lesson.create` không còn `title`/`source_url` (chỉ `slug` + `skill`).

3. **Mục 4 — Chống race `lesson.view`:**
   - `record_lesson_view` gọi `PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_lesson_id::text, 0))` NGAY TRƯỚC EXISTS-check 60s.
   - Transaction-scoped (auto giải phóng ở COMMIT/ROLLBACK) → không leak khi client dùng connection pool.
   - Key kết hợp `(actor, lesson)` → hai request cùng cặp bị serialize; các cặp khác chạy song song, không deadlock.
   - KHÔNG dùng session-level `pg_advisory_lock`. KHÔNG nuốt lỗi audit (không có `EXCEPTION WHEN OTHERS`).

Header migration 007 đã bump comment sang "vòng 1 → vòng 2" + block chú thích chi tiết 3 khu vực thay đổi. Không sửa migration 001-006 (6 SHA giữ nguyên).

## 1. Phạm vi vòng 1

**Đã làm:**
- Migration 007 (`supabase/migrations/20260924120000_lesson_management_rpcs.sql`, SHA `e6b7c2a820c4c9d3edf647c10ad500aac9f23209296b282cd0a44bce832b18e6`): 4 helper nội bộ + 8 RPC public.
- Static test `tests/migration-007-static.test.ts` (78 case) — 78/78 PASS.
- Integration test SQL `tests/s2c2-integration.sql` + kế hoạch `tests/S2C2_INTEGRATION_PLAN.md` (44 case canonical) — **CHƯA CHẠY** (chưa apply).
- Cập nhật docs: `PROJECT_STATUS.md`, `DECISIONS.md` (Q070), `docs/DATABASE.md`, `docs/SECURITY.md` (§3.1j), `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`.

**Không làm:**
- S2C3 UI (chờ Codex phân công).
- Assignment / ngân hàng đề (thuộc S3).
- Speaking (Q002 loại).
- Không tự sao chép nội dung GitHub Pages.
- Không upload HTML/ZIP.
- Không đồng bộ tự động GitHub.
- Không sửa migration 001-006.
- Không apply migration 007 lên Supabase dev.
- Không commit / push / deploy.
- Không tạo tài khoản / dữ liệu thật.

## 2. Danh sách RPC + helper

### 2.1 Helper nội bộ (KHÔNG grant client)

| # | Function | Signature | Return | Nhiệm vụ |
|---|---|---|---|---|
| H1 | `_require_active_lesson_manager` | `()` | void | Admin OR teacher active |
| H2 | `_require_lesson_owner_or_admin` | `(p_lesson_id UUID)` | void | Admin OR creator lesson |
| H3 | `_require_teacher_class_scope` | `(p_class_id UUID)` | void | Admin bypass; teacher active phụ trách class active |
| H4 | `_require_teacher_student_scope` | `(p_student_id UUID)` | void | Admin bypass; teacher cùng lớp active với student |
| H5 (vòng 2) | `_validate_lesson_source_url` | `(p_url TEXT)` | TEXT (trimmed) | Validate strict HTTPS, chặn `javascript:`/`data:`/`file:`/`http:`/relative/userinfo/whitespace/control chars, length [12, 2048] |

Tất cả: SECURITY DEFINER + SET search_path + REVOKE ALL FROM PUBLIC, anon, authenticated. **Không** GRANT EXECUTE cho ai — chỉ dùng nội bộ trong RPC. H5 IMMUTABLE (pure function).

### 2.2 RPC public (GRANT authenticated)

| # | Function | Signature | Return | Audit action |
|---|---|---|---|---|
| R1 | `create_lesson` | `(p_title TEXT, p_slug TEXT, p_description TEXT, p_program TEXT, p_level TEXT, p_skill TEXT, p_topic TEXT, p_order_no INT, p_source_url TEXT, p_is_public_warning BOOLEAN)` | UUID | `lesson.create` |
| R2 | `update_lesson` | `(p_lesson_id UUID, p_expected_updated_at TIMESTAMPTZ, p_patch JSONB)` | TIMESTAMPTZ (new updated_at) | `lesson.update` |
| R3 | `archive_lesson` | `(p_lesson_id UUID)` | UUID | `lesson.archive` (idempotent) |
| R4 | `grant_lesson_to_class` | `(p_lesson_id UUID, p_class_id UUID)` | UUID (LCP.id) | `lesson.permission.class.grant` (idempotent) |
| R5 | `revoke_lesson_from_class` | `(p_lesson_id UUID, p_class_id UUID)` | UUID or NULL | `lesson.permission.class.revoke` (idempotent) |
| R6 | `grant_lesson_to_student` | `(p_lesson_id UUID, p_student_id UUID)` | UUID (LUP.id) | `lesson.permission.user.grant` (idempotent) |
| R7 | `revoke_lesson_from_student` | `(p_lesson_id UUID, p_student_id UUID)` | UUID or NULL | `lesson.permission.user.revoke` (idempotent) |
| R8 | `record_lesson_view` | `(p_lesson_id UUID)` | TABLE(lesson_id UUID, title TEXT, source_url TEXT, is_public_warning BOOLEAN) | `lesson.view` (anti-spam 60s) |

Tất cả: SECURITY DEFINER + SET search_path + REVOKE ALL FROM PUBLIC, anon, authenticated + GRANT EXECUTE TO authenticated.

## 3. Ma trận quyền

### 3.1 Admin

| RPC | Cho phép | Ràng buộc |
|---|---|---|
| create_lesson | ✅ | admin active + input hợp lệ |
| update_lesson | ✅ | mọi lesson active + expected_updated_at khớp |
| archive_lesson | ✅ | mọi lesson |
| grant_lesson_to_class | ✅ | lesson active + class active |
| revoke_lesson_from_class | ✅ | LCP active |
| grant_lesson_to_student | ✅ | lesson active + student active |
| revoke_lesson_from_student | ✅ | LUP active |
| record_lesson_view | ✅ | lesson active + admin session |

### 3.2 Teacher active

| RPC | Cho phép | Ràng buộc |
|---|---|---|
| create_lesson | ✅ | teacher active (trigger tg_validate_lesson_creator verify) |
| update_lesson | ✅ | chỉ lesson do mình tạo, còn active |
| archive_lesson | ✅ | chỉ lesson do mình tạo |
| grant_lesson_to_class | ✅ | lesson do mình tạo + class active + mình đang phụ trách class |
| revoke_lesson_from_class | ✅ | lesson do mình tạo + class trong scope |
| grant_lesson_to_student | ✅ | lesson do mình tạo + student trong lớp mình phụ trách active |
| revoke_lesson_from_student | ✅ | lesson do mình tạo + (student còn scope OR `granted_by=self`) |
| record_lesson_view | ✅ | lesson do mình tạo (qua `can_current_user_view_lesson`) |

### 3.3 Student active

| RPC | Cho phép |
|---|---|
| create_lesson / update_lesson / archive_lesson | ❌ RAISE `insufficient_privilege` |
| grant_lesson_to_* / revoke_lesson_from_* | ❌ RAISE |
| record_lesson_view | ✅ chỉ lesson mà `can_current_user_view_lesson()` trả TRUE (LUP active hoặc LCP active + membership student active + lesson active) |

### 3.4 Anonymous / inactive profile

- Mọi RPC → RAISE (`_require_active_lesson_manager`/`record_lesson_view` chặn `auth.uid() IS NULL` hoặc profile không active).

## 4. Quy tắc teacher revoke permission khi student rời lớp (Codex mục 3.8)

**Phân tích 2 phương án:**

- **PA1:** Teacher chỉ revoke khi student còn trong scope class mình. → Nếu membership vừa kết thúc, teacher mất khả năng thu hồi LUP mình đã cấp; audit lộn xộn.
- **PA2 (chọn):** Teacher revoke được nếu là creator lesson VÀ (student còn scope OR `granted_by = auth.uid()`). → Teacher vẫn thu hồi được LUP mình cấp kể cả sau khi student rời lớp; admin luôn bypass.

**Code:**
```
IF NOT public.is_current_user_admin() THEN
    ... check v_creator = v_uid ...
    v_still_scope := public.is_teacher_of_student(p_student_id);
    SELECT granted_by INTO v_grantor FROM public.lesson_user_permissions
     WHERE lesson_id = p_lesson_id AND user_id = p_student_id AND revoked_at IS NULL;
    IF NOT v_still_scope AND (v_grantor IS DISTINCT FROM v_uid) THEN RAISE ... END IF;
END IF;
```

Test `T6_TEACHER_REVOKE_AS_GRANTOR_AFTER_LEAVE` chứng minh runtime.

**Vòng 2 mở rộng cùng quy tắc cho class:** `revoke_lesson_from_class` refactor đối xứng — thay `PERFORM _require_teacher_class_scope(...)` cứng bằng cùng cấu trúc OR (dùng `is_class_teacher` thay cho `is_teacher_of_student`). Tests `T7_TEACHER_REVOKE_CLASS_AS_GRANTOR_AFTER_REMOVED` (positive: teacher bị gỡ khỏi lớp vẫn revoke được LCP mình cấp) và `X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR` (negative: creator lesson nhưng không grantor + không scope → 42501) verify.

## 5. Thiết kế chống duplicate/race

Đối với grant class/student:

1. **Idempotent read-first:** `SELECT id INTO v_id FROM ... WHERE ... AND revoked_at IS NULL`. Nếu FOUND → RETURN id + không audit lặp.
2. **INSERT trong BEGIN/EXCEPTION:** partial unique index của migration 006 chặn 2 active cùng cặp. Nếu race → RAISE `unique_violation` → bắt trong `EXCEPTION WHEN unique_violation` → re-SELECT id vừa được transaction song song tạo → RETURN. Không tạo audit thứ hai.
3. **Không nuốt exception khác:** chỉ bắt `unique_violation`. Các lỗi khác (trigger validate, FK) vẫn propagate.

Đối với revoke class/student:

1. `SELECT id ... WHERE revoked_at IS NULL`. Nếu không FOUND → RETURN NULL (no-op, không audit).
2. UPDATE với `WHERE id = v_id AND revoked_at IS NULL` (double-check). ROW_COUNT verify.

Test I1 (dup grant), I2 (regrant), I3 (revoke × 2 no audit) verify.

## 6. Thiết kế audit + rollback

- Mọi RPC mutation gọi `PERFORM public.log_audit(...)` **sau** business op **trong cùng transaction** (theo pattern S2B1).
- Nếu `log_audit` RAISE (e.g., meta > 8KB, hoặc trigger fault injection) → PL/pgSQL subtransaction rollback toàn bộ RPC → INSERT/UPDATE nghiệp vụ mất.
- **Không** `EXCEPTION WHEN OTHERS` bọc RPC — để lỗi propagate.
- Meta audit tối thiểu: ID quan hệ (lesson_id, class_id, user_id), keys_updated (không giá trị PII), source_type. Không email/full_name/URL query/token.

Test I9 (fault injection): trigger tạm RAISE `S2C2_I9_AUDIT_FAULT_INJECTED` trên `audit_logs` → `create_lesson` fail → lesson count không tăng.

## 7. Thiết kế record_lesson_view + chống spam

**Flow:**
1. Kiểm `auth.uid() != NULL`, profile active.
2. Kiểm `can_current_user_view_lesson(p_lesson_id)` = TRUE (helper migration 006 bao trọn admin/teacher creator/student với LUP hoặc LCP + membership).
3. **(Vòng 2 mục 4)** `PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_lesson_id::text, 0))` — serialize theo cặp `(actor, lesson)`.
4. Kiểm anti-spam: `EXISTS (SELECT 1 FROM audit_logs WHERE actor_id=v_uid AND action='lesson.view' AND target_id=p_lesson_id AND created_at > now() - interval '60 seconds')`.
5. Nếu KHÔNG spam → `PERFORM log_audit('lesson.view', 'lesson', p_lesson_id, jsonb_build_object('source_type', v_row.source_type))`.
6. `RETURN QUERY SELECT id, title, source_url, is_public_warning`.

**Meta:** chỉ `source_type`. **KHÔNG** `source_url`, `title`, hoặc query nhạy cảm.

**Cửa sổ 60s cứng:** không tạo bảng analytics mới. Tận dụng index `audit_logs_target_idx (target_type, target_id, created_at DESC)` của migration 001 để query nhanh. Trade-off: user gọi 100 lần/60s vẫn nhận URL, chỉ có 1 audit — chấp nhận vì mục đích là chứng minh "thao tác qua hệ thống", không phải rate-limit HTTP.

**Chống race (vòng 2 mục 4):** Trước bước 4, hai request đồng thời cùng `(v_uid, p_lesson_id)` có thể vượt qua EXISTS-check song song rồi cả hai INSERT audit thứ hai. `pg_advisory_xact_lock` serialize theo cặp — request thứ hai đợi request đầu commit, đọc lại EXISTS đã có audit, đi nhánh SKIP. Lock scope transaction → tự động giải phóng khi COMMIT/ROLLBACK (không cần unlock thủ công, an toàn khi connection pool tái sử dụng). Key khác nhau (users khác nhau, hay lessons khác nhau) không xung đột → không deadlock giữa cặp khác. `hashtextextended` cho phân bố tốt, ít va chạm.

Test V2 (spam window) verify + static test kiểm regex `PERFORM pg_advisory_xact_lock(...)` xuất hiện TRƯỚC EXISTS-check.

## 8. Danh sách file thêm/sửa

**Mới (4):**
- `supabase/migrations/20260924120000_lesson_management_rpcs.sql`
- `tests/migration-007-static.test.ts`
- `tests/s2c2-integration.sql`
- `tests/S2C2_INTEGRATION_PLAN.md`
- `docs/S2C2_IMPLEMENTATION_RESULTS.md` (file này)

**Sửa (6):**
- `PROJECT_STATUS.md`
- `DECISIONS.md` — Q070
- `docs/DATABASE.md` — §5 ghi chú migration 007 chưa apply
- `docs/SECURITY.md` — §3.1j mới
- `docs/ARCHITECTURE.md` — §4.6 mới
- `docs/IMPLEMENTATION_PLAN.md` — S2C2 status

## 9. Kết quả test

**Static (vòng 2): 91/91 PASS** cho `migration-007-static.test.ts` (thêm 13 case vòng 2 vào 78 case vòng 1). Full suite 686/689 PASS — 3 fail còn lại là `s1c-*` glob API pre-existing (không liên quan migration 007).

Bao phủ static (13 test vòng 2):
- H5 `_validate_lesson_source_url`: tồn tại, SECURITY DEFINER, IMMUTABLE, SET search_path, REVOKE PUBLIC/anon/authenticated + KHÔNG GRANT.
- H5 body regex: `btrim`, char_length rỗng + range [12, 2048], `[[:cntrl:]]`, whitespace `\s`, regex `^https://`, `position('@' in split_part(v_url,'/',3))`.
- `create_lesson` gọi `v_url := public._validate_lesson_source_url(p_source_url)` + INSERT dùng `v_url`.
- `update_lesson` gọi cùng helper khi patch có `source_url`.
- Meta audit `lesson.create` không chứa `title`/`source_url`/`v_url` — chỉ `slug` + `skill`.
- `revoke_lesson_from_class` KHÔNG còn `PERFORM _require_teacher_class_scope`; có `v_still_scope := is_class_teacher`, `SELECT granted_by INTO v_grantor` từ `lesson_class_permissions`, block `IF NOT v_still_scope AND (v_grantor IS DISTINCT FROM v_uid) THEN RAISE`.
- `record_lesson_view`: có `PERFORM pg_advisory_xact_lock(hashtextextended(...))` với key kết hợp `v_uid::text` + `p_lesson_id::text`; KHÔNG có `pg_advisory_lock` session-level; lock nằm TRƯỚC EXISTS-check; KHÔNG `EXCEPTION WHEN OTHERS` bọc `log_audit`.
- Header ghi rõ "vòng 2".

Bao phủ static (78 vòng 1 giữ nguyên): xem section vòng 1.

Integration: **50 case canonical** (bổ sung T7, X7, I10, I11, I12, I13 so với vòng 1). Cập nhật `H_FUNCTION_COUNT` từ 4 helper + 8 RPC (12) sang 5 helper + 8 RPC (13). **CHƯA CHẠY** (chưa apply). Chi tiết `tests/S2C2_INTEGRATION_PLAN.md` (kế hoạch vòng 1 đã cover khung, vòng 2 mở rộng ở cùng file suite).

## 10. Xác nhận không làm ngoài phạm vi

- **CHƯA apply migration 007** lên Supabase dev.
- **CHƯA commit/push/deploy**.
- **Không sửa migration 001-006** (6 SHA giữ nguyên).
- **Không tạo UI** (S2C3).
- **Không tạo Assignment/ngân hàng đề** (S3).
- **Không tạo Speaking** (Q002 loại).
- **Không tự sao chép GitHub Pages** — chỉ ghi audit `lesson.view` + trả URL.
- **Không tạo tài khoản/dữ liệu thật**.
- **Không cấu hình DNS/domain/hosting**.
- **Không tự crawl `source_url`** — helper `_validate_lesson_source_url` chỉ syntactic check, không HTTP fetch.
- **Không session-level advisory lock** — chỉ `pg_advisory_xact_lock` (auto-release trên COMMIT/ROLLBACK).

## 11. Delta files vòng 2

**Sửa (5):**
- `supabase/migrations/20260924120000_lesson_management_rpcs.sql`
  - Header comment bump "vòng 1 → vòng 2" + 3 section chú thích mới (teacher revoke rule đối xứng, anti-spam view + advisory lock, source URL validation).
  - Thêm H5 helper `_validate_lesson_source_url` (giữa H4 và section 1).
  - `create_lesson`: declare `v_url TEXT`, gọi helper H5, INSERT dùng `v_url`, bỏ `title`/`source_url` khỏi meta audit.
  - `update_lesson`: nhánh `IF p_patch ? 'source_url'` gọi helper H5 (không đường vòng qua CHECK bảng).
  - `revoke_lesson_from_class`: thay `PERFORM _require_teacher_class_scope` bằng khối OR-based (declare thêm `v_grantor`, `v_still_scope`).
  - `record_lesson_view`: thêm `PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_lesson_id::text, 0))` TRƯỚC EXISTS-check.
- `tests/migration-007-static.test.ts`
  - Bổ sung H5 vào `HELPERS` array → auto-cover cấu trúc chung + REVOKE.
  - Bổ sung describe "Source URL validation helper (vòng 2 mục 3)" — 6 test.
  - Bổ sung describe "Advisory lock record_lesson_view (vòng 2 mục 4)" — 3 test.
  - Bổ sung test "revoke_lesson_from_class quy tắc đối xứng" trong describe teacher revoke rule.
  - Bump assertion header "Codex S2C2 vòng 1 → vòng 2".
- `tests/s2c2-integration.sql`
  - Thêm T7 (revoke class as grantor after removed) + X7 (class revoke denial out of scope not grantor).
  - Thêm I10-I13 (URL validation qua helper).
  - Cập nhật `H_FUNCTION_COUNT` từ 4→5 helper.
  - Bump `v_expected_count` 44 → 50 + cập nhật canonical list.
- `docs/S2C2_IMPLEMENTATION_RESULTS.md` (file này) — thêm section 0/11, cập nhật section 2.1/4/7/9/10.
- `PROJECT_STATUS.md` + `DECISIONS.md` (Q071 vòng 2).
