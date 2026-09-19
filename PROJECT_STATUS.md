# PROJECT_STATUS — levienlanhuong.com

**Cập nhật lần cuối:** 2026-09-19 (S1B vòng 3 — migration 003 + I48 rewrite + I49)
**Người cập nhật:** Kỹ sư triển khai chính (Claude)
**Vai trò giám sát:** Codex
**Chủ dự án:** Chị Lê Viên Lan Hương

## Trạng thái tổng thể

| Giai đoạn | Trạng thái | Mốc thời gian |
|---|---|---|
| Bước 1 — Khảo sát | Hoàn tất | 2026-09-17 |
| Nghiên cứu website tham chiếu (ieltsscience.fun) | Hoàn tất | 2026-09-17 |
| Bước 2 — Lập tài liệu & kế hoạch (vòng 1) | Hoàn tất | 2026-09-17 |
| Bước 2 — Sửa theo phản hồi Codex (vòng 2) | Hoàn tất | 2026-09-17 |
| Đóng gói ZIP để Codex kiểm tra (vòng 2) | Hoàn tất | 2026-09-17 |
| Bước 2 — Sửa 14 mục theo Codex vòng 3 (A1-A14) + Phần B (Q037-Q047) | Hoàn tất | 2026-09-18 |
| Bước 3 — S0 khởi tạo repo local | Hoàn tất | 2026-09-18 |
| S0.5 — Push GitHub + CI xanh + pin SHA + TruffleHog | Hoàn tất | 2026-09-18 |
| S0.6 — Tạo Supabase dev project `chi-lan-huong-web-dev` | Hoàn tất (ref `uumqymwawytbfmiryqeo`) | 2026-09-18 |
| S1A vòng 3 — FK RESTRICT + không hard-delete + fix I36 | Hoàn tất | 2026-09-18 |
| S1A vòng 4 — `is_active` enforce ở RLS + RPC | Hoàn tất, Codex duyệt | 2026-09-18 |
| S1A commit + push CI xanh | Hoàn tất — commit 5174387, CI run 35412970951 success | 2026-09-19 |
| S1B — Apply migration 001 + 46 integration test | Vòng 1: 45/46 (I32 FAIL); vòng 2: 48/48 sau migration 002 (Q051) | 2026-09-19 |
| S1B vòng 2 — Migration 002 khoá EXECUTE function | Hoàn tất — Q051; 48/48 integration test PASS; rollback sạch | 2026-09-19 |
| **S1B vòng 3 — Migration 003 verify app owner + I48 rewrite + I49** | **Đang chờ Codex nghiệm thu** — Q052; 49/49 integration test PASS; 102/102 static test PASS; probe rollback sạch; docs cập nhật 3 vòng không mâu thuẫn | 2026-09-19 |

## Kho lưu trữ

- **Vị trí local:** `/Users/macbook/Documents/AI/chi-lan-huong-web`
- **Git repo:** **Đã `git init` local** (branch `main`) — 2026-09-18 sau khi Codex duyệt S0. **Chưa commit, chưa remote, chưa push** (Codex Q021/Q022).
- **Remote GitHub:** chưa tạo — chờ Q3/Q039 (tài khoản riêng cho dự án).
- **Tên miền:** `levienlanhuong.com` — chưa xác nhận trạng thái sở hữu/DNS (câu hỏi Q1).

## Tài liệu đã tạo trong Bước 2

- `PROJECT_STATUS.md` (file này)
- `DECISIONS.md` — nhật ký quyết định
- `docs/REQUIREMENTS.md` — yêu cầu nghiệp vụ
- `docs/ARCHITECTURE.md` — kiến trúc + hợp đồng dữ liệu JSON
- `docs/DATABASE.md` — lược đồ CSDL
- `docs/SECURITY.md` — an toàn & tuân thủ NĐ 13/2023
- `docs/IMPLEMENTATION_PLAN.md` — kế hoạch triển khai chia đợt
- `docs/REFERENCE_COMPARISON.md` — đối chiếu với ieltsscience.fun

## Việc cần duyệt trước khi vào Bước 3

**Codex vòng 5 làm rõ (2026-09-18):** hoàn tất S0 **không** đòi hỏi trả lời toàn bộ câu hỏi nghiệp vụ. Chỉ các quyết định trực tiếp ảnh hưởng sprint tương ứng mới là blocker cho sprint đó (S1 cần Q3/Q5, S3-S4 cần Q6-Q9, v.v.).

**Blocker trước S1:** tài khoản GitHub/Vercel/Supabase riêng cho dự án (Q3/Q039). Còn lại — S0 đã đóng lại ở tầng khởi tạo dự án.

## S0 — Kết quả thực tế (2026-09-18)

- **Runtime cài qua nvm v0.40.7** (`~/.nvm`, user-space): Node.js **v24.21.0** (LTS Krypton), npm 11.19.0, pnpm **12.4.2** (Corepack).
- **Shell profile sửa:** chỉ append `~/.zshrc` (4 dòng load nvm). Không đụng các profile khác. Không dùng sudo/brew.
- **Next.js scaffold:** `create-next-app 16.3.5` với TypeScript strict + App Router + Tailwind. Không cài shadcn/ui component hàng loạt.
- **Test tool:** Vitest v3.2.7 + Prettier v3.9.7 + eslint-config-prettier.
- **File tạo:** `.nvmrc` (24.21.0), `.editorconfig`, `.env.example` (chỉ Supabase vars), `.prettierrc.json`, `.prettierignore`, `README.md`, `vitest.config.ts`, `tests/smoke.test.ts` (5 test), `.github/workflows/ci.yml` (lint + typecheck + test + build + gitleaks-action), `app/layout.tsx` + `app/page.tsx` viết lại tiếng Việt.
- **Cấu trúc thư mục:** `app/`, `components/`, `lib/`, `supabase/migrations/`, `scripts/`, `tests/`, `docs/`, `.github/workflows/`.
- **Kết quả kiểm thử (exit code):**
  - `node --version` → v24.21.0 (0)
  - `pnpm --version` → 12.4.2 (0)
  - `pnpm install` → OK (0)
  - `pnpm format:check` → OK (0)
  - `pnpm lint` → OK (0)
  - `pnpm typecheck` → OK (0)
  - `pnpm test` → 5/5 pass (0)
  - `pnpm build` → OK, 2 route static (0)
- **Secret scan thủ công:** không phát hiện API key / password / cert trong source.
- **Git:** `git init` local, branch `main`. **Chưa commit** (Codex mục 7). 25 file untracked.
- **8 tài liệu Bước 2** vẫn nguyên vẹn sau khởi tạo.

## Rủi ro mở đang theo dõi

| Mã | Rủi ro | Trạng thái |
|---|---|---|
| R1 | GitHub Pages bài giảng công khai | Chờ Q11 (chấp nhận Giai đoạn 1?) |
| R2 | Gói PA Việt Nam Enterprise 1 chưa xác nhận tính năng | Chờ Q2 (link/screenshot gói) — PA VN đã được chốt **không tham gia luồng chính** (Q013), nhưng vẫn cần biết gói có gì để quyết định vai trò phụ (email, backup, trang tạm) |
| R3 | Chi phí AI vọt nếu spam nộp bài | Kiểm soát bằng quota + trần chi phí (thiết kế trong `docs/ARCHITECTURE.md`) |
| R4 | NĐ 13/2023 về dữ liệu cá nhân | Đã đặc tả consent + audit trong `docs/SECURITY.md`, chờ Q10 |
| R5 | AI chấm sai ±0.5 band | Đã đặc tả cơ chế lưu phiên bản + giáo viên duyệt; không tuyên bố đạt mục tiêu cho đến khi có dữ liệu |
| R6 | Tiêu chí VSTEP chưa được chuyên gia xác nhận | **Chờ Chị Hương xác nhận chuyên môn trước khi khoá rubric** — cho tới lúc đó, prompt VSTEP ở trạng thái `draft` và không chấm bài thật. Xem Q009 + Q041. |
| R7 | Bảo vệ bài giảng — 3 phương án chưa chốt | Chờ dữ liệu bài giảng mẫu thực tế |

## Ghi chú vận hành (2026-09-18, sau S0)

- **Package cài xong:** Next.js 16.3.5, React 19.2.8, TypeScript 5.9.3, Tailwind 4.3.3, Vitest 3.2.7, Prettier 3.9.7, ESLint 9.39.5, eslint-config-next 16.3.5, eslint-config-prettier 10.1.8 (+ transitive dep). Lockfile `pnpm-lock.yaml` đã có 486 entries sau khi gỡ `@vitest/coverage-v8`.
- **Chưa** đăng ký dịch vụ (Vercel/Supabase/Cloudflare/AI provider).
- **Chưa** đụng DNS.
- **Chưa** dùng dữ liệu học viên thật.
- **Không** có secret trong repo. `.env.example` (whitelist qua `!.env.example`) chỉ chứa tên biến; `.env.local` bị `.gitignore` **và không tồn tại**.
- **Remote GitHub** vẫn đang chờ quyết định (Q3/Q039); chưa push, chưa tạo repo online.
