# Hand-off Checklist — team mới

Tick từng ô. Nếu kẹt, đọc `HANDOFF.md` phần tương ứng.

## 1. Chuẩn bị môi trường

- [ ] Có Node.js 24.21.0 (`nvm use` trong repo → đúng version từ `.nvmrc`).
- [ ] Có pnpm 12.4.2 (`corepack enable`).
- [ ] Clone repo về máy local (`git clone <url>`).
- [ ] `pnpm install --frozen-lockfile` chạy xong không lỗi.

## 2. Supabase (DB + Auth)

- [ ] Đã quyết định: **cloud** (`supabase.com`) **hoặc** **self-host Docker**.
- [ ] Tạo project mới / dựng container xong.
- [ ] Lưu lại 3 giá trị:
  - `Project URL`
  - `anon key` (public)
  - `service_role key` (SECRET — không commit, không share)

## 3. Chạy migrations

- [ ] Đã cài Supabase CLI (`npm i -g supabase`) **hoặc** `psql`.
- [ ] Chạy 17 file migration theo đúng thứ tự tên file:
  - `supabase link --project-ref <ref>` + `supabase db push`, **hoặc**
  - `for f in supabase/migrations/*.sql; do psql "$PGURL" -f "$f"; done`
- [ ] Verify: không có error, bảng `profiles`, `classes`, `lessons`, `audit_logs`,
  `system_settings`, `class_memberships`, `lesson_class_permissions`,
  `lesson_user_permissions`, `consent_records`, `data_deletion_requests`
  đều tồn tại.

## 4. Env + dev server

- [ ] `cp .env.example .env.local` + điền:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
  - `STAGING_PROTECTION_ENABLED=false` (hoặc `true` + user/password nếu muốn gate trước khi public)
- [ ] `pnpm dev` chạy → mở `http://localhost:3000` → thấy trang landing.

## 5. Tạo admin đầu tiên

- [ ] Vào Supabase dashboard → Authentication → Users → **Add user** →
  email + password tuỳ chọn → OK.
- [ ] Supabase tự tạo profile role=`student`. Vào SQL Editor → chạy:
  ```sql
  UPDATE public.profiles SET role = 'admin' WHERE id = '<user-uuid>';
  ```
- [ ] Đăng nhập local (`/login`) → chuyển sang `/admin` thành công.

## 6. (optional) Seed 5 tài khoản demo

Chỉ chạy ở dev/staging, KHÔNG ở production:

- [ ] `node supabase/seed/seed-demo-accounts.mjs`
- [ ] Verify login được 5 tài khoản (admin + 2 teacher + 2 student) với mật
  khẩu `Demo-2026`.

## 7. CI + chất lượng

- [ ] `pnpm lint` pass.
- [ ] `pnpm typecheck` pass.
- [ ] `pnpm test` pass (1350+ test).
- [ ] `pnpm format:check` pass.
- [ ] `pnpm build` pass (output `.next/` thành công).

## 8. Deploy production

Chọn **một** hạ tầng (xem `HANDOFF.md` §7 cho chi tiết):

### 8.1. Vercel
- [ ] Import repo trên `https://vercel.com/new`.
- [ ] Copy env vars vào Vercel Settings → Environment Variables.
- [ ] Build thành công, URL deployment hoạt động.

### 8.2. Netlify / Cloudflare Pages
- [ ] Setup build command `pnpm build`, publish dir `.next/`.
- [ ] Copy env vars vào Settings.
- [ ] Verify preview deploy.

### 8.3. Self-host Docker
- [ ] Build image từ Dockerfile mẫu trong `HANDOFF.md` §7.3.
- [ ] Reverse proxy (nginx/Caddy) + HTTPS (Let's Encrypt).
- [ ] Container healthy, log không lỗi.

## 9. Smoke test sau deploy

- [ ] Mở URL production → thấy `/login`.
- [ ] Đăng nhập admin → `/admin` → thấy sidebar V3 + 10 mục menu.
- [ ] Mỗi mục menu mở được, không 500.
- [ ] Mobile responsive (< 390px): sidebar collapse thành top bar + drawer.
- [ ] Logo JH hiển thị rõ nét, không bị cắt / răng cưa.
- [ ] Font Noto Serif cho heading (tiếng Việt có dấu đầy đủ).

## 10. Chuyển giao owner-cũ

Khi team mới đã confirm 9 bước trên xong, báo anh Khánh để:

- [ ] Rotate `SUPABASE_SERVICE_ROLE_KEY` của Supabase project cũ
  (`uumqymwawytbfmiryqeo`).
- [ ] Tắt Vercel project cũ (`chi-lan-huong-web`).
- [ ] Đổi mật khẩu 5 tài khoản staging cũ (`*.staging@levienlanhuong.com`) về random chuỗi.
- [ ] Transfer repo sang GitHub org của team mới.

Chi tiết xem `HANDOFF_SECRETS_ROTATION.md`.
