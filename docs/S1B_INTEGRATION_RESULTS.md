# S1B — Kết quả integration test

**Project:** `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`), region `ap-northeast-1`
**Runner:** `SUPABASE_BETA_RUN_SQL_QUERY` (BEGIN/ROLLBACK, service_role context; giả lập role/JWT bằng `SET LOCAL role` + `set_config('request.jwt.claim.sub', ...)`)
**File test:** `tests/s1b-integration.sql`

## Tóm tắt 3 vòng

| Vòng | Ngày | Migration đã apply | Test | Kết quả | Ghi chú |
|---|---|---|---|---|---|
| 1 | 2026-09-19 | 001 | 46 (I1–I46) | 45 PASS / 1 FAIL (I32) | Phát hiện Supabase default grant EXECUTE cho anon/authenticated |
| 2 | 2026-09-19 | 001 + 002 | 48 (I1–I48) | 48 PASS / 0 FAIL | I32 PASS; I47/I48 mới; Codex flag I48 dùng regex + migration 002 nuốt insufficient_privilege |
| 3 | 2026-09-19 | 001 + 002 + 003 | 49 (I1–I49) | **49 PASS / 0 FAIL** | I48 viết lại bằng aclexplode + OID; I49 documentation cho system role |

**Vòng hiện tại (đang chờ Codex nghiệm thu): vòng 3.**

---

## Vòng 3 — 2026-09-19 (mới nhất)

### Migration đã apply

1. `20260918140000_init_accounts.sql` (migration 001) — SHA-256
   `d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4`
2. `20260919090000_lockdown_function_execute.sql` (migration 002) — SHA-256
   `3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b`
3. `20260919120000_verify_app_function_defaults.sql` (migration 003 — MỚI) — SHA-256
   `a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb`

Migration 001 và 002 **KHÔNG bị sửa** (SHA-256 xác nhận nguyên vẹn).

### Migration 003 làm gì

- Xác minh 11 function ứng dụng cùng một owner (Postgres `pg_proc.proowner`, không dùng text).
- Nếu owner = `supabase_admin` → RAISE (role hệ thống nằm ngoài phạm vi migration ứng dụng).
- `ALTER DEFAULT PRIVILEGES FOR ROLE <verified_app_owner> IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated`.
  Nếu runner không có quyền → `insufficient_privilege` bung ra ngoài, transaction rollback (KHÔNG WARNING nuốt lỗi).
- Kiểm hậu kỳ bằng `aclexplode(defaclacl)` + OID của anon/authenticated/PUBLIC (grantee = 0). Nếu còn grant thừa → RAISE.

### Sửa I48 và thêm I49

- **I48 viết lại**: bỏ hoàn toàn `proacl::text` / `defaclacl::text` / regex `\banon=`. Test bây giờ:
  1. Xác minh 11 function ứng dụng cùng owner.
  2. `SET LOCAL role TO <app_owner>` trong transaction rồi `CREATE FUNCTION public._probe_i48`.
  3. `REVOKE ALL ON FUNCTION public._probe_i48() FROM PUBLIC` (mirror convention migration 001).
  4. `aclexplode(COALESCE(proacl, acldefault('f', proowner)))` + `grantee IN (0, anon_oid, auth_oid)` → phải 0 grant EXECUTE.
  5. `aclexplode(defaclacl)` trên `pg_default_acl` của app owner → phải 0 grant EXECUTE cho 3 grantee trên.
  6. Probe biến mất sau `ROLLBACK`.
- **I49 (mới)**: ghi nhận role hệ thống Supabase (như `supabase_admin`) nằm ngoài phạm vi migration ứng dụng. PASS khi không function ứng dụng nào thuộc `supabase_admin` và số default ACL của các role KHÁC app owner được đếm chỉ để tham chiếu, không giả định áp lên function của app owner.

### Xác minh runtime (từ Supabase dev)

Sau khi apply migration 003:

```
Default ACL public / objtype 'f':
  postgres        → 1 dòng, grantees = {postgres (owner), service_role}
  supabase_admin  → 1 dòng, ngoài phạm vi (Q052)
```

Grantee EXECUTE mặc định của postgres KHÔNG còn PUBLIC (0), anon, hay authenticated.

### Bảng kết quả 49 test

| ID | Kết quả | Ghi chú |
|---|---|---|
| I1  | PASS | anon SELECT profiles → permission denied |
| I2  | PASS | anon gọi RPC bị chặn (bắt insufficient_privilege) |
| I3  | PASS | Student SELECT thấy đúng 1 dòng của mình |
| I4  | PASS | Student UPDATE trực tiếp profiles → permission denied |
| I5  | PASS | Student INSERT + DELETE profiles → chặn |
| I6  | PASS | `update_own_profile('Student New')` OK |
| I7  | PASS | full_name rỗng → RAISE 22023 |
| I8  | PASS | full_name 200 ký tự → RAISE 22023 |
| I9  | PASS | Teacher gọi update_own_profile — role vẫn 'teacher' |
| I10 | PASS | Student INSERT trực tiếp consent → chặn |
| I11 | PASS | `record_consent` idempotent (2 lần chỉ 1 dòng) |
| I12 | PASS | consent_type rỗng → RAISE |
| I13 | PASS | UPDATE + DELETE consent → trigger immutable RAISE 42501 |
| I14 | PASS | Student INSERT trực tiếp deletion_request → chặn |
| I15 | PASS | `request_data_deletion` tạo status='received' |
| I16 | PASS | Yêu cầu thứ 2 khi còn 'received' → RAISE 23505 |
| I17 | PASS | Teacher thấy 0 rows deletion (không phải của mình) |
| I18 | PASS | Student gọi `admin_update_profile_sensitive` → `Chỉ admin.` |
| I19 | PASS | Student gọi `admin_handle_deletion_request` → `Chỉ admin.` |
| I20 | PASS | Student `is_current_user_admin()` → FALSE |
| I21 | PASS | Admin gọi admin RPC với UUID không tồn tại → RAISE P0002, audit không tăng |
| I22 | PASS | Admin nâng student→teacher → OK + 1 audit log |
| I23 | PASS | Admin `admin_handle_deletion_request` với UUID không tồn tại → RAISE + audit không tăng |
| I24 | PASS | Admin xử lý request thật → OK, meta audit chỉ chứa `new_status` (không có resolution_note) |
| I25 | PASS | Admin SELECT audit_logs → thấy 2 dòng |
| I26 | PASS | Student SELECT audit_logs → 0 rows |
| I27 | PASS | Authenticated INSERT trực tiếp audit_logs → permission denied |
| I28 | PASS | Trigger new user với metadata `{role:'admin'}` → profile role='student' (bỏ qua metadata độc) |
| I29 | PASS | full_name 500 ký tự trong metadata → profile cắt còn 150 |
| I30 | PASS | `is_current_user_admin()` gọi 3 lần liên tiếp — không recursion |
| I31 | PASS | User không có profile gọi `update_own_profile` → RAISE (P0002 hoặc 42501) |
| I32 | PASS | `authenticated` KHÔNG còn EXECUTE mặc định trên function ứng dụng (sau migration 002) |
| I33 | PASS | Cross-user: user X không thấy consent của user khác |
| I34 | PASS | Timestamp spoofing kiểm bằng INSERT thực tế với `accepted_at` trong tương lai dưới role `authenticated`; PASS chỉ khi nhận `insufficient_privilege` và số bản ghi consent của student KHÔNG tăng (before = after) |
| I35 | PASS | Helper `is_current_user_active/admin` không nhận tham số |
| I36 | PASS | DELETE auth.users → RAISE foreign_key_violation (23503); profile/consent/deletion còn nguyên |
| I37 | PASS | Student bị khoá SELECT profiles → 0 rows (JWT còn hạn không phá được) |
| I38 | PASS | Student bị khoá SELECT consent → 0 rows |
| I39 | PASS | Student bị khoá SELECT deletion → 0 rows |
| I40 | PASS | Student bị khoá `update_own_profile` → RAISE 42501 |
| I41 | PASS | Student bị khoá `record_consent` → RAISE 42501 |
| I42 | PASS | Student bị khoá `request_data_deletion` → RAISE 42501 |
| I43 | PASS | Student bị khoá gọi RPC admin → `Chỉ admin.` |
| I44 | PASS | Admin bị khoá không còn quyền admin (JWT cũ vô hiệu về mặt quyền) |
| I45 | PASS | Service role mở khoá user (`SET LOCAL role service_role; UPDATE ...`) |
| I46 | PASS | Sau mở khoá, `update_own_profile` OK trở lại |
| I47 | PASS | Ma trận `has_function_privilege` 11 function × 3 role khớp allowlist |
| **I48** | **PASS** | app owner=postgres (oid 16388); probe.ACL + default ACL sạch EXECUTE cho PUBLIC/anon/authenticated (aclexplode + OID) |
| **I49** | **PASS** | app-funcs không thuộc `supabase_admin`; 1 default ACL của role khác app owner (ngoài phạm vi) |

### Xác nhận rollback

Transaction bao trọn `BEGIN; … ROLLBACK;` → **không có dữ liệu test nào còn lại trên Supabase dev**. Kiểm chứng sau khi chạy:

```
SELECT count(*) FROM public.profiles;                                         -- 0
SELECT count(*) FROM public.consent_records;                                  -- 0
SELECT count(*) FROM public.data_deletion_requests;                           -- 0
SELECT count(*) FROM public.audit_logs;                                       -- 0
SELECT count(*) FROM auth.users WHERE email LIKE '%@example.local';           -- 0
SELECT count(*) FROM pg_proc WHERE proname = '_probe_i48'
  AND pronamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public'); -- 0 (probe I48 đã ROLLBACK)
```

Cả 6 câu kiểm chứng đều trả 0 — không leak fixture, không leak probe.

---

## Vòng 2 — 2026-09-19 (đã bị vòng 3 thay thế)

- Migration đã apply: 001 + 002.
- 48 test → 48 PASS / 0 FAIL. I32 PASS lần đầu sau migration 002.
- **Vấn đề Codex flag (vòng 2 → vòng 3):**
  1. Migration 002 vòng qua `pg_default_acl` cho **mọi role** và nuốt `insufficient_privilege` bằng `RAISE WARNING` → không phân biệt role ứng dụng vs role hệ thống, có thể silent-fail với `supabase_admin`.
  2. I48 dùng `proacl::text ~ E'\\banon='` và `defaclacl::text` — kiểm string, không dùng cấu trúc ACL (aclexplode + OID).

## Vòng 1 — 2026-09-19 (đã bị vòng 2 thay thế)

- Migration đã apply: 001 (mới).
- 46 test → 45 PASS / 1 FAIL (I32).
- **I32 FAIL** vì Supabase project áp `ALTER DEFAULT PRIVILEGES ... GRANT EXECUTE ... TO anon, authenticated, service_role` cho schema `public`. `REVOKE ALL ON FUNCTION ... FROM PUBLIC` trong migration 001 **KHÔNG** thu hồi default grant riêng của role — cần `REVOKE EXECUTE ... FROM anon, authenticated` explicit (đưa vào migration 002).
- **Hạn chế I34 vòng 1 (đã sửa từ vòng 2):** vòng 1 chỉ ghi I34 "pass by construction" dựa vào I10/I14 chứng minh không có INSERT trực tiếp; đó là **hạn chế của vòng cũ**, không còn áp dụng. Từ vòng 2 trở đi, I34 là runtime test thật: `INSERT INTO consent_records ... VALUES (accepted_at = now() + 30 days)` dưới role `authenticated`, PASS chỉ khi `insufficient_privilege` VÀ số bản ghi consent của student trước/sau bằng nhau.

## Ghi chú

- Số lượng test tăng dần: **46 → 48 → 49**. Không xoá test cũ, chỉ thêm I47 (vòng 2), I48 (rewrite vòng 3), I49 (mới vòng 3).
- Không tạo được JWT thật đã hết hạn qua SQL — test I37–I46 mô phỏng "khoá tài khoản" bằng `is_active=false`; scenario "JWT expired" nằm ngoài phạm vi vòng này.
- Không gọi qua PostgREST HTTP endpoint — RLS + GRANT là nguồn thực thi cuối cùng, đảm bảo đủ cho lớp DB.
