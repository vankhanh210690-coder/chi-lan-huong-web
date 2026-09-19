# RUNBOOK — Bootstrap admin lần đầu

**Trạng thái:** Chờ Codex duyệt trước khi thực thi.
**Áp dụng cho:** project Supabase `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`).
**Nguyên tắc:** không hardcode email/UUID/mật khẩu admin trong migration hay repo (Codex S1A #7).

## 1. Trước khi bắt đầu

Điều kiện tiên quyết:

- Migration `20260918140000_init_accounts.sql` đã được Codex duyệt và chạy thành công lên project dev (S1B).
- 4 bảng `profiles / consent_records / data_deletion_requests / audit_logs` đã có, RLS bật.
- Người thực hiện có quyền vào Supabase Dashboard của project `chi-lan-huong-web-dev`.
- Password DB đã lưu trong macOS Keychain (`service: supabase-chi-lan-huong-web-dev-db`, `account: vankhanh210690-coder`).
- **KHÔNG** đưa email/mật khẩu admin thật vào chat, tài liệu, repo, `.env` hay shell history.

## 2. Bước 1 — Tạo user admin

Dùng **Supabase Dashboard**:

1. Đăng nhập `https://supabase.com/dashboard` (tài khoản `vankhanh210690@gmail.com`).
2. Chọn project `chi-lan-huong-web-dev`.
3. Vào **Authentication → Users → Add user → Create new user**.
4. Nhập email quản trị dùng cho dự án (email nội bộ, không phải cá nhân nếu có thể).
5. Đặt mật khẩu tạm mạnh (≥16 ký tự, mix 4 loại). **KHÔNG** ghi mật khẩu vào bất kỳ đâu; user sẽ đổi ngay ở bước MFA.
6. Bấm **Create user**.

Hoặc dùng **Supabase Admin API** (từ máy có `SUPABASE_SERVICE_ROLE_KEY` server-only). Xem script mẫu ở `scripts/` khi được viết ở đợt sau — S1A không tạo.

Trigger `on_auth_user_created` sẽ tự tạo bản ghi `profiles` với `role = 'student'` (mặc định).

## 3. Bước 2 — Nâng role thành `admin`

Vẫn ở **Supabase Dashboard**:

1. Vào **SQL Editor**.
2. **Bootstrap lần đầu** — chưa có admin nào, RPC `admin_update_profile_sensitive` sẽ RAISE `Chỉ admin.` Dùng SQL Editor Dashboard (chạy dưới `postgres` owner — bypass RLS/GRANT). Thay `<UUID>` bằng ID user vừa tạo:

   ```sql
   UPDATE public.profiles
      SET role = 'admin', is_active = true, updated_at = now()
    WHERE id = '<UUID>'::uuid;
   ```

3. Ghi audit thủ công (chưa có admin nên `log_audit` không được gọi tự động):

   ```sql
   INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, meta)
   VALUES (
     '<UUID>'::uuid,
     'bootstrap_admin',
     'profile',
     '<UUID>'::uuid,
     jsonb_build_object('note', 'first admin bootstrap via SQL Editor')
   );
   ```

4. **Từ lần cấp admin thứ 2 trở đi:** admin hiện có gọi RPC `admin_update_profile_sensitive(p_target_id := '<UUID>', p_new_role := 'admin', p_new_active := true)` — RPC tự kiểm `is_current_user_admin()`, tự kiểm ROW_COUNT, tự ghi audit.

## 4. Bước 3 — Bật MFA (TOTP)

1. User admin đăng nhập app `chi-lan-huong-web-dev` (khi UI đăng nhập có ở S1B/S1C).
2. Đi tới trang cài đặt tài khoản → **Bật MFA** → quét QR bằng authenticator app (Google Authenticator / 1Password / Authy).
3. Nhập mã 6 chữ số để verify factor (`supabase.auth.mfa.verify`).
4. **CHỈ SAU KHI verify MFA thành công**, đánh dấu `mfa_enrolled=true`. Từ lần thứ 2 gọi RPC bởi admin khác; lần đầu (chỉ admin đầu tiên) dùng SQL Editor Dashboard:

   ```sql
   -- Lần đầu (SQL Editor, không có admin nào khác):
   UPDATE public.profiles SET mfa_enrolled = true, updated_at = now()
    WHERE id = '<UUID>'::uuid;

   -- Từ lần thứ 2 (bởi admin khác):
   SELECT public.admin_update_profile_sensitive(
     p_target_id := '<UUID>'::uuid,
     p_new_mfa   := true
   );
   ```

   **KHÔNG** đánh dấu `mfa_enrolled = true` khi MFA chưa được verify thật — cột này chỉ phản ánh trạng thái thực tế, không phải cờ UI.

## 5. Bước 4 — Xác nhận + audit trail

Xác minh trên Dashboard **Authentication → Users**:

- User admin có `Factors` liệt kê ít nhất 1 TOTP `verified`.
- Bảng `profiles`: `role='admin'`, `is_active=true`, `mfa_enrolled=true`.
- Bảng `audit_logs`: có ít nhất 1 dòng `action='bootstrap_admin'` cho UUID admin.

## 6. Việc KHÔNG được làm

- **KHÔNG** hardcode email/UUID admin trong migration, source code, tài liệu, `.env`, shell history.
- **KHÔNG** commit password admin, TOTP secret, backup codes.
- **KHÔNG** cấp admin cho user chưa verify MFA.
- **KHÔNG** bypass guard trigger ngoài SQL Editor Dashboard (chỉ dùng cho bootstrap lần đầu).
- **KHÔNG** dùng RPC bootstrap trong production runtime code — chỉ SOP thủ công.
- **KHÔNG** dùng project cũ `hnaolugbivsxrbakbdcs`.

## 7. Rollback / thu hồi admin (KHÔNG hard-delete)

Do S1A giữ khoá ngoại `ON DELETE RESTRICT` (Q049) và chưa có SOP pháp lý cho xoá/ẩn danh, **KHÔNG** hard-delete tài khoản admin ngay cả khi thu hồi quyền.

Cần hạ quyền / khoá admin (do rời dự án, nghi ngờ compromise):

```sql
-- Bởi admin khác (không tự hạ chính mình để tránh mất tất cả admin).
SELECT public.admin_update_profile_sensitive(
  p_target_id  := '<UUID>'::uuid,
  p_new_role   := 'teacher',   -- hoặc 'student'
  p_new_active := false        -- khoá tài khoản nếu cần
);
```

Cân nhắc revoke session Supabase Auth thủ công qua Dashboard nếu tình huống nghiêm trọng.

## 8. Ghi chép

Sau mỗi lần bootstrap/thu hồi:

- Ghi ngày, người thực hiện, lý do vào `DECISIONS.md` với mã quyết định mới (Q0xx).
- Không ghi UUID/email admin thật vào tài liệu công khai. Có thể tham chiếu bằng "admin_1", "admin_2" nếu cần đề cập nhiều lần.
