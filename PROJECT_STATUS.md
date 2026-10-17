# PROJECT_STATUS — levienlanhuong.com

**Cập nhật lần cuối:** 2026-10-03 (S2C3.6 Private Staging Guard — worktree mới `chi-lan-huong-web-staging` detached từ `origin/main` tại `6b892bf`. Branch `chore/private-staging-guard`. Implement app-level HTTP Basic Authentication cho Vercel staging preview: `lib/security/staging-guard.ts` pure logic (timing-safe compare XOR byte-by-byte, không short-circuit, không log credential) + `proxy.ts` wire TRƯỚC `updateSession` Supabase. 3 server-only env vars `STAGING_PROTECTION_ENABLED` (chỉ `"true"` literal mới bật), `STAGING_BASIC_AUTH_USER`, `STAGING_BASIC_AUTH_PASSWORD`. Fail-closed khi bật mà thiếu config → 401. Response 401 có `WWW-Authenticate: Basic realm="Staging"`, `X-Robots-Tag: noindex, nofollow, noarchive`, `Cache-Control: no-store`. Cho qua → thêm `X-Robots-Tag`. 36 regression test PASS (toàn repo tăng từ 1026 lên 1062). Production KHÔNG set biến → không ảnh hưởng. Quyết định hạ tầng Q077: Vercel Hobby + Supabase dev cho staging; Pro cho production chỉ nâng cấp sau nghiệm thu + có dự toán + phê duyệt chủ dự án; KHÔNG dùng tên miền chính; KHÔNG tự mua gói; giá dịch vụ KHÔNG ghi cứng vào source. Migration 001-008 không đổi.)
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
| S1B vòng 3 — Migration 003 verify app owner + I48 rewrite + I49 | Hoàn tất, Codex nghiệm thu — Q052; 49/49 integration test PASS; commit `21cf3d2` push CI xanh | 2026-09-19 |
| S1C vòng 1 — Auth UI, role routing, dashboard shell | Codex chưa duyệt — flagged 8 nhóm cần sửa (inactive detection, cross-role redirect, UI login, site-origin, reset flow, dedup homeForRole, sign-out error, 30 phút) | 2026-09-20 |
| S1C vòng 2 — Sửa 8 nhóm theo nghiệm thu Codex | Codex chưa duyệt — flagged 4 nhóm cuối (traversal, dedup ROLE_HOME, buildSiteUrl origin, sign-out message) | 2026-09-20 |
| S1C vòng 3 — Sửa traversal + siết buildSiteUrl + dedup + copy | Codex duyệt (kèm fix cuối canAccessRoute vòng 4); 294/294 static test PASS | 2026-09-21 |
| S1C vòng 4 — Commit + push S1C | Hoàn tất, CI success — commit `8d769d3`, run 35555705558 | 2026-09-21 |
| S2A vòng 1 — Migration 004 classes + class_memberships | Codex chưa duyệt — flagged 4 nhóm cần sửa: chuẩn hoá code/name, lifecycle, admin creator, docs audit | 2026-09-21 |
| S2A vòng 2 — Chuẩn hoá + lifecycle + admin creator + docs audit | Codex duyệt file — cho phép apply | 2026-09-21 |
| S2A vòng 3 — Apply migration 004 + integration test | Codex chưa duyệt — flagged 3 điểm: harness không fail-closed, C16 lưu PASS, mô tả C1/C40 quá mức | 2026-09-21 |
| S2A vòng 4 — Fail-closed harness + đính chính mô tả C1/C40 | Hoàn tất, Codex nghiệm thu — commit `d2c7d25` push CI xanh | 2026-09-21 |
| S2B1 vòng 1 — 6 RPC admin quản lý lớp + audit | Codex chưa duyệt — flagged 5 nhóm: REVOKE tường minh, H3 fault injection, I3 phụ thuộc H3, docs test, sanity cú pháp | 2026-09-22 |
| S2B1 vòng 2 — REVOKE tường minh + H3 fault injection + I3 siết | Codex chưa duyệt runtime — flagged 4 nhóm test PASS giả (H3 mọi exception, H2 không bắt NULL, H1/H2 quét audit cũ, thiếu kiểm trigger catalog) | 2026-09-22 |
| S2B1 vòng 3 — H3 marker + H1/H2 giới hạn epoch + IS DISTINCT FROM | Codex duyệt file test — cho phép apply sau khi sửa mốc `transaction_timestamp()` | 2026-09-22 |
| S2B1 vòng 4 — Sửa `transaction_timestamp()` + apply migration 005 + integration | Hoàn tất, Codex nghiệm thu — Q063; migration 005 SHA `7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817` giữ nguyên và đã apply lên Supabase dev; **55/55 integration PASS** (H1/H2/H3 + I1/I2/I3); rollback sạch tuyệt đối; C16(S2A) chuyển sang PASS | 2026-09-22 |
| S2B1 vòng 5 — Đồng bộ tài liệu + commit/push | Hoàn tất — commit `850a0c8`, GitHub Actions CI run 35705970183 xanh; remote HEAD khớp local | 2026-09-22 |
| S2B2 vòng 1 — UI quản lý lớp (4 route + 6 RPC binding + 8 test file) | Codex nghiệm thu ở mức cấu trúc — flagged 4 nhóm hành vi cần sửa vòng 2; 482/482 test PASS | 2026-09-23 |
| S2B2 vòng 2 — Sửa 4 nhóm Codex flag: exclude-before-limit, .or() escape, router.refresh() + try/catch, semantic token | Codex nghiệm thu — ZIP v2 SHA `6d0efe81…9023bd`; 516/516 test PASS; migration 001-005 SHA không đổi; cho phép commit/push | 2026-09-23 |
| S2B2 vòng 3 — Commit + push S2B2 | Hoàn tất — commit `2a75833`, GitHub Actions CI run `35837321767` xanh; remote HEAD khớp local | 2026-09-23 |
| S2B2.5 vòng 1 — Runtime UI smoke test | DEFERRED — Codex chốt hoãn (không tạo tài khoản dev). Commit `998c328` ghi nhận trạng thái, CI xanh. Việc hoãn không đồng nghĩa UI đã PASS thực tế | 2026-09-23 |
| S2C1 vòng 1 — Migration 006: lessons + phân quyền (LCP + LUP) | Codex nghiệm thu ZIP v1 — flagged 4 nhóm hành vi: fixture archived, revoke immutable, server-set archived_at, teacher LUP scope | 2026-09-23 |
| S2C1 vòng 2 — Sửa 4 nhóm Codex flag | Codex nghiệm thu ZIP v2 — flagged tiếp 4 nhóm: TS3 PASS giả, helper target profile check, H1 sweep 3 helpers, canonical case count | 2026-09-23 |
| S2C1 vòng 3 — Sửa 4 nhóm Codex flag từ ZIP v2 | Codex nghiệm thu ZIP v3 — duyệt apply migration + integration runtime | 2026-09-23 |
| S2C1 vòng 4 — Apply migration 006 + integration runtime PASS | Hoàn tất — commit `f40b726` push CI xanh, migration 006 apply dev, 74/74 integration PASS | 2026-09-24 |
| S2C2 vòng 1 — Migration 007: 4 helper + 8 RPC bài giảng + audit + anti-spam view | Codex nghiệm thu ZIP v1 (SHA `20afde9e…7b59d08`) — flagged 3 mục sửa: (2) revoke class rule đối xứng student, (3) source_url validation qua helper dùng chung, (4) advisory lock chống race view | 2026-09-24 |
| S2C2 vòng 2 — Sửa 3 mục Codex flag (revoke class OR-rule + `_validate_lesson_source_url` + `pg_advisory_xact_lock`) | Codex nghiệm thu ZIP v2 — flagged 3 mục vòng 3: (2) 3 test FAIL glob API cần điều tra, (3) H5 chuyển SECURITY INVOKER, (4) siết validation URL (backslash + authority rỗng) | 2026-09-22 |
| S2C2 vòng 3 — Sửa 3 mục Codex flag (Node 24 pin/H5 INVOKER/siết URL) | Codex nghiệm thu ZIP v3 — duyệt apply migration + integration runtime | 2026-09-25 |
| S2C2 vòng 4 — Apply migration 007 + integration runtime 57/57 PASS | Hoàn tất — Codex nghiệm thu vòng 4; commit `e01800a` push `main`, CI run `36377015115` xanh (Secret/Format/Lint/Typecheck/Test/Build) | 2026-09-28 |
| S2C3 platform vòng 1 — Data-access layer `lib/lessons/**` + docs contract | Codex flag 5 nhóm: (I) RLS gap source_url, (II) regex global lastIndex, (III) test phân quyền, (IV) LessonQueryError không có kind, (V) Boolean parse | 2026-09-28 |
| S2C3 platform vòng 2 — Sửa 5 nhóm Codex flag | Codex nghiệm thu, commit `6b2d7fc` merge main qua `8edbf37` | 2026-09-29 |
| S2C3 UI vòng 1 → vòng 2 | Lesson UI code + a11y gia cố (uncommitted, UI worktree riêng). PR #2 ĐÃ merge brand identity + a11y token (không gồm Lesson UI code) qua `78748d4` | 2026-09-30 |
| S2C3.5 Picker Platform vòng 1 → vòng 2 — Migration 008 + candidate wrappers (NUL fix + strict parser + .or() escape) | Codex nghiệm thu ZIP v2 (SHA `ff216811…898d`) — PASS static/code review. | 2026-10-01 |
| S2C3.5 Picker Platform vòng 3 — Apply migration 008 + runtime integration | Codex PASS migration/code/catalog, flag harness hardening | 2026-10-01 |
| **S2C3.5 Picker Platform vòng 4 — Harness hardening** | **Hoàn tất** — A5 strict (count=1 + cardinality=0 cả 2 array); X6 tách X6a+X6b; A1 marker-based (count=9 exact); L1-L3 fixture 55 orphan → EXACT 50/1/20; fail-closed INSERT-only + extra detection; rerun 24/24 PASS; rollback 0 delta 8 bảng; function + ledger preserved. **CHƯA commit/push/UI integration**. | 2026-10-01 |
| S2C3.10 Library Catalog vòng 1-5 — Shared Library UI + Catalog migration + harness | Hoàn tất qua candidates v2-v5 (QA PASS v5 SHA `1c38ddd1…`): UI 3 role (admin/teacher/student) đọc `lessons` qua `getLibraryViewForCurrentUser`; migration 009 `learning_resources_catalog` (3 ENUM + 2 bảng + 4 policy RLS fail-closed cho student); harness 33 case + ACL check; discriminated union category filter + URL token spec (`__null__` / `p:<value>`); dev-only preview route. | 2026-10-15 |
| S2C3.10 vòng 5 — DB integration v5 (apply mig 009) | Partial — mig 009 applied Supabase dev nhưng harness U3 FAIL do bug `'uDup'` vi phạm CHECK charset; Medium finding: mig 009 thiếu `REVOKE ALL FROM authenticated` → authenticated giữ INSERT/UPDATE/DELETE grants (RLS vẫn block vì không có DML policy). Cleanup PASS (fixture S2C3.9 bảo toàn). | 2026-10-16 |
| S2C3.10 vòng 6/6.1 — Harness U3 fix + migration 010 grants hardening | Candidate v6 (`f394ecc9…`) sửa U3 `'uDup'→'udup'` + migration 010 `catalog_grants_hardening` (REVOKE ALL FROM authenticated + GRANT SELECT). Codex phát hiện 4 lỗi trong ACL check v6 (dùng `information_schema.column_privileges=0` quá yếu); vòng 6.1 (`cc8f66ef…`) sửa dùng `pg_attribute.attacl` + `pg_class.relacl` + has_table_privilege matrix 8 priv × 2 bảng × 2 role = 35 assertion; CLI plan dùng Supabase CLI `migration repair` thay API. **QA PASS 2 session (SHA `cc8f66ef…`)**. | 2026-10-17 |
| **S2C3.10 vòng 6.1 — DB Integration PASS** | **Hoàn tất**: Ledger repair (`20261015065446→reverted`, `20261013120000→applied`); migration 010 (SHA `9aa744ec…`) applied via `supabase db push`; ACL 35/35 PASS (direct verify: `authenticated SELECT=TRUE`, 7 priv khác FALSE; anon=FALSE; column grants=0; PUBLIC relacl=0); harness 33/33 PASS (no exception → fail-closed assertion satisfied); cleanup qua new connection 100% (fixture S2C3.9 preserved: auth=5/profiles=5/classes=2/memberships=4/lessons=2/LCP=1/LUP=1/audit=11/consent=0/deletion=0); schema 009+010 persist (ledger 10 rows, 2 tables, 4 policies, 3 enums, 8 indexes). **Scope CHƯA PASS trong vòng này:** UI/E2E runtime với session thật; student catalog flow (fail-closed theo contract 009); admin catalog mutation RPC (chưa có); nghiệm thu thiết kế UI. | 2026-10-17 |

## Kho lưu trữ

- **Vị trí local:** `/Users/macbook/Documents/AI/chi-lan-huong-web`
- **Git repo:** branch `main`, HEAD `d2c7d25e9ae5a8bdee1cde6df7358978c50c0c02` (S2A commit); S2B1 vòng 4 sẽ commit tiếp theo sau khi Codex nghiệm thu.
- **Remote GitHub:** `git@github.com:vankhanh210690-coder/chi-lan-huong-web.git` (deploy key).
- **Tên miền:** `levienlanhuong.com` — chưa xác nhận trạng thái sở hữu/DNS (câu hỏi Q1).

## S1C — Route map (2026-09-20)

**Public / auth (`app/(auth)` group):**

| Route | Vai trò | Mục đích |
|---|---|---|
| `/` | Public | Landing → link `/login`. Nếu đã login → redirect dashboard đúng vai trò. |
| `/login` | Public | Đăng nhập email/mật khẩu. |
| `/forgot-password` | Public | Gửi email đặt lại mật khẩu (không lộ tài khoản có tồn tại hay không). |
| `/reset-password` | Recovery session | Cập nhật mật khẩu sau khi mở email hợp lệ. |
| `/auth/callback` | System | Handler cho code exchange Supabase (magic/recovery). |
| `/api/auth/sign-out` | Any | POST đăng xuất. |

**Học viên (`app/(dashboard)/student/*`, layout guard role='student'):**

| Route | Mục đích |
|---|---|
| `/student` | Trang chủ — placeholder "Bài cần làm" + "Kết quả mới". |
| `/student/assignments` | Danh sách bài. |
| `/student/lessons` | Thư viện bài giảng. |
| `/student/progress` | Tiến bộ. |
| `/student/account` | Thông tin cá nhân + Đăng xuất. |

**Giáo viên (`app/(dashboard)/teacher/*`, layout guard role='teacher'):**

| Route | Mục đích |
|---|---|
| `/teacher` | Tổng quan. |
| `/teacher/classes` | Quản lý lớp. |
| `/teacher/assignments` | Giao bài. |
| `/teacher/review` | Hàng chờ duyệt. |
| `/teacher/question-bank` | Thư viện đề. |
| `/teacher/lessons` | Quản lý bài giảng lớp. |
| `/teacher/reports` | Báo cáo. |

**Quản trị (`app/(dashboard)/admin/*`, layout guard role='admin'):**

| Route | Mục đích |
|---|---|
| `/admin` | Tổng quan hệ thống. |
| `/admin/accounts` | CRUD tài khoản. |
| `/admin/classes` | Toàn bộ lớp. |
| `/admin/ai-credits` | Quản lý lượt AI. |
| `/admin/review-routing` | Điều phối duyệt. |
| `/admin/rubrics` | Phiên bản rubric. |
| `/admin/reports` | Báo cáo vận hành. |
| `/admin/audit-logs` | Nhật ký. |
| `/admin/settings` | Cài đặt hệ thống. |

**Trạng thái (`app/(status)/*`, public):**

| Route | Khi nào redirect vào |
|---|---|
| `/unauthorized` | Role không nằm trong allowlist của layout. |
| `/account-inactive` | `is_active = false`. |
| `/missing-profile` | User đã login nhưng thiếu profile row. |
| `/invalid-role` | Cột `role` không thuộc enum `student/teacher/admin`. |
| `/not-found` (`app/not-found.tsx`) | 404 mặc định Next. |

## S1C — Authorization matrix

| Trạng thái session | `/login` | `/student/*` | `/teacher/*` | `/admin/*` |
|---|---|---|---|---|
| Chưa đăng nhập | Hiện trang | Redirect `/login?next=<path>` | Redirect `/login?next=<path>` | Redirect `/login?next=<path>` |
| Login OK role=student | Redirect `/student` (giữ `next` nếu hợp lệ) | Cho vào | Redirect `/unauthorized` | Redirect `/unauthorized` |
| Login OK role=teacher | Redirect `/teacher` | Redirect `/unauthorized` | Cho vào | Redirect `/unauthorized` |
| Login OK role=admin | Redirect `/admin` | Redirect `/unauthorized` | Redirect `/unauthorized` | Cho vào |
| Login OK nhưng `is_active=false` | Redirect dashboard → guard bắn `/account-inactive` | Redirect `/account-inactive` | Redirect `/account-inactive` | Redirect `/account-inactive` |
| Login OK nhưng thiếu profile | Redirect `/` → guard bắn `/missing-profile` | `/missing-profile` | `/missing-profile` | `/missing-profile` |
| Login OK nhưng role không hợp lệ | Redirect `/invalid-role` | `/invalid-role` | `/invalid-role` | `/invalid-role` |

**Ghi chú:** Middleware/proxy chỉ refresh session cookie (Supabase SSR). Quyết định role và điều hướng do server component layout thực hiện qua helper `requireRole()` trong `lib/auth/require-session.ts` — đọc profile mỗi request, không tin JWT claim.

**Nguồn đọc profile (S1C vòng 2):** `getSessionContext()` verify user bằng `supabase.auth.getUser()` rồi dùng `createSupabaseAdminClient()` (service role, server-only) để `SELECT id, role, is_active, full_name FROM profiles WHERE id = <verified user id>` — bypass RLS. Đây là cách duy nhất phân biệt được `inactive` khỏi `missing-profile`, vì policy RLS bảng `profiles` yêu cầu `is_current_user_active()` = TRUE. UUID lấy đúng từ Auth server, KHÔNG nhận từ URL/form/cookie/tham số client. Lỗi DB → throw `SessionContextError` → error boundary xử lý; KHÔNG rơi vào `missing-profile`.

**Redirect an toàn (S1C vòng 2):** Toàn bộ redirect sau login/callback dùng `safeRedirectForRole(next, role, home)`:
- Chấp nhận `next` chỉ nếu bằng `<home>` hoặc bắt đầu bằng `<home>/`.
- **Chặn prefix bug**: `/student-evil` KHÔNG được nhận cho role `student`.
- **Chặn cross-role**: học viên với `?next=/admin` bị fallback về `/student` **trước khi** trang admin từ chối.
- Chặn tuyệt đối scheme, protocol-relative, backslash, control char, độ dài > 512.

**Origin cho callback + recovery email (S1C vòng 2):** Không tin origin từ `request.url`. Dùng `getSiteOrigin()`/`buildSiteUrl()` (`lib/auth/site-origin.ts`) đọc `NEXT_PUBLIC_SITE_URL` — chỉ chấp nhận `http:`/`https:`. Production: thiếu biến → throw `SiteOriginConfigError` (fail-closed). Development/test: fallback `http://localhost:3000`.

## S1C — Auth flow (vòng 2)

**UI login (vòng 2):** trường là **Email** (không phải "Email hoặc tên đăng nhập"). Server action validate định dạng email cơ bản (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`) trước khi gọi Supabase.

**Reset-password flow (vòng 2):** trang `/reset-password` mô tả đúng là "đặt / đổi mật khẩu cho phiên đã xác thực" — không tuyên bố phân biệt "recovery-only" server-side. Callback route chỉ chuyển sang `/reset-password` khi `exchangeCodeForSession(code)` thành công (có code hợp lệ). `flow=recovery` **không** kèm code hợp lệ → `/login?error=callback`.

**Sign-out (vòng 2):** POST `/api/auth/sign-out` trả `502 { ok: false }` khi Supabase báo lỗi hoặc exception. Client chỉ `router.replace("/login")` khi nhận `200 { ok: true }`; nếu lỗi hiển thị thông báo trong `role="alert" aria-live="polite"` (screen reader đọc được) — không lộ chi tiết kỹ thuật.

**Copy thời hạn (vòng 2):** không ghi cứng "30 phút". Copy trung tính: "chỉ có hiệu lực trong một khoảng thời gian nhất định".

1. User mở `/login`, nhập email + mật khẩu → server action `signInAction`:
   - `supabase.auth.signInWithPassword`.
   - Fetch role qua `getSessionContext`.
   - Redirect: `safeRedirect(next, homeForRole(role))`.
2. `/forgot-password` → `resetPasswordForEmail(email, redirectTo=SITE_URL/auth/callback?flow=recovery)`. UI luôn hiện thông báo "Nếu email hợp lệ, đã gửi liên kết" — không phân biệt tài khoản có tồn tại hay không.
3. Người dùng nhận email, mở link → `/auth/callback?code=…&flow=recovery` → `exchangeCodeForSession` → redirect `/reset-password`.
4. `/reset-password` → server action `updatePassword` → nếu OK, redirect dashboard đúng vai trò.
5. Đăng xuất → POST `/api/auth/sign-out` → `supabase.auth.signOut()` → client `router.replace("/login")`.

**Reset-password redirect URL cần cấu hình:**
- Supabase Dashboard → Auth → URL Configuration → Site URL và Additional Redirect URLs: cần add `<SITE_URL>/auth/callback`.
- **S1C chỉ triển khai code + docs.** Không tự sửa Dashboard theo Codex chỉ đạo.

## S2B1 — Migration 005: 6 RPC admin quản lý lớp + audit (2026-09-22)

Migration 005 (`supabase/migrations/20260922080000_admin_class_rpcs.sql`, SHA `7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817`) tạo 6 RPC admin cho quản lý lớp/membership + 1 helper `_require_admin`. **Đã apply lên Supabase dev `uumqymwawytbfmiryqeo` — 2026-09-22 vòng 4** sau khi Codex duyệt file. Integration test `tests/s2b1-integration.sql`: **55/55 PASS, 0 FAIL, 0 DEFERRED** (chi tiết `docs/S2B1_INTEGRATION_RESULTS.md`); rollback sạch tuyệt đối; nhờ I1/I2/H3 PASS, C16 (audit trong RPC admin) của S2A được chuyển **DEFERRED → PASS** (lịch sử tại `docs/S2A_INTEGRATION_RESULTS.md` giữ nguyên).

### Danh sách RPC (chữ ký)

| Function | Signature | Return |
|---|---|---|
| `create_class` | `(code TEXT, name TEXT, description TEXT=NULL, start_date DATE=NULL, end_date DATE=NULL)` | UUID |
| `update_class` | `(class_id UUID, patch JSONB)` | void |
| `archive_class` | `(class_id UUID)` | void |
| `assign_teacher` | `(class_id UUID, teacher_id UUID)` | UUID |
| `add_student` | `(class_id UUID, student_id UUID)` | UUID |
| `end_membership` | `(membership_id UUID)` | UUID |

Tất cả `SECURITY DEFINER + SET search_path = public, pg_catalog`. `_require_admin()` kiểm caller qua `auth.uid()` + `is_current_user_admin()`. REVOKE ALL FROM PUBLIC; GRANT EXECUTE authenticated đúng 6 chữ ký; helper `_require_admin` không grant. `log_audit` không grant authenticated (giữ nguyên S1).

### Quyết định idempotency (Codex mục IV)

- **`archive_class`**: IDEMPOTENT. Nếu lớp đã `archived` → no-op, không audit thêm. Không tự kết thúc membership.
- **`end_membership`**: IDEMPOTENT. Nếu membership đã `inactive` → no-op, không audit thêm. `ended_at = now()`.

### Hợp đồng update_class (Codex mục IV.2 — JSONB patch)

Tránh COALESCE để phân biệt "không truyền key" vs "clear thành NULL":
- Whitelist keys: `name`, `description`, `start_date`, `end_date`.
- Key có trong patch → ghi đè (kể cả `null` cho description/start_date/end_date).
- Key không có → giữ nguyên.
- `name = null` → RAISE `check_violation`.
- Key ngoài whitelist (`id`, `code`, `created_by`, `status`, `created_at`, `updated_at`) → RAISE.
- Patch rỗng `{}` → no-op, không audit.

### Audit meta tối thiểu

- `class.create`: `{code, name}` — không description/dates.
- `class.update`: `{keys_updated: [...]}` — chỉ tên trường, không giá trị.
- `class.archive`: `{}`.
- `membership.assign_teacher`, `membership.add_student`, `membership.end`: `{class_id, user_id, membership_role}` — không email/full_name/mfa/token.

### Ngoài phạm vi S2B1 (vẫn chưa làm — chuyển sang sprint sau)

- **UI quản lý lớp (S2B2)** — form CRUD lớp + gán teacher/student. Đây là mục tiêu tiếp theo, chờ Codex phân công.
- Không tạo tài khoản Auth thật ngoài fixture trong transaction test.
- Không dùng service_role write làm đường ghi thường xuyên của giao diện — server sẽ gọi 6 RPC admin trong session của admin (đường ghi chính thức).
- S2C (bài giảng + phân quyền lesson) chưa bắt đầu.

## S2A — Migration 004 nền tảng dữ liệu lớp học (2026-09-21)

Migration 004 (`supabase/migrations/20260921090000_create_classes_and_memberships.sql`) tạo 2 bảng và bộ helper/policy để phục vụ quản lý lớp. **Đã apply lên Supabase dev `uumqymwawytbfmiryqeo` — 2026-09-21 vòng 3** sau khi Codex duyệt. Kết quả gốc S2A vòng 4: **48/49 integration PASS, 1 DEFERRED (C16 audit qua RPC admin — chờ S2B1)**. **Cập nhật sau S2B1 vòng 4 (2026-09-22):** C16 được chuyển sang **PASS** dựa trên I1/I2/H3 của `tests/s2b1-integration.sql` (chi tiết bổ sung ở cuối `docs/S2A_INTEGRATION_RESULTS.md`, phần lịch sử vẫn giữ nguyên).

### Cấu trúc

- **`public.classes`**: `id` UUID PK, `code` (unique case-insensitive qua `LOWER(code)`, **buộc `code = btrim(code)` — vòng 2**), `name` (**buộc `name = btrim(name)` — vòng 2**), `description`, `status` ∈ `{active, archived}`, `start_date`, `end_date` (CHECK `end_date >= start_date`), `created_by` FK profiles RESTRICT, `created_at`, `updated_at`.
- **`public.class_memberships`**: `id` UUID PK, `class_id` FK classes RESTRICT, `user_id` FK profiles RESTRICT, `membership_role` ∈ `{teacher, student}`, `status` ∈ `{active, inactive}`, `joined_at`, `ended_at`, `created_by`, timestamps. Partial unique index `(class_id, user_id) WHERE status='active'` — mỗi người 1 membership active/lớp. **CHECK constraint lifecycle 2 chiều — vòng 2:** `status='active' ⇒ ended_at IS NULL`; `status='inactive' ⇒ ended_at IS NOT NULL`. Kèm `ended_at >= joined_at`.

### Function/trigger mới

- **`tg_class_memberships_validate()`** — trigger BEFORE INSERT OR UPDATE: kiểm cross-table `profile.role` khớp `membership_role`; chặn membership active với profile bị khoá. SECURITY DEFINER + `SET search_path = public, pg_catalog`. REVOKE PUBLIC. Vòng 2: **bỏ** phần kiểm lifecycle (đã được CHECK constraint bao phủ).
- **`tg_validate_admin_creator()` (vòng 2)** — trigger BEFORE INSERT OR UPDATE, dùng chung `classes` + `class_memberships`. INSERT: `created_by` phải là admin đang active. UPDATE: `created_by` là immutable (không cho thay đổi). SECURITY DEFINER + SET search_path + REVOKE PUBLIC. Không grant anon/authenticated.
- `is_class_teacher(uuid)`, `is_class_student(uuid)`, `is_class_member(uuid)` — SECURITY DEFINER, STABLE, `SET search_path`, trả BOOLEAN. Bypass RLS trên `class_memberships` để tránh vòng đệ quy khi policy classes gọi. REVOKE PUBLIC; GRANT authenticated (không anon).
- Không tạo RPC ghi trong S2A — dành cho S2B.

### RLS

- `ENABLE + FORCE RLS` cả 2 bảng.
- `REVOKE ALL FROM PUBLIC, anon, authenticated` trên 2 bảng, sau đó `GRANT SELECT TO authenticated`. Không policy `INSERT/UPDATE/DELETE` cho authenticated.
- Policy SELECT:
  - `classes_select_admin`: `is_current_user_admin()`.
  - `classes_select_teacher`: `is_current_user_active() AND is_class_teacher(id)`.
  - `classes_select_student`: `is_current_user_active() AND is_class_student(id)`.
  - `memberships_select_admin`, `memberships_select_own` (user_id = auth.uid()), `memberships_select_teacher_of_class`.

### Đường ghi nghiệp vụ (vòng 2 — mục 4)

**Đường ghi chính thức = RPC admin (S2B)** — không dùng service_role write trực tiếp làm đường ghi thường xuyên của giao diện. Server gọi RPC trong session admin để `auth.uid()` trong audit phản ánh đúng người thực hiện. Service role chỉ cho tác vụ hệ thống có kiểm soát (migration, backfill).

### Audit

S2A tái sử dụng `log_audit()` của migration 001; 6 RPC admin của S2B1 gọi trong cùng transaction sau khi ghi thành công, meta tối thiểu (`action`, `target_type='class'|'membership'`, `target_id`, trường nghiệp vụ cần — không token/password/service key/toàn bộ profile). Test C16 (audit) từng deferred ở S2A vòng 4 vì chưa có RPC ghi; **đã PASS ở S2B1 vòng 4 (2026-09-22)** thông qua I1/I2/H3 — điều kiện bắt buộc cho UI quản lý lớp đã đạt.

### Phạm vi S2B — trạng thái sau S2B1 vòng 4

- **S2B1 (đã xong 2026-09-22):** 6 RPC admin `create_class`, `update_class`, `archive_class`, `assign_teacher`, `add_student`, `end_membership` (migration 005 SHA `7647f33c…6817`) — apply dev + 55/55 integration PASS + C16 PASS.
- **S2B2 (chưa bắt đầu):** UI danh sách lớp + form quản lý (`/admin/classes`, `/teacher/classes`) — server gọi 6 RPC S2B1 trong session admin.

## Đang chờ Chị Hương xác nhận (từ đặc tả 2026-09-20)

- Màu thương hiệu cá nhân (tạm dùng navy `#234E70` + teal `#2A7F7F`).
- Ảnh chân dung dùng ở `/login` + trang giới thiệu (S1C chưa nhét).
- Logo và tên hiển thị (S1C dùng tạm `Lê Viên Lan Hương` dạng chữ).
- Xưng hô `Cô – Em` (S1C áp dụng cho học viên).
- Thời hạn cảnh báo bài chờ duyệt (S1C chưa cần).
- Mẫu báo cáo PDF (nằm ngoài S1C).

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
