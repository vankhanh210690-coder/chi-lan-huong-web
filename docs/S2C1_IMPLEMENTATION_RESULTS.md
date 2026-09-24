# S2C1 — Nền tảng dữ liệu bài giảng và phân quyền

**Ngày:** 2026-09-24 (vòng 4 — Codex duyệt apply migration + chạy integration runtime).
**Sprint trước:** S2B2 (commit `2a75833`, CI xanh) + S2B2.5 runtime DEFERRED (commit `998c328`).
**Trạng thái:** Migration 006 SHA `77f1c688…7698d` **đã apply** Supabase dev `uumqymwawytbfmiryqeo`; integration runtime **74/74 PASS, 0 FAIL, 0 DEFERRED**; rollback sạch tuyệt đối. Chi tiết `docs/S2C1_INTEGRATION_RESULTS.md`. **Chưa commit/push, chưa deploy, chưa bắt đầu S2C2 — chờ Codex nghiệm thu vòng 4.**

## Vòng 4 — Apply migration + integration runtime PASS (Codex duyệt sau nghiệm thu ZIP v3)

### Gia cố harness (Codex vòng 4 mục 2)
- **H1_FUNCTION_COUNT** (mục 2.1): case runtime đếm chính xác 3 helper + 4 trigger = 7 function. FAIL nếu thiếu/thừa. Không dùng vòng FOR ... LOOP (chỉ duyệt function tồn tại).
- **Fail-safe DEFERRED = 0 + PASS = expected** (mục 2.2): TỔNG KẾT bổ sung RAISE khi DEFERRED > 0 hoặc PASS ≠ expected_count. Chuyển S2C2 yêu cầu tất cả canonical case PASS runtime.
- Canonical count cập nhật 73 → **74** (thêm `H1_FUNCTION_COUNT`).

### Sửa harness runtime (không đụng migration 006 SHA)
- **Fixture `classes`**: bảng `classes` (migration 004) không có cột `archived_at` — sửa INSERT active + UPDATE archived (2 chỗ: setup Class Archived + TS6). Bảng `lessons` mới có `archived_at`.
- **Kiểu biến pg_proc**: thêm `v_fn_oid OID` chuyên cho H1 loops thay vì reuse `v_temp_id UUID` (mismatch kiểu).
- **pg_temp permissions**: `pg_temp.rec/pass/fail/defer` chuyển sang LANGUAGE plpgsql SECURITY DEFINER + GRANT USAGE pg_temp schema + EXECUTE cho anon/authenticated (transaction-scoped, rollback drops mọi thứ). Trước đây LANGUAGE sql (owner-only) → `permission denied for table _test_results` khi test chuyển `SET LOCAL role anon/authenticated`.

### Apply migration 006 (Codex vòng 4 mục 4)
- Gửi nguyên file (SHA `77f1c688…7698d`, 37,286 byte) qua `SUPABASE_BETA_RUN_SQL_QUERY`.
- **Verify catalog:** 3 bảng + 3 helper + 4 trigger fn + 11 policy + RLS ENABLE+FORCE + grants `authenticated` chỉ SELECT + PUBLIC/anon 0.
- Không apply lại migration 001-005. Không dùng service-role trong source/log.

### Integration runtime (Codex vòng 4 mục 5)
- **Kết quả: TOTAL=74, PASS=74, FAIL=0, DEFERRED=0.** Canonical missing/extra = 0.
- Bao phủ: 1 setup + 8 H1 + 3 H2 + 4 H3 + 4 A + 5 T + 7 S + 3 OV + 18 I + 9 R + 3 ARC + 8 TS = **74 case canonical**.
- Fixture UUID cố định, email `@test.local`, không dữ liệu thật.

### Post-rollback verify (Codex vòng 4 mục 6)
- Read-only sau rollback: `lessons=0, lcp=0, lup=0, s2c1_classes=0, memberships=0, test_users=0, profiles=0, audit_logs=0`. Sạch tuyệt đối.
- Migration 006 production objects vẫn nguyên: 3 bảng + 3 helper + 4 trigger fn + 11 policy.

### Migration 006 SHA vòng 4

- Vòng 1: `bb73dfb4e621b5440481d511137ecc8f30a4437b85a2bb636171d93669061f10` (thay thế).
- Vòng 2: `505924a2727dc7356916dc9625a0ef8505deb6893f88fd51f1b34731dd8d3b35` (thay thế).
- Vòng 3: `77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d` (giữ nguyên vòng 4 — file KHÔNG đổi khi apply).

## Vòng 3 — 4 nhóm sửa theo Codex (nghiệm thu ZIP v2)

### Mục II — Xóa TS3 PASS giả
- **Trước:** TS3 gọi `pg_temp.pass('TS3_TEACHER2_LESSON_CREATOR_SEES_OWN', ...)` như ghi chú, không có assertion thực tế.
- **Sau:** Thêm fixture `v_teacher_3` (teacher active, KHÔNG phụ trách lớp, KHÔNG là creator). Rewrite thành `TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP`: cấp LUP student_a trên lesson_2 → chuyển session sang teacher_3 → SELECT LUP theo `id` → PASS khi `COUNT=0`, FAIL nếu thấy.

### Mục III — Hoàn thiện helper `is_teacher_of_student`
- **Trước:** helper chỉ kiểm caller là teacher active và membership/class active. Không verify trạng thái HIỆN TẠI của target profile — tài khoản student có thể bị khoá sau khi permission/membership được tạo, helper vẫn trả TRUE.
- **Sau:** thêm SELECT `role, is_active` INTO `v_target_role, v_target_active` FROM profiles WHERE id = p_student_id. Kiểm `NOT FOUND OR v_target_active IS DISTINCT FROM TRUE OR v_target_role <> 'student'` → RETURN FALSE. Fail-closed.
- **Test runtime:** `TS8_TARGET_PROFILE_INACTIVE` — khoá profile student_a (giữ membership active) → teacher_1 phụ trách Class 1 KHÔNG được thấy LUP student_a. Sau test khôi phục fixture.

### Mục IV — Runtime security harness sweep 3 helper
- **Trước:** H1 loop chỉ sweep 2 helper (`is_lesson_creator`, `can_current_user_view_lesson`) + 4 trigger = 6 function. Note ghi "2 helper" / "6 function".
- **Sau:** H1_HELPER_PUBLIC_LEAK + H1_SECDEF_SEARCH_PATH sweep **3 helper** (thêm `is_teacher_of_student`). Note cập nhật "3 helper" / "7 function". Bổ sung **H1_HELPER_AUTH_EXEC** verify `authenticated` có EXECUTE trên đủ 3 helper + trigger function KHÔNG cấp EXECUTE cho PUBLIC/anon/authenticated. TS7 gộp existence + grants thành 1 case `TS7_HELPER_GRANTS` (không đếm trùng).

### Mục V — Canonical case list + kiểm tổng
- **Trước:** `H2_ANON_ALL` là nhánh thay thế H2 riêng lẻ (fail-only fallback); `SETUP_ARCHIVE_LIFECYCLE` chỉ ghi khi FAIL. Số case danh nghĩa 70, có thể lệch runtime.
- **Sau:**
  - Xoá `H2_ANON_ALL`. H2_ANON_LESSONS/LCP/LUP tự có PASS/FAIL với note nếu RLS cấm SELECT.
  - `SETUP_ARCHIVE_LIFECYCLE` → **`H_SETUP_ARCHIVE_LIFECYCLE`** có PASS branch (case thật, PASS khi archived lesson được tạo qua active → archived + server đặt archived_at).
  - Cuối script: `v_canonical CONSTANT TEXT[]` liệt kê **73 test_id**; kiểm missing/extra/count mismatch → RAISE EXCEPTION nếu lệch. `v_expected_count = 73`.
- Docs cập nhật: tổng canonical **73** (thay 70 vòng 2). Không ghi PASS runtime nếu chưa chạy.

### Migration 006 SHA vòng 3

- Vòng 1 SHA: `bb73dfb4e621b5440481d511137ecc8f30a4437b85a2bb636171d93669061f10` (thay thế).
- Vòng 2 SHA: `505924a2727dc7356916dc9625a0ef8505deb6893f88fd51f1b34731dd8d3b35` (thay thế).
- **Vòng 3 SHA: `77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d`.**

## Vòng 2 — 4 nhóm sửa theo Codex

### Mục II — Fix integration fixture archived
- Trước: fixture INSERT trực tiếp lesson `status='archived', archived_at=now()` — mâu thuẫn với trigger `tg_validate_lesson_creator` chặn INSERT archived.
- Sau: INSERT lesson `status='active'` rồi `UPDATE status='archived'` để trigger tự set `archived_at`. Không tắt trigger, không bypass. Sau UPDATE, verify `archived_at IS NOT NULL` (fail-safe).
- Static test bổ sung `Archive: trigger LUÔN gán archived_at := now()` — chống hồi quy conditional gán.

### Mục III — Revoke fields immutable sau lần revoke đầu
- Trước: trigger LCP/LUP chỉ chặn unset `revoked_at IS NULL`. Vẫn cho phép đổi timestamp, đổi `revoked_by`, hoặc unset `revoked_by`.
- Sau: nhánh mới `IF OLD.revoked_at IS NOT NULL THEN` — cả `revoked_at` và `revoked_by` immutable. Nhánh `ELSE` chỉ chấp nhận 2 kịch bản: (a) không transition (cả 2 giữ NULL), (b) transition duy nhất active→revoked (cả 2 NOT NULL, hợp lệ). Rule đồng bộ NULL/NOT NULL fail-closed.
- Áp dụng đối xứng LCP + LUP.
- Integration bổ sung R1-R9 (9 case): đổi `revoked_at`, đổi `revoked_by`, unset cả hai, unset một, cấp lại bằng bản ghi mới, set không đồng bộ.

### Mục IV — Server-set archived_at (không tin client)
- Trước: `IF NEW.archived_at IS NULL THEN NEW.archived_at := now()` — client có thể truyền `archived_at` giả (ví dụ 2099) và bypass gán.
- Sau: `NEW.archived_at := now()` KHÔNG conditional. Client truyền gì cũng bị overwrite. Bổ sung immutable check khi `OLD.status='archived' AND NEW.status='archived'` — không cho đổi timestamp đã ghi.
- Integration bổ sung ARC1-ARC3 (3 case): client truyền timestamp giả bị overwrite, server đặt trong khoảng lời gọi UPDATE, archived_at immutable sau khi ghi.

### Mục V — Teacher xem LUP của student trong lớp mình
- Trước: policy LUP chỉ cho teacher xem LUP của lesson mình tạo. Thiếu trường hợp teacher phụ trách lớp thấy LUP của student trong lớp đó (dù lesson do teacher khác tạo).
- Sau:
  - Helper mới `public.is_teacher_of_student(uuid) → boolean` — SECURITY DEFINER + STABLE + SET search_path + REVOKE PUBLIC + GRANT authenticated. Kiểm caller = teacher active, target ≠ caller, tồn tại ít nhất 1 lớp active mà caller có membership teacher active + target có membership student active trong cùng lớp. Chỉ trả BOOLEAN, không lộ dữ liệu.
  - Policy mới `lup_select_teacher_of_student` USING `is_current_user_active() AND is_teacher_of_student(user_id)`. Chống recursion RLS bằng cách dùng helper (không query trực tiếp bảng phụ trong USING).
- Integration bổ sung TS1-TS7 (7 case): teacher_1 thấy LUP của student_a qua đường lớp (lesson do teacher_2 tạo), teacher_1 không thấy LUP của student_b (khác lớp), teacher inactive membership → không thấy, student inactive membership → không thấy, class archived → không thấy, helper grants đúng chuẩn (PUBLIC 0, authenticated EXECUTE).

### Migration 006 SHA vòng 2

- Vòng 1 SHA: `bb73dfb4e621b5440481d511137ecc8f30a4437b85a2bb636171d93669061f10` (thay thế).
- **Vòng 2 SHA: `505924a2727dc7356916dc9625a0ef8505deb6893f88fd51f1b34731dd8d3b35`.**



## 1. Phạm vi vòng 1

**Đã làm:**
- Migration 006 (`supabase/migrations/20260923110000_create_lessons_and_permissions.sql`): 3 bảng + 6 function (2 helper + 4 trigger) + 10 RLS policy + ENABLE/FORCE + GRANT/REVOKE.
- Static test `tests/migration-006-static.test.ts` — **vòng 3: 80/80 PASS** (vòng 2 là 70; +10 test semantics/integration script structure).
- Integration test SQL `tests/s2c1-integration.sql` + kế hoạch `tests/S2C1_INTEGRATION_PLAN.md` (**73 case canonical** vòng 3 = 70 vòng 2 + TS8 + H1_HELPER_AUTH_EXEC + H_SETUP_ARCHIVE_LIFECYCLE mới) — **CHƯA CHẠY** (chưa apply). Không có case PASS runtime.
- Cập nhật docs: `docs/DATABASE.md` §3.3 + §4 + §5, `docs/SECURITY.md` §3.1i, `docs/ARCHITECTURE.md` §4.5 + §9, `docs/IMPLEMENTATION_PLAN.md`, `DECISIONS.md` (Q066), `PROJECT_STATUS.md`.
- Sửa nhất quán `class_members` → `class_memberships` ở docs hiện hành (giữ nguyên văn Q ghi lịch sử).

**Chưa làm (S2C2/S2C3):**
- RPC tạo/sửa/lưu trữ bài giảng (`create_lesson`, `update_lesson`, `archive_lesson`).
- RPC cấp/thu hồi quyền (`grant_lesson_class`, `revoke_lesson_class`, `grant_lesson_user`, `revoke_lesson_user`).
- RPC ghi nhận mở bài giảng (`record_lesson_view` — ghi audit `lesson.view` trước khi trả URL).
- Giao diện admin/teacher/student.
- Đồng bộ tự động GitHub / upload HTML / ZIP / Supabase Storage.
- Liên kết lỗi Writing với bài giảng (Q043 Post-MVP).
- Bài giảng Speaking (Q002 loại).
- Assignment / ngân hàng đề (S3).
- Migration apply lên Supabase dev (chờ Codex duyệt file trước).
- Tài khoản / dữ liệu thật.

## 2. Mô hình ba bảng

### 2.1 `public.lessons`

| Cột | Kiểu | Ràng buộc chính |
|---|---|---|
| `id` | UUID | PK, `gen_random_uuid()` |
| `title` | TEXT | NOT NULL, btrim, 1-200 ký tự |
| `slug` | TEXT | NOT NULL, btrim, 1-120, charset `[a-z0-9-]`, unique case-insensitive qua `LOWER(slug)` |
| `description` | TEXT | ≤ 4000 ký tự |
| `program`, `level`, `topic` | TEXT | tuỳ chọn |
| `order_no` | INT | ≥ 0 |
| `skill` | TEXT | NOT NULL, IN `{writing,vocabulary,grammar,listening,reading}` — **không 'speaking'** |
| `source_type` | TEXT | NOT NULL, `= 'external_link'` (MVP theo Q044) |
| `source_url` | TEXT | NOT NULL, regex `^https://…$` + chặn credential + độ dài 12-2048 |
| `is_public_warning` | BOOLEAN | NOT NULL DEFAULT TRUE |
| `status` | TEXT | NOT NULL, IN `{active, archived}`, lifecycle 2 chiều với `archived_at` |
| `archived_at` | TIMESTAMPTZ | NULL khi active, NOT NULL khi archived |
| `created_by` | UUID | NOT NULL FK profiles ON DELETE RESTRICT |
| `created_at`, `updated_at` | TIMESTAMPTZ | server-set |

Index: `lessons_slug_lower_key` (unique), `lessons_status_created_idx`, `lessons_created_by_idx`, `lessons_skill_status_idx`.

### 2.2 `public.lesson_class_permissions` (LCP)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | UUID | PK |
| `lesson_id` | UUID | NOT NULL FK lessons ON DELETE RESTRICT |
| `class_id` | UUID | NOT NULL FK classes ON DELETE RESTRICT |
| `granted_by` | UUID | NOT NULL FK profiles ON DELETE RESTRICT |
| `granted_at` | TIMESTAMPTZ | NOT NULL DEFAULT now() |
| `revoked_at` | TIMESTAMPTZ | NULL = active |
| `revoked_by` | UUID | FK profiles ON DELETE RESTRICT; đồng bộ với `revoked_at` |

CHECK `lcp_revoked_lifecycle`: `(revoked_at IS NULL AND revoked_by IS NULL) OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoked_at >= granted_at)`.

Partial unique index `lcp_unique_active_pair (lesson_id, class_id) WHERE revoked_at IS NULL` — hỗ trợ cấp lại sau revoke.

### 2.3 `public.lesson_user_permissions` (LUP)

Cùng cấu trúc LCP với `user_id` FK profiles thay `class_id`. Target user PHẢI `role='student' AND is_active=TRUE` — trigger validate chặn cấp cho admin/teacher/inactive.

## 3. Ma trận quyền

### 3.1 Admin

- **SELECT**: mọi lesson (kể cả archived), mọi LCP, mọi LUP.
- **INSERT/UPDATE/DELETE**: KHÔNG cấp qua policy — sẽ đi qua RPC S2C2.
- **Audit**: khi RPC S2C2 gọi `log_audit`, admin là actor.

### 3.2 Teacher

- **SELECT lessons**: chỉ lesson do chính mình tạo (`is_lesson_creator`), kể cả archived để review.
- **SELECT LCP**: lesson của mình HOẶC LCP thuộc lớp mình đang teacher active (`is_class_teacher`).
- **SELECT LUP**: chỉ LUP của lesson do mình tạo (`is_lesson_creator`) — teacher KHÔNG thấy LUP của teacher khác.
- **KHÔNG** xem lesson/permission của teacher khác nằm ngoài phạm vi.

### 3.3 Student

- **SELECT lessons active** nếu `can_current_user_view_lesson(id)` trả TRUE (LUP active hoặc LCP active + membership student active).
- **SELECT LCP**: chỉ LCP thuộc lớp mình đang student active + lesson active + permission active. KHÔNG thấy LCP của lớp khác.
- **SELECT LUP**: chỉ LUP của chính mình (`user_id = auth.uid()`) + permission active + lesson active. KHÔNG thấy LUP của student khác.
- Lesson archived, permission revoked, membership inactive → không có đường quyền.
- Profile inactive → 0 dòng.

### 3.4 Anonymous

- 0 dòng đọc (RLS `is_current_user_active` không TRUE khi anon).
- 0 quyền ghi (không có policy INSERT/UPDATE/DELETE, GRANT chỉ SELECT).

### 3.5 Quyền chồng lấp

Nếu student có **cả** LUP + LCP cho cùng lesson: revoke một đường không mất quyền nếu đường còn lại vẫn active. Chỉ mất khi tất cả đường revoked/lesson archived/profile inactive/membership inactive (theo đường LCP).

## 4. Helper, trigger, policy và grants

### 4.1 Helpers (SECURITY DEFINER + STABLE + SET search_path = public, pg_catalog + REVOKE PUBLIC + GRANT authenticated)

| Function | Dùng cho |
|---|---|
| `public.is_lesson_creator(uuid) → boolean` | Policy teacher SELECT + LCP/LUP creator scope |
| `public.can_current_user_view_lesson(uuid) → boolean` | Policy student SELECT lesson — chống recursion RLS |

### 4.2 Trigger (SECURITY DEFINER + SET search_path + REVOKE PUBLIC)

| Trigger function | Attach | Nhiệm vụ |
|---|---|---|
| `tg_lessons_touch_updated_at` | BEFORE UPDATE lessons | cập nhật `updated_at` server-side |
| `tg_validate_lesson_creator` | BEFORE INSERT/UPDATE lessons | INSERT: creator admin/teacher active + không cho INSERT archived; UPDATE: `created_by`/`created_at` immutable + không cho un-archive |
| `tg_validate_lcp` | BEFORE INSERT/UPDATE LCP | Chặn cấp cho lesson/class không active + granted_by admin/teacher active + revoke immutable |
| `tg_validate_lup` | BEFORE INSERT/UPDATE LUP | Chặn cấp cho lesson không active/student non-active/admin/teacher target + granted_by admin/teacher active + revoke immutable |

### 4.3 RLS policies (10 tổng — TẤT CẢ `FOR SELECT TO authenticated`)

- **lessons** (3): `lessons_select_admin`, `lessons_select_teacher_own`, `lessons_select_student_via_permission`.
- **LCP** (4): `lcp_select_admin`, `lcp_select_teacher_of_class`, `lcp_select_teacher_lesson_creator`, `lcp_select_student_in_class`.
- **LUP** (3): `lup_select_admin`, `lup_select_teacher_lesson_creator`, `lup_select_own`.

**Không có** policy INSERT/UPDATE/DELETE.

### 4.4 Grants

```
REVOKE ALL ON public.lessons                  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lesson_class_permissions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lesson_user_permissions  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.lessons                  TO authenticated;
GRANT SELECT ON public.lesson_class_permissions TO authenticated;
GRANT SELECT ON public.lesson_user_permissions  TO authenticated;
```

`service_role`: giữ mặc định Supabase.

## 5. Cách kiểm URL external

Ba lớp bảo vệ:

1. **CHECK regex `lessons_source_url_https`**: `^https://[A-Za-z0-9._~%+-]+(:\d{1,5})?(/[…])?(\?[…])?(#[…])?$` — bắt buộc bắt đầu bằng `https://`. Chặn `http`, `javascript:`, `data:`, `file:`, protocol-relative `//` (do phải bắt đầu `https://`).
2. **CHECK `lessons_source_url_no_userinfo`**: `position('@' in split_part(source_url, '/', 3)) = 0` — chặn `https://user:pass@host`. `split_part` lấy phần host (index 3 sau `https:` `` `` `host`).
3. **CHECK `lessons_source_url_len`**: 12-2048 ký tự.

Test I1-I6 (integration) verify từng scheme độc bị chặn. Test static #4 verify regex prefix + không có nhánh nào chấp nhận `http://`.

**Không hard-code allowlist `github.io`** (Codex mục 4 — allowlist chưa chốt). Thiết kế cho phép bổ sung bằng migration mới hoặc RPC S2C2 nếu Codex duyệt.

## 6. Cách xử lý quyền chồng lấp

`can_current_user_view_lesson(uuid)` sử dụng **OR** giữa 2 đường:

```
IF EXISTS (LUP active) THEN RETURN TRUE;
IF EXISTS (LCP active + class_memberships active + student role) THEN RETURN TRUE;
RETURN FALSE;
```

→ Revoke LUP không ảnh hưởng đường LCP; revoke LCP không ảnh hưởng đường LUP. Chỉ trả FALSE khi cả hai đều mất hiệu lực.

Test OV_REVOKE_LCP_STILL_LUP + OV_REVOKE_BOTH_LOST + OV_REGRANT_LCP_OK verify hành vi này.

## 7. Danh sách file thêm/sửa

**Mới (4):**
- `supabase/migrations/20260923110000_create_lessons_and_permissions.sql`
- `tests/migration-006-static.test.ts`
- `tests/s2c1-integration.sql`
- `tests/S2C1_INTEGRATION_PLAN.md`
- `docs/S2C1_IMPLEMENTATION_RESULTS.md` (file này)

**Sửa (6):**
- `PROJECT_STATUS.md` — header dòng 3 + row S2C1 vòng 1.
- `DECISIONS.md` — Q066 mới.
- `docs/DATABASE.md` — §3.3 spec chính thức, §4 fix `class_members` → `class_memberships`, §5 ghi chú migration 006 chưa apply.
- `docs/SECURITY.md` — §3.1i mới.
- `docs/ARCHITECTURE.md` — §4.5 mới + §9 note Q044 đã chốt.
- `docs/IMPLEMENTATION_PLAN.md` — thay S2C dự kiến bằng S2C1/S2C2/S2C3; sửa `class_members` trong bảng dữ liệu.

## 8. Kết quả test

**Vòng 1: 578/578 test PASS** (35 file test — thêm `migration-006-static.test.ts` với 62 case).
**Vòng 2: 586/586 test PASS** (35 file test — `migration-006-static.test.ts` mở rộng thành 70 case cho semantics R/ARC/TS/helpers/dynamic-SQL/http-safety).
**Vòng 3: 596/596 test PASS** (35 file test — `migration-006-static.test.ts` mở rộng thành 80 case: thêm 1 test helper target profile check + 7 test integration script structure + 1 test H2 fake removal + 1 test teacher_3 fixture).

Test S2C1 mới bao phủ:

- 3 bảng + cột chính đúng.
- CHECK constraints lessons: btrim, độ dài, skill whitelist (không speaking), source_type MVP, HTTPS regex, chặn credential, status lifecycle, is_public_warning DEFAULT TRUE, created_by RESTRICT.
- LCP + LUP: FK RESTRICT, granted_by/revoked_by RESTRICT, lifecycle CHECK 2 chiều.
- Partial unique index active pair (LCP + LUP + lessons slug case-insensitive).
- 4 trigger validate + SECURITY DEFINER + SET search_path + REVOKE PUBLIC + attach đúng bảng.
- Chặn cấp cho lesson archived, class archived, student inactive, admin/teacher target.
- Immutable created_by/granted_by/granted_at + không unset revoked_at + không un-archive.
- 2 helper SECDEF STABLE + REVOKE PUBLIC + GRANT authenticated + auth.uid() check + không dùng `class_members`.
- RLS ENABLE + FORCE cho 3 bảng.
- REVOKE ALL PUBLIC/anon/authenticated + GRANT SELECT only.
- 10 policy SELECT tồn tại + không policy INSERT/UPDATE/DELETE.
- Student policy kiểm lesson active + revoked_at IS NULL.
- Không ALTER/DROP/CREATE OR REPLACE function/bảng cũ; không ALTER DEFAULT PRIVILEGES.
- Header có SHA 001-005 + Codex S2C1 vòng 1.
- Không hard-code `github.io` trong CHECK/POLICY.
- Không hard-code link/email/dữ liệu thật.

Integration test runtime (**ĐÃ CHẠY 2026-09-24 vòng 4**) — **74 case canonical** (1 setup + 8 H1 + 3 H2 + 4 H3 + 4 A + 5 T + 7 S + 3 OV + 18 I + 9 R + 3 ARC + 8 TS; vòng 4 thêm `H1_FUNCTION_COUNT` nâng canonical count từ 73 → 74). Kết quả: **74/74 PASS, 0 FAIL, 0 DEFERRED**; rollback sạch tuyệt đối. Chi tiết `docs/S2C1_INTEGRATION_RESULTS.md`. Cuối script có canonical check: kiểm missing/extra/count mismatch + fail-safe DEFERRED > 0 + PASS ≠ expected → RAISE EXCEPTION nếu lệch.

## 9. Vấn đề còn mở / quyết định để lại

- **Q008 vẫn để mở** cho Phương án 2 (`internal_html` — Supabase Storage) và Phương án 3 (`packaged` — proxy). Migration 006 không giữ chỗ giả — khi cần bổ sung, sẽ có migration mới với Codex duyệt riêng.
- **Allowlist domain**: chưa hard-code `github.io`. Nếu Codex quyết định cần allowlist (chặn URL bên ngoài GH Pages/self-hosted trong tương lai), sẽ bổ sung bằng CHECK constraint mới hoặc RPC S2C2 kiểm domain trước INSERT.
- **`is_public_warning`**: hiện là BOOLEAN cứng. Sau này có thể mở rộng thành enum `{public_warning, private, embed_only}` nếu Phương án 2/3 được chọn.
- **Rate limit lượt xem lesson**: chưa thiết kế ở S2C1 (không thuộc phạm vi schema). S2C2 khi triển khai `record_lesson_view` có thể cần rate limit để chống spam audit — chờ Codex duyệt.

## 10. Xác nhận không làm ngoài phạm vi (vòng 5 — sau apply)

- **Migration 006 đã apply** Supabase dev `uumqymwawytbfmiryqeo` một lần (vòng 4, 2026-09-24). Không apply lại. Không dùng service-role trong source/log.
- **Không tạo tài khoản/dữ liệu thật** — chỉ fixture UUID cố định + `@test.local`, rollback sạch.
- **Không sửa migration 001-005** (5 SHA giữ nguyên).
- **Không sửa migration 006** sau khi apply (SHA `77f1c688…7698d` khớp bản file trong repo).
- **Không tạo RPC** (S2C2).
- **Không tạo UI** (S2C3).
- **Không deploy** Vercel / không cấu hình DNS / domain / hosting.
- **Không chuyển S2C2** — chờ Codex phân công.
