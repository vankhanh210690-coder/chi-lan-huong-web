# S2C1 — Kết quả integration test runtime

**Ngày apply/chạy:** 2026-09-24.
**Supabase dev project ref:** `uumqymwawytbfmiryqeo` (`chi-lan-huong-web-dev`).
**Migration 006 SHA (khớp file trong repo):** `77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d`.
**Trạng thái:** ✅ **PASS toàn bộ 74/74 canonical case** trong 1 transaction `BEGIN … ROLLBACK`. Rollback sạch tuyệt đối. Migration 006 objects production vẫn tồn tại nguyên vẹn.

## 1. Preflight (before apply)

Query đọc read-only qua Composio `SUPABASE_RUN_READ_ONLY_QUERY` (2026-09-24 sáng):

| Kiểm tra | Kỳ vọng | Thực tế |
|---|---|---|
| Project healthy (`SELECT version()`) | Postgres 17.x | ✅ PostgreSQL 17.6 |
| S2A/S2B/S2B1 objects (`profiles`, `classes`, `class_memberships`, `audit_logs`) | 4 | ✅ 4 |
| S2B1 RPCs (sample: `create_class`, `assign_teacher`, `log_audit`) | 3 | ✅ 3 |
| S2C1 tables đã tồn tại chưa | 0 | ✅ 0 (chưa apply) |

## 2. Apply migration 006

**Cách apply:** gửi nguyên file `supabase/migrations/20260923110000_create_lessons_and_permissions.sql` (SHA `77f1c688…7698d`) qua `SUPABASE_BETA_RUN_SQL_QUERY` với `ref='uumqymwawytbfmiryqeo'`. Payload SQL 37,286 byte.

**Kết quả apply:** `successful: true`. Không dùng service-role key trong source. Không chạy SQL ngoài file migration 006.

**Verify catalog (post-apply, read-only):**

| Đối tượng | Kỳ vọng | Thực tế |
|---|---|---|
| Bảng `lessons`, `lesson_class_permissions`, `lesson_user_permissions` | 3 | ✅ 3 |
| Helpers `is_lesson_creator`, `can_current_user_view_lesson`, `is_teacher_of_student` | 3 | ✅ 3 |
| Trigger functions `tg_validate_lesson_creator`, `tg_validate_lcp`, `tg_validate_lup`, `tg_lessons_touch_updated_at` | 4 | ✅ 4 |
| RLS policies trên 3 bảng | 11 | ✅ 11 |
| RLS ENABLE + FORCE trên 3 bảng | 3 | ✅ 3 |
| Grants `authenticated`: chỉ SELECT trên 3 bảng | 3 rows SELECT | ✅ 3 (không INSERT/UPDATE/DELETE) |
| Grants PUBLIC/anon | 0 | ✅ 0 |

Migration history: một lần apply (không lặp). Không sửa migration 001-005 (SHA giữ nguyên).

## 3. Integration runtime

**Cách chạy:** gửi `tests/s2c1-integration.sql` qua `SUPABASE_BETA_RUN_SQL_QUERY`. Kết thúc bằng `ROLLBACK`. Fixture tạo dưới quyền owner rồi test SELECT dưới `SET LOCAL role anon/authenticated` để mô phỏng RLS client.

**Sửa nhỏ so với ZIP v3 (harness runtime, KHÔNG đụng migration 006 SHA):**

1. **Fixture `classes`**: bản gốc INSERT trực tiếp `status='archived', archived_at=now()` — nhưng bảng `classes` (migration 004 S2A) chỉ có cột `status`, không có `archived_at`. Sửa: INSERT active rồi UPDATE archived. Áp dụng cho fixture setup + TS6.
2. **Kiểu biến pg_proc.oid**: bản gốc dùng `v_temp_id UUID` cho vòng `FOR ... IN SELECT p.oid FROM pg_proc` — sai kiểu. Thêm `v_fn_oid OID` chuyên dụng cho H1 loops.
3. **pg_temp permissions**: bản gốc `pg_temp.rec/pass/fail/defer` LANGUAGE sql (owner-only). Khi test chuyển sang `SET LOCAL role anon/authenticated` và gọi `pg_temp.pass(...)` → RAISE `permission denied for table _test_results`. Sửa: `LANGUAGE plpgsql SECURITY DEFINER` + cấp USAGE pg_temp schema + EXECUTE cho anon/authenticated (transaction-scoped, rollback drops mọi thứ).
4. **Bổ sung `H1_FUNCTION_COUNT`** (Codex vòng 4 mục 2.1): case riêng đếm chính xác 3 helper + 4 trigger = 7 function. Trước đây `FOR ... LOOP` sweep chỉ duyệt function tồn tại — nếu thiếu, không FAIL. Case mới dùng `COUNT(*)` cứng.
5. **Fail-safe DEFERRED + PASS mismatch** (Codex vòng 4 mục 2.2): TỔNG KẾT bổ sung `IF v_defer > 0 THEN RAISE …` và `IF v_pass <> v_expected_count THEN RAISE …`. Chuyển S2C2 yêu cầu tất cả PASS, không DEFERRED.

**Kết quả runtime (đọc bằng SELECT summary trước ROLLBACK):**

| Metric | Kỳ vọng | Thực tế |
|---|---|---|
| `TOTAL` | 74 | ✅ **74** |
| `PASS` | 74 | ✅ **74** |
| `FAIL` | 0 | ✅ **0** |
| `DEFERRED` | 0 | ✅ **0** |
| Canonical missing IDs | 0 | ✅ 0 |
| Canonical extra IDs | 0 | ✅ 0 |

**Tổng: 74/74 PASS, không FAIL, không DEFERRED, canonical count khớp expected.**

## 4. Post-rollback verify

Sau khi transaction rollback, truy vấn read-only trên Supabase dev:

| Bảng / kiểm tra | Kỳ vọng | Thực tế |
|---|---|---|
| `public.lessons` count | 0 | ✅ 0 |
| `public.lesson_class_permissions` count | 0 | ✅ 0 |
| `public.lesson_user_permissions` count | 0 | ✅ 0 |
| `public.classes` với code `S2C1-%` | 0 | ✅ 0 |
| `public.class_memberships` count | 0 | ✅ 0 |
| `auth.users` với email `%@test.local` | 0 | ✅ 0 |
| `public.profiles` count | 0 | ✅ 0 |
| `public.audit_logs` count | 0 | ✅ 0 |

**Rollback sạch tuyệt đối — không có fixture nào leak ra ngoài transaction.** Không xóa thủ công.

## 5. Production objects verify (post-rollback)

Migration 006 objects vẫn tồn tại nguyên vẹn (rollback chỉ ảnh hưởng fixture INSERT trong transaction test, không ảnh hưởng DDL đã apply trước đó):

| Đối tượng | Sau rollback |
|---|---|
| 3 bảng | ✅ 3 |
| 3 helper | ✅ 3 |
| 4 trigger function | ✅ 4 |
| 11 policy | ✅ 11 |

## 6. Không có dữ liệu thật

- Fixture UUID cố định (`11111111-…1`, `22222222-…2`, ..., `77777777-…7`).
- Email `@test.local` — domain reserved cho test.
- Không dùng email/tên/URL của Chị Hương hay học viên thật.
- Không tạo ngoài phạm vi transaction.

## 7. Kết luận

**S2C1 runtime hoàn tất** — migration 006 apply thành công lên Supabase dev, 74/74 integration case PASS, rollback sạch. Không có case DEFERRED. Đủ điều kiện chuyển sang S2C2 (RPC admin/teacher) khi Codex phân công.

**Chưa commit/push. Chưa deploy. Chưa bắt đầu S2C2.**
