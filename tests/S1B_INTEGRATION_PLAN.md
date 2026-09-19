# Kế hoạch integration test — S1B

**Chưa thực hiện ở S1A.** Codex sẽ duyệt migration + code trước khi bật S1B.

## Mục tiêu

Chạy migration `20260918140000_init_accounts.sql` trên môi trường Supabase tách biệt (dev project `chi-lan-huong-web-dev` hoặc `supabase start` local) và kiểm chứng các bất biến RLS/trigger/RPC bằng test thật.

## Phương án ưu tiên

1. **Supabase Local Dev** (Docker): `supabase init` + `supabase start` + `supabase db reset`. Cho phép reset DB giữa test — an toàn tuyệt đối với project dev/prod thật.
2. **Ephemeral test schema trên dev project**: chạy migration vào một schema `test_s1b`, hủy sau. Tránh đụng `public`.

## Các test bắt buộc thực thi (không static) — cập nhật vòng 3 (49 test — S1B v3 fix I48 + I49)

| # | Test | Kỳ vọng |
|---|---|---|
| I1 | Anon `SELECT * FROM profiles` / mọi bảng | permission denied |
| I2 | Anon gọi mọi RPC | permission denied |
| I3 | Student SELECT profiles → chỉ 1 dòng của mình | ✓ |
| I4 | Student **UPDATE trực tiếp** profiles bất kỳ cột nào | permission denied (không có GRANT UPDATE) |
| I5 | Student INSERT/DELETE profiles | permission denied |
| I6 | Student gọi `update_own_profile('New Name')` | full_name đổi, các cột khác không đổi |
| I7 | Student gọi `update_own_profile('')` hoặc `'   '` | RAISE `full_name không hợp lệ` |
| I8 | Student gọi `update_own_profile(<250 chars>)` | RAISE (>150) |
| I9 | Teacher gọi `update_own_profile` — chỉ full_name đổi, role vẫn 'teacher' | ✓ |
| I10 | Student **INSERT trực tiếp** consent | permission denied |
| I11 | Student gọi `record_consent('nd13_2023', 'v1')` 2 lần | Lần 2 idempotent (ON CONFLICT DO NOTHING); vẫn thấy 1 dòng |
| I12 | Student gọi `record_consent('', 'v1')` | RAISE ngoài phạm vi |
| I13 | Student UPDATE/DELETE consent của mình | trigger RAISE |
| I14 | Student **INSERT trực tiếp** data_deletion_requests | permission denied |
| I15 | Student gọi `request_data_deletion('lý do X')` | ✓ tạo với status='received', requested_at now(), user_id=auth.uid |
| I16 | Student gọi `request_data_deletion` lần 2 (khi request 1 còn 'received') | RAISE `Đã có yêu cầu … đang mở` |
| I17 | Student SELECT data_deletion_requests của user khác | 0 rows |
| I18 | Student gọi `admin_update_profile_sensitive` | RAISE `Chỉ admin.` |
| I19 | Student gọi `admin_handle_deletion_request` | RAISE `Chỉ admin.` |
| I20 | Student gọi `is_current_user_admin()` | FALSE |
| I21 | Admin gọi `admin_update_profile_sensitive(<uuid ma>, 'teacher')` với UUID không tồn tại | RAISE `Không tìm thấy profile` + **không** ghi audit log |
| I22 | Admin gọi `admin_update_profile_sensitive` với target có thật, nâng student→teacher | ✓ UPDATE thành công + audit_logs có 1 bản ghi `admin_update_profile_sensitive`, meta chỉ chứa flags |
| I23 | Admin gọi `admin_handle_deletion_request(<uuid ma>, 'completed')` | RAISE + không audit log |
| I24 | Admin gọi `admin_handle_deletion_request` với request thật | ✓ + audit_logs có bản ghi; meta KHÔNG chứa resolution_note |
| I25 | Admin SELECT audit_logs | ✓ (theo policy) |
| I26 | Student SELECT audit_logs | 0 rows |
| I27 | Bất kỳ role **INSERT trực tiếp** audit_logs qua PostgREST | permission denied |
| I28 | Trigger `on_auth_user_created` khi INSERT vào `auth.users` với metadata `{role:'admin', full_name:'X'}` | profiles tạo với role='student', full_name='X' |
| I29 | Trigger tạo profile với `full_name` 500 ký tự | profile tạo với full_name cắt 150 char |
| I30 | Function `is_current_user_admin()` gọi trong policy nhiều lần liên tiếp | Không recursion, không stack overflow |
| I31 | User đăng nhập nhưng chưa có profile row (trường hợp trigger fail) — gọi `update_own_profile` | RAISE `Không tìm thấy profile` |
| I32 | Student cố gọi `log_audit` trực tiếp | permission denied (không có GRANT EXECUTE) |
| I33 | Cross-user data: student A đọc consent/deletion của student B | 0 rows |
| I34 | Timestamp spoofing runtime: dưới role `authenticated`, INSERT thật vào `consent_records` với `accepted_at = now() + 30 days` | PASS chỉ khi `insufficient_privilege` (SQLSTATE 42501) VÀ số bản ghi consent của student trước/sau INSERT bằng nhau |
| I35 | Role enumeration: student gọi RPC / query cố dò role của UUID khác | không có API — helper không nhận UUID |
| I36 | Xoá `auth.users` khi profile vẫn còn: `DELETE FROM auth.users WHERE id='<uid>'` | RAISE `foreign key violation` (ON DELETE RESTRICT). Sau lỗi: `profiles/consent_records/audit_logs/data_deletion_requests` còn nguyên, không có xoá dở dang. Khoá tài khoản dùng RPC `admin_update_profile_sensitive(is_active=false)`. |

## Kịch bản khoá tài khoản qua `is_active` (Codex vòng 4, I37–I46)

Chuẩn bị: student S đã đăng nhập, có JWT còn hạn. Admin A đặt `is_active=false` cho S qua `admin_update_profile_sensitive`. S **giữ nguyên JWT cũ** và gọi Supabase REST/RPC trực tiếp (không qua Next.js).

| # | Test | Kỳ vọng |
|---|---|---|
| I37 | S SELECT profiles của chính mình bằng JWT cũ | 0 rows (policy `profiles_select_own` kiểm `is_current_user_active()`) |
| I38 | S SELECT consent_records của mình | 0 rows |
| I39 | S SELECT data_deletion_requests của mình | 0 rows |
| I40 | S gọi `update_own_profile('New Name')` | RAISE `Tài khoản đã bị khóa` (ERRCODE 42501) |
| I41 | S gọi `record_consent('nd13', 'v1')` | RAISE `Tài khoản đã bị khóa` |
| I42 | S gọi `request_data_deletion('lý do')` | RAISE `Tài khoản đã bị khóa` |
| I43 | S gọi `admin_update_profile_sensitive` / `admin_handle_deletion_request` | RAISE `Chỉ admin.` (helper `is_current_user_admin()` cũng đã yêu cầu `is_active=TRUE`) |
| I44 | Admin B (còn active) đặt `is_active=false` cho **admin C**; C dùng JWT cũ gọi `admin_update_profile_sensitive` | RAISE `Chỉ admin.` (admin bị khoá không còn quyền admin) |
| I45 | Service role gọi `UPDATE public.profiles SET is_active=true WHERE id='<S>'` để mở khoá | ✓ update thành công (service role là kênh tin cậy, bypass RLS) |
| I46 | Sau khi mở khoá, S dùng JWT cũ gọi `update_own_profile('X')` | ✓ đổi tên thành công; policy own trả 1 row cho profiles/consent/deletion |

## Kịch bản kiểm ma trận quyền function (Codex S1B vòng 2 + vòng 3, I47–I49)

Sau khi apply migrations 001 + 002 + 003:

| # | Test | Kỳ vọng |
|---|---|---|
| I47 | `has_function_privilege` với 11 function của dự án × 3 role (anon/authenticated/service_role) | anon: 0 EXECUTE. authenticated: EXECUTE đúng 7 function allowlist (không `log_audit`, không 3 trigger fn). service_role: EXECUTE tất cả. |
| I48 | (a) Xác minh 11 function ứng dụng cùng owner. (b) `SET LOCAL role TO <app_owner>` rồi tạo probe function trong public, REVOKE ALL FROM PUBLIC. (c) `aclexplode(COALESCE(proacl, acldefault('f', proowner)))` + OID role — probe không có grant EXECUTE cho grantee IN (0, anon, authenticated). (d) `aclexplode(defaclacl)` — default ACL của app owner cũng không cấp EXECUTE cho 3 grantee đó. Probe biến mất sau ROLLBACK. | 4 điều kiện đúng. **Không dùng regex / string matching / text cast** trên ACL. |
| I49 | Không function ứng dụng nào thuộc `supabase_admin`; đếm default ACL của role KHÁC app owner (chỉ tham chiếu). | supabase_admin nằm ngoài phạm vi migration ứng dụng (Codex S1B vòng 3). |

## Kiểm chứng bổ sung

- **Bundle scan**: `pnpm build` + `grep -R "SUPABASE_SERVICE_ROLE_KEY" .next/static` → không match.
- **Bundle client scan**: `grep -R "createServerClient\|admin.ts" .next/static` → không match import server-only.
- **API key check**: log/echo tại runtime KHÔNG in JWT/service-role.

## Không được làm ở S1B

- Không dùng dữ liệu user thật.
- Không dùng project cũ `hnaolugbivsxrbakbdcs`.
- Không lưu API key/service-role vào `.env.local` khi test integration; chỉ ghi trong Supabase Vault / test env tạm.
- Không commit output test có secret.

## Kết thúc S1B

Chỉ đánh dấu S1B hoàn thành khi:
- **Tất cả 49 test I1–I49** pass trên môi trường Supabase thật.
- Log truy vấn / kết quả được lưu (đã redact) trong `docs/` cho Codex kiểm.
- Không phát hiện service-role trong bundle.
- Test xoá user (I36) chứng minh RESTRICT hoạt động.
- Test khoá tài khoản (I37–I46) chứng minh `is_active=false` được enforce ở RLS và RPC — JWT còn hạn cũng không vượt qua được; service role mở khoá được.
