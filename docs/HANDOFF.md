# Hand-off — levienlanhuong.com

Tài liệu bàn giao cho team tiếp nhận project. Đọc **toàn bộ file này** trước khi
chạy bất kỳ lệnh nào. Đi kèm:

- `HANDOFF_CHECKLIST.md` — tick box setup từ zero.
- `HANDOFF_SECRETS_ROTATION.md` — việc owner cũ làm sau khi bàn giao (không
  liên quan team mới, nhưng cần biết để tránh nhầm key).

---

## 1. Project tóm gọn

**Tên**: levienlanhuong.com — Luyện Writing  
**Khách hàng**: Cô Lê Viên Lan Hương (giáo viên chủ lớp VSTEP CK1-51).  
**Mục đích**: Nền tảng luyện writing cho học viên lớp cô Hương — quản lý lớp,
bài giảng, chấm bài. Không public cho người ngoài lớp.

Trạng thái lúc bàn giao:

- UI đã có đủ 3 không gian: **admin · giáo viên · học viên** (skin V3 chốt
  06/12/2026).
- Nghiệp vụ đã có: quản lý lớp/tài khoản/bài giảng, URL import, audit log,
  cài đặt hệ thống.
- **Chưa có**: module Nộp bài & Chấm bài, AI chấm bài (3 trang placeholder
  `/admin/{ai-credits,review-routing,rubrics}`).
- Test suite: 1350+ test pass (Vitest).
- Database: 17 migration SQL, schema đã khớp UI hiện tại.

---

## 2. Tech stack

| Thành phần | Phiên bản | Ghi chú |
|---|---|---|
| Node.js | **24.21.0** (xem `.nvmrc`) | Dùng `nvm use` để chọn đúng |
| pnpm | **12.4.2** (xem `package.json → packageManager`) | Cài qua `corepack enable` |
| Next.js | **16.3.5** (App Router + Turbopack) | Có breaking changes so với 15, đọc `AGENTS.md` |
| React | 19.2 | |
| TypeScript | 5.9 | strict mode |
| Tailwind CSS | 4.3 | |
| Supabase | Postgres 17.6 + Auth + RLS | Cloud hoặc self-host Docker đều được |
| Vitest | 3.2 | Test runner |
| ESLint + Prettier | — | CI check format + lint |

---

## 3. Yêu cầu trước khi chạy

### 3.1. Môi trường máy

```bash
# Node 24.21 qua nvm
nvm install 24.21.0
nvm use

# pnpm 12.4.2 qua corepack (đi kèm Node)
corepack enable
corepack prepare pnpm@12.4.2 --activate
```

### 3.2. Supabase

Hai lựa chọn — chọn **một**:

**(A) Supabase Cloud** (nhanh, miễn phí tier Free 500MB)

1. Tạo account tại `https://supabase.com`.
2. New project → đặt tên (vd `levienlanhuong-prod`), chọn region gần (Singapore / Tokyo).
3. Lưu `Project URL` + 2 key `anon` + `service_role` (Settings → API).

**(B) Self-host Supabase qua Docker** (toàn quyền, tốn setup)

1. Clone `https://github.com/supabase/supabase` → `cd docker` → `cp .env.example .env` → sửa password → `docker compose up -d`.
2. Dashboard tại `http://localhost:8000` (default: `supabase/this_password_is_insecure_and_should_be_updated`).
3. Lấy `URL` + keys từ `.env`.

---

## 4. Setup local (lần đầu)

### 4.1. Clone + cài deps

```bash
git clone <URL repo của team mới>
cd chi-lan-huong-web
nvm use
pnpm install --frozen-lockfile
```

### 4.2. Chạy migration vào DB

Tất cả migration nằm ở `supabase/migrations/*.sql`, đặt tên
`YYYYMMDDHHMMSS_*.sql` — chạy theo đúng thứ tự tên file.

**Cách 1: Dùng Supabase CLI** (khuyên)

```bash
# Cài CLI: https://supabase.com/docs/guides/cli
npm i -g supabase

# Link project
supabase link --project-ref <your-project-ref>

# Push migrations
supabase db push
```

**Cách 2: Dùng psql trực tiếp**

```bash
export PGURL="postgresql://postgres:<db-password>@<host>:5432/postgres"
for f in supabase/migrations/*.sql; do
  echo "Applying $f..."
  psql "$PGURL" -f "$f"
done
```

**Cách 3: Dùng Supabase SQL Editor dashboard** (chậm, chỉ cho test)

Copy từng file paste vào SQL Editor → Run. Theo đúng thứ tự.

### 4.3. Tạo file `.env.local`

Copy `.env.example` → `.env.local` → điền giá trị:

```ini
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJI...<anon key của bạn>
NEXT_PUBLIC_SITE_URL=http://localhost:3000

SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJI...<service_role key của bạn>

# Để trống nếu dev local
STAGING_PROTECTION_ENABLED=false
STAGING_BASIC_AUTH_USER=
STAGING_BASIC_AUTH_PASSWORD=
```

⚠ **KHÔNG** commit file `.env.local` — đã có trong `.gitignore`.

### 4.4. Seed tài khoản demo (optional)

Để test nhanh ở dev, tạo 5 tài khoản mẫu với mật khẩu `Demo-2026`:

```bash
# Script yêu cầu .env.local đã có SUPABASE_SERVICE_ROLE_KEY
node supabase/seed/seed-demo-accounts.mjs
```

Sẽ tạo:

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Quản trị | `admin.demo@levienlanhuong.com` | `Demo-2026` |
| Giáo viên | `teacher-a.demo@levienlanhuong.com` | `Demo-2026` |
| Giáo viên | `teacher-b.demo@levienlanhuong.com` | `Demo-2026` |
| Học viên | `student-a.demo@levienlanhuong.com` | `Demo-2026` |
| Học viên | `student-b.demo@levienlanhuong.com` | `Demo-2026` |

**Chỉ dùng cho dev/staging**, không seed vào production.

### 4.5. Chạy dev server

```bash
pnpm dev
```

Mở `http://localhost:3000/login`. Dùng tài khoản ở bước 4.4 để đăng nhập.

---

## 5. Lệnh chuẩn

| Lệnh | Mục đích |
|---|---|
| `pnpm dev` | Chạy dev Turbopack |
| `pnpm build` | Build production |
| `pnpm start` | Chạy build production đã compile |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript |
| `pnpm test` | Vitest run 1 lần |
| `pnpm test:watch` | Vitest watch mode |
| `pnpm format` | Prettier format toàn repo |
| `pnpm format:check` | Chỉ check format (CI dùng) |

CI GitHub Actions (`.github/workflows/`) chạy: `format:check` + `lint` + `typecheck` + `test` + `build`.

---

## 6. Kiến trúc tóm tắt

Đọc `docs/ARCHITECTURE.md` cho chi tiết đầy đủ. Dưới đây là 5 điểm quan trọng
để tránh phá contract hiện có:

### 6.1. RLS bảo vệ data — mọi query phải tin RLS

- `profiles` RLS: user chỉ thấy row của mình; admin thấy tất cả.
- `lessons` RLS: student thấy bài được cấp quyền; teacher thấy bài do mình tạo;
  admin thấy tất cả. Cột `source_url` / `slug` / `created_by` chỉ grant cho admin.
- `audit_logs` RLS: chỉ admin SELECT. Immutable — không UPDATE/DELETE được.

**KHÔNG** bypass RLS bằng service_role client cho user-facing query. Service
role chỉ dùng cho: `session-context` (phân biệt active/inactive/missing-profile),
Auth Admin API (reset password, tạo user), audit_log INSERT.

### 6.2. Server actions + RPCs — không POST trực tiếp vào bảng

Mọi mutation đi qua:
- **Server actions** (`"use server"`) → gọi RPC SECURITY DEFINER.
- **RPCs** trong `supabase/migrations/*_rpcs.sql` — logic nghiệp vụ + audit log cùng transaction.

**KHÔNG** `INSERT`/`UPDATE` trực tiếp vào `classes`, `lessons`, `profiles`,
`class_memberships`, `lesson_*_permissions` từ code. Luôn qua RPC
(`create_class`, `update_lesson`, `add_student`, `grant_class_permission`, ...).

### 6.3. Audit log immutable

Mọi hành động nhạy cảm của admin/teacher → ghi `audit_logs` cùng transaction
với mutation (qua `log_audit()` trong RPC). Bảng có trigger `tg_forbid_modification`
chặn UPDATE/DELETE. **KHÔNG** sửa / xoá audit log bằng bất cứ cách nào.

### 6.4. Admin preview mode

Admin có thể xem `/student/*` và `/teacher/*` để kiểm tra UI. Cơ chế ở
`lib/auth/require-session.ts`: nếu `role !== allowed && role === "admin"`
→ cho pass với flag `isAdminPreview`. Data vẫn theo RLS (admin thấy tất cả).

### 6.5. Admin shell V2/V3 tách khỏi Library UI

- Student + teacher dùng `components/library/library-shell.tsx` (shared).
- Admin dùng `components/shell/admin-shell-v2.tsx` (riêng, skin V3 — kem/plum/vàng).
- Tokens scope qua `.admin-v2` trong `app/(dashboard)/admin/admin.css`.
- Test `tests/s2c3-library-pages.test.ts` enforce contract này.

---

## 7. Deploy

Repo là Next.js standard — chạy được trên bất kỳ hạ tầng nào. Chọn **một**:

### 7.1. Vercel (dễ nhất)

1. `https://vercel.com/new` → import GitHub repo.
2. Framework: Next.js (auto-detect).
3. Env vars: copy từ `.env.local` qua Settings → Environment Variables.
4. Deploy. Auto-deploy khi push `main`.

### 7.2. Netlify / Cloudflare Pages

Tương tự Vercel. Có adapter cho Next.js App Router (Netlify Edge Functions,
Cloudflare Workers). Kiểm tra `node_modules/next/dist/docs/` cho guide chính thức.

### 7.3. Self-host Docker

```dockerfile
# Dockerfile mẫu
FROM node:24.21-alpine
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile
COPY . .
RUN pnpm build
EXPOSE 3000
CMD ["pnpm", "start"]
```

Chạy sau reverse proxy (nginx/Caddy) + SSL (Let's Encrypt).

### 7.4. Yêu cầu runtime

- Node.js >= 24.x
- Supabase (cloud hoặc self-host) accessible từ server
- 1 CPU / 512MB RAM đủ cho tải cô Hương (~42 học viên)
- HTTPS bắt buộc (Supabase cookie `__Host-` cần Secure)

---

## 8. Việc tiếp theo (roadmap)

Theo mong muốn cô Hương (cập nhật 06/12/2026):

### Ngắn hạn (1-2 tuần)

- [ ] **42 tài khoản học viên lớp CK1-51** — dùng `/admin/classes/<classId>/bulk-provision`
  với roster CSV cô Hương cung cấp.
- [ ] **Import bài giảng thật** — dùng `/admin/lessons/bulk-import` với 42+ URL
  GitHub Pages cô Hương đã có.

### Trung hạn (1-2 tháng)

- [ ] **Module Nộp bài & Chấm bài** — mở 3 trang placeholder
  `/admin/{review-routing,rubrics}` + `/student/assignments/submit` +
  `/teacher/review`. Cần schema: `submissions`, `assignments`, `rubric_versions`,
  `review_assignments`.
- [ ] **Rubric chấm bài** — IELTS Writing Task 1/2 + VSTEP có rubric chuẩn.
  Trọng số cần duyệt bởi cô Hương (không hard-code 25% mỗi tiêu chí).

### Dài hạn (3+ tháng)

- [ ] **AI chấm bài** — mở `/admin/ai-credits`. Tích hợp Anthropic/OpenAI/Gemini.
  2 loại: bài typed (text) vs bài viết tay (OCR → text → chấm).
- [ ] **Public hoá** — bỏ Vercel Protection / `STAGING_PROTECTION_ENABLED`, bật
  index Google, thêm landing page marketing.

---

## 9. Liên hệ

- **Chủ sản phẩm**: Cô Lê Viên Lan Hương (liên hệ qua Zalo của anh Khánh).
- **Dev bàn giao**: Anh Khánh (`admin@drhoangtuan.vn`) — hỗ trợ onboarding 1-2 tuần đầu.
- **Vercel demo** (sẽ tắt sau khi team mới up): `https://chi-lan-huong-web.vercel.app`
  (có HTTP Basic Auth, hỏi anh Khánh).

---

## 10. Tham khảo sâu

| File | Nội dung |
|---|---|
| `docs/ARCHITECTURE.md` | Kiến trúc tổng thể (layer, data flow, RLS strategy) |
| `docs/DATABASE.md` | Schema + relationships + constraints |
| `docs/REQUIREMENTS.md` | Requirements gốc từ cô Hương |
| `docs/IMPLEMENTATION_PLAN.md` | Lộ trình 4 sprint (S0 → S3) |
| `docs/RUNBOOK_ADMIN_BOOTSTRAP.md` | Hướng dẫn tạo admin đầu tiên trên môi trường mới |
| `docs/S2C*_IMPLEMENTATION_RESULTS.md` | Ghi chú thực hiện từng sprint |
| `AGENTS.md` | Lưu ý Next.js 16 breaking changes |
| `CLAUDE.md` | Reference → AGENTS.md (dùng khi onboard AI dev) |
