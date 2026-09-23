# S2B2 — Runtime UI smoke test (DEFERRED)

**Ngày kiểm thử:** 2026-09-23 (S2B2.5 — smoke test lần đầu).
**Commit được kiểm thử:** `2a7583383b8f91a8aae6ccea59b86977e9b5255e`
(subject `feat(classes): add admin class management UI`).
**Supabase dev target:** `chi-lan-huong-web-dev` — ref `uumqymwawytbfmiryqeo`.
**Trạng thái tổng thể:** **DEFERRED — Codex chốt không tạo tài khoản dev và không chạy tiếp smoke test ở thời điểm này.** S2B2 đã hoàn thành ở lớp code/build/test tự động (516/516 test PASS, CI xanh); runtime UI verification sẽ thực hiện trước bản demo/pilot khi có đủ môi trường + tài khoản. Toàn bộ ma trận A-H **KHÔNG được thực hiện**; không tuyên bố PASS cho case chưa chạy; không có mutation nào chạy trên Supabase dev; không có tài khoản hay dữ liệu nào được tạo.

## Tóm tắt trạng thái đóng S2B2 (2026-09-23)

- **S2B2 code/UI:** ✅ đóng — commit `2a7583383b8f91a8aae6ccea59b86977e9b5255e` push `main`, CI run `35837321767` `completed / success`, 516/516 test PASS ở CI.
- **S2B2.5 runtime UI verification:** ⏸ **DEFERRED** — Codex chốt hoãn để tránh tạo tài khoản dev không cần thiết. Không đồng nghĩa UI đã PASS thực tế.
- **Kế hoạch tiếp theo:** khi cần chạy runtime test (trước bản demo/pilot), sử dụng lại checklist A-H ở §5 với môi trường + tài khoản dev fixture đã được duyệt.

## 1. Preflight

| Mục | Kỳ vọng | Thực tế |
|---|---|---|
| Repo | `/Users/macbook/Documents/AI/chi-lan-huong-web` | ✅ |
| Branch | `main` | ✅ |
| Local HEAD | `2a7583383b8f91a8aae6ccea59b86977e9b5255e` | ✅ |
| Remote HEAD | Khớp local | ✅ (`git ls-remote origin main` khớp) |
| Working tree | Sạch | ✅ (`git status --short` không có gì) |
| Node | v24.21.0 | ✅ |
| pnpm | 12.4.2 | ✅ |
| CI cho HEAD | `completed / success` | ✅ (run `35837321767`) |
| Migration 001-005 SHA | Khớp bản đã nghiệm thu | ✅ (5 SHA khớp — xem §7) |

Preflight PASS. Không có gì cần dừng ở lớp git/migration.

## 2. Blocker chi tiết

### 2.1 Blocker B1 — Thiếu `.env.local`

- `.env.local` **không tồn tại** trong repo (kiểm bằng `ls -la .env*`; `.gitignore` đúng chặn `.env*`).
- **Biến cần cho luồng runtime thông thường** (trình duyệt + Server Component đọc profile qua `getSessionContext`):

| Biến | Bắt buộc? | Scope | Nguồn |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ Bắt buộc | Public (client + server) | Supabase Dashboard → Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ Bắt buộc | Public (client + server) | Supabase Dashboard → Settings → API → anon public |
| `SUPABASE_SERVICE_ROLE_KEY` | ❌ Không bắt buộc cho runtime UI thông thường | **Server-only** (cấm client bundle) | Supabase Dashboard → Settings → API → service_role secret |

- Ứng dụng runtime bình thường (login, đọc list lớp, gọi 6 RPC S2B1) **chỉ cần** 2 biến `NEXT_PUBLIC_*`. Session cookie + `auth.uid()` + RLS admin là đủ.
- **`SUPABASE_SERVICE_ROLE_KEY` chỉ dùng server-side** cho các tác vụ quản trị/bootstrap được phê duyệt riêng (ví dụ: `getSessionContext` hiện đang dùng admin client để bypass RLS đọc `profiles` — theo Codex S1C, có thể xem xét chuyển sang RPC đọc chuyên dụng khi thấy cần). **Không được** đưa service-role vào client bundle. `.env.local` sẽ chỉ có service-role khi tính năng server đòi hỏi và được Codex duyệt.
- Kiểm tra credential đã lưu: `~/.config/` không chứa `supabase-chi-lan-huong-web-dev*.env` (chỉ có config của project khác — `mkt-tt`). Keychain: không có entry `supabase-chi-lan-huong-web-dev-anon-key` (không lộ giá trị nếu có).
- **Không đoán khóa.** **Không hỏi người dùng dán secret vào cuộc trò chuyện.**

Cần khi runtime verification được reopen (trước demo/pilot): người có quyền vào Supabase Dashboard (`vankhanh210690@gmail.com`, dự án `chi-lan-huong-web-dev`) tự tạo `.env.local` ở đường dẫn `/Users/macbook/Documents/AI/chi-lan-huong-web/.env.local` với **2 biến bắt buộc** (`NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`); chỉ thêm `SUPABASE_SERVICE_ROLE_KEY` nếu tính năng server-side có yêu cầu cụ thể. File này đã ở trong `.gitignore` — không bao giờ bị commit.

### 2.2 Blocker B2 — Không có tài khoản fixture

Query đọc read-only trên Supabase dev (`uumqymwawytbfmiryqeo`) qua Composio (`SUPABASE_RUN_READ_ONLY_QUERY`) — 2026-09-23:

```
SELECT (SELECT COUNT(*) FROM auth.users)             AS auth_users,
       (SELECT COUNT(*) FROM public.profiles)         AS profiles,
       (SELECT COUNT(*) FROM public.classes)          AS classes,
       (SELECT COUNT(*) FROM public.class_memberships) AS memberships,
       (SELECT COUNT(*) FROM public.audit_logs)       AS audit_logs;
```

Kết quả:

| Bảng | Số dòng |
|---|---|
| `auth.users` | 0 |
| `public.profiles` | 0 |
| `public.classes` | 0 |
| `public.class_memberships` | 0 |
| `public.audit_logs` | 0 |

Project dev **sạch tuyệt đối** — chưa bao giờ có admin/teacher/student fixture. Không thể chạy Kiểm thử A (phân quyền), C (tạo lớp), E (phân công giáo viên), F (thêm học viên) vì không có 3 role fixture.

**Không tự bootstrap** vì Codex vòng này rõ ràng cấm: "Không tự tạo bằng service-role hoặc chỉnh trực tiếp database khi chưa được Codex duyệt."

Cần: chạy `docs/RUNBOOK_ADMIN_BOOTSTRAP.md` — Codex duyệt trước, sau đó bootstrap 1 admin qua Supabase Dashboard (Auth → Add user + SQL Editor UPDATE role='admin'), rồi cấp teacher + student qua RPC `admin_update_profile_sensitive`. Không đưa email/mật khẩu vào chat.

### 2.3 Blocker B3 — Không có công cụ điều khiển trình duyệt

- Repo không cài Playwright/Puppeteer/Cypress. Codex cấm tự cài thêm ("Không cài Playwright/Cypress/browser extension hoặc công cụ hệ thống mới").
- Không có browser automation MCP đã cấu hình sẵn cho project này. `mcp__fetch__puppeteer` không phải công cụ điều khiển bàn phím/click UI Next.js với session cookie.
- Kể cả nếu B1+B2 được unblock, các case UX (H — responsive 1440px/768px/390px, focus trap dialog, ESC đóng, keyboard nav) vẫn cần **anh mở trình duyệt thật** hoặc dùng browser MCP mà tôi không có.

## 3. Ma trận kiểm thử

| Nhóm | Case | Trạng thái | Lý do |
|---|---|---|---|
| **A. Phân quyền** | A1-A6 | ⏸ DEFERRED | B1 + B2 |
| **B. Danh sách lớp** | B1-B10 (loading, empty, list, filter, search VN, search ký tự đặc biệt `%_\\,()"'`, phân trang, no-result, error thân thiện, không lộ SQL/schema) | ⏸ DEFERRED | B1 + B2 (không có dữ liệu để verify hiển thị/filter) |
| **C. Tạo lớp** | C1-C9 (bỏ trống mã/tên, quá ký tự, end<start, submit lặp, tạo hợp lệ, redirect detail, refresh vẫn thấy, audit) | ⏸ DEFERRED | B1 + B2 (không login được, không có admin session) |
| **D. Chỉnh sửa lớp** | D1-D8 (form pre-fill, sửa, validation, không mutation thừa, refresh, dirty warning, không lộ lỗi) | ⏸ DEFERRED | B1 + B2 |
| **E. Phân công giáo viên** | E1-E9 (mở dialog, search, chọn, không F5, không trùng, chống lặp, audit, kết thúc, chuyển lịch sử) | ⏸ DEFERRED | B1 + B2 (thiếu teacher fixture) |
| **F. Thêm học viên** | F1-F8 (search, thêm, refresh, không trùng, chống lặp, audit, kết thúc, lịch sử) | ⏸ DEFERRED | B1 + B2 (thiếu student fixture) |
| **G. Lưu trữ lớp** | G1-G7 (xác nhận, cập nhật, không thêm được nữa, không mutation, filter archived, không hard-delete) | ⏸ DEFERRED | B1 + B2 |
| **H. Responsive + a11y** | H1-H12 (3 breakpoint, table→card, dialog mobile, focus trap, ESC, label/input, không color-only, VN, không hardcode màu ngoài token) | ⏸ DEFERRED | B3 (không có browser tool) — kể cả nếu B1+B2 unblock, tôi vẫn phải nhờ anh chạy tay |

**Tổng: 0 PASS / 0 FAIL / 8 nhóm × ~60 case = ~60 DEFERRED.** Không có case UI nào PASS thực tế.

**KHÔNG có bằng chứng screenshot/log** vì kiểm thử chưa chạy. Không có dữ liệu smoke test được tạo. Không có audit log bị chạm tới. Không có mutation nào gọi 6 RPC S2B1. Xác minh hậu kỳ (mục 6 bản brief) không áp dụng.

## 4. Kế hoạch reopen (thực hiện trước demo/pilot)

**Codex chốt DEFERRED ở lượt hiện tại — không tạo tài khoản dev, không chạy tiếp smoke test.** Runtime verification sẽ reopen khi có nhu cầu cụ thể trước bản demo/pilot. Khi reopen, thứ tự cần thực hiện (do người có quyền — không do tôi tự làm):

### Bước 1 — Cung cấp `.env.local`

1. Vào `https://supabase.com/dashboard` (tài khoản `vankhanh210690@gmail.com`).
2. Chọn project `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`).
3. Settings → API. Copy 2 giá trị bắt buộc cho runtime UI thông thường:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`.
   - `anon` `public` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. Nếu (và chỉ nếu) tính năng server-side đang dùng cần bypass RLS đọc `profiles` — ví dụ `getSessionContext` hiện tại — thì thêm **server-only**:
   - `service_role` `secret` → `SUPABASE_SERVICE_ROLE_KEY`. **Tuyệt đối không** đưa vào client bundle. Codex có thể yêu cầu chuyển sang RPC đọc chuyên dụng thay vì admin client — quyết định riêng.
5. Tạo file `/Users/macbook/Documents/AI/chi-lan-huong-web/.env.local` với 2 (hoặc 3) dòng theo mẫu `.env.example`. **KHÔNG dán vào chat/log/PR.** File đã ở trong `.gitignore` — không rủi ro commit.
6. Xác nhận: `NEXT_PUBLIC_SITE_URL=http://localhost:3000` cho local dev nếu app dùng biến này (kiểm `lib/auth/site-origin.ts`).

### Bước 2 — Bootstrap admin fixture (theo runbook)

Theo `docs/RUNBOOK_ADMIN_BOOTSTRAP.md` — Codex duyệt trước:

1. Supabase Dashboard → Authentication → Users → Add user. Nhập 1 email admin dev (không phải email cá nhân của chị Hương/của anh nếu có thể). Đặt mật khẩu tạm mạnh.
2. Trigger tạo `profiles` row với `role='student'` tự động.
3. SQL Editor:
   ```sql
   UPDATE public.profiles SET role='admin', is_active=true WHERE id='<UUID admin>'::uuid;
   INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, meta)
   VALUES ('<UUID admin>', 'bootstrap_admin', 'profile', '<UUID admin>', jsonb_build_object('note','first admin bootstrap via SQL Editor'));
   ```
4. Login vào app với admin dev → mở `/admin/accounts` (nếu S1C đã có) hoặc dùng RPC `admin_update_profile_sensitive` để tạo:
   - 1 tài khoản teacher dev (`role='teacher'`, `is_active=true`).
   - 1 tài khoản student dev (`role='student'`, `is_active=true`).
5. **KHÔNG** dùng email/tên/dữ liệu cá nhân thật. Dùng convention `admin@dev.local`, `teacher@dev.local`, `student@dev.local` (chỉ demo, tài khoản dev).

### Bước 3 — Chạy smoke test

- **Nếu Codex muốn tôi chạy runtime test:** anh cung cấp cách chạy `pnpm dev` (hoặc tôi tự chạy sau khi có `.env.local`); tôi khởi chạy, in URL localhost, chuyển checklist thao tác thủ công (§5 phía dưới) và nhờ anh/chị Hương click tay ở trình duyệt. Tôi ghi lại kết quả PASS/FAIL từng case theo anh báo lại.
- **Hoặc:** Codex chấp thuận cài Playwright ở sprint tiếp — sẽ mở phạm vi và cần Codex duyệt riêng.

## 5. Checklist thao tác thủ công (để dành khi unblock)

Sao lưu ma trận A-H thành checklist cụ thể cho anh/chị Hương thực hiện trong trình duyệt sau khi unblock B1+B2:

**Chuẩn bị:** đăng nhập với admin dev; chuẩn bị 1 tab admin, 1 tab ẩn danh cho anonymous test, 1 tab teacher, 1 tab student.

**A. Phân quyền (localhost:3000)**
- [ ] A1: tab ẩn danh mở `/admin/classes` → chuyển `/login?next=%2Fadmin%2Fclasses`.
- [ ] A2: đăng nhập student → mở `/admin/classes` → chuyển `/unauthorized`.
- [ ] A3: đăng nhập teacher → mở `/admin/classes` → chuyển `/unauthorized`.
- [ ] A4: đăng nhập admin → 4 route đều vào được: `/admin/classes`, `/admin/classes/new`, `/admin/classes/<UUID>`, `/admin/classes/<UUID>/edit`.
- [ ] A5: view source trang `/unauthorized` — không có tên lớp/tên user quản trị.
- [ ] A6: sign-out → nhấn Back → không quay được vào `/admin/classes` (server component gọi lại `requireRole`, redirect `/login`).

**B. Danh sách lớp**
- [ ] B1: mở lần đầu → thấy loading skeleton hoặc empty state ("Chưa có lớp nào").
- [ ] B2: filter `Đang hoạt động` / `Đã lưu trữ` / `Tất cả` — URL update `?status=`.
- [ ] B3: tìm tên tiếng Việt (ví dụ `Ngữ pháp cơ bản`) — 1 lớp hiện ra.
- [ ] B4: tìm ký tự đặc biệt lần lượt: `%`, `_`, `\`, `,`, `(`, `)`, `"`, `'` — mỗi lần **không** báo lỗi kỹ thuật, chỉ hiện "Không có lớp phù hợp".
- [ ] B5: tạo > 20 lớp (nếu có thời gian) → phân trang xuất hiện, nút Trước/Sau hoạt động.
- [ ] B6: rút cáp mạng → filter → thấy Alert "Không tải được danh sách lớp" tiếng Việt, không hiện `error 500` hay stack.

**C. Tạo lớp thử nghiệm (dùng mã `SMOKE-S2B2-<timestamp>`)**
- [ ] C1: submit form trống → 2 field error tiếng Việt (mã lớp bắt buộc + tên lớp bắt buộc).
- [ ] C2: mã 33 ký tự → field error "tối đa 32 ký tự".
- [ ] C3: tên 151 ký tự → field error "tối đa 150".
- [ ] C4: `start_date=2026-12-01`, `end_date=2026-10-01` → field error "sau hoặc bằng ngày bắt đầu".
- [ ] C5: submit hợp lệ → nút chuyển sang "Đang tạo lớp…", disable → chỉ 1 request → redirect `/admin/classes/<UUID>`.
- [ ] C6: F5 trên trang chi tiết → dữ liệu vẫn giữ.
- [ ] C7: verify audit ở Supabase Dashboard (SQL Editor):
      `SELECT actor_id, action, target_type, meta FROM public.audit_logs WHERE action='class.create' ORDER BY created_at DESC LIMIT 5;`
      → `actor_id` = UUID admin dev đang login. `meta` chứa `{code, name}` — KHÔNG chứa email/password/token/full_name không cần.

**D. Chỉnh sửa lớp** (mở `/admin/classes/<UUID>/edit`)
- [ ] D1: form pre-fill đúng.
- [ ] D2: sửa tên → nút "Lưu thay đổi" enable; giữ nguyên → disable.
- [ ] D3: đổi mô tả thành rỗng → khi lưu, audit meta hiện `keys_updated: ["description"]`, DB `description=NULL` (verify SQL Editor).
- [ ] D4: `end_date < start_date` → field error, không call RPC.
- [ ] D5: có thay đổi → refresh tab → browser hỏi "Reload site?" (beforeunload).
- [ ] D6: lưu thành công → redirect `/admin/classes/<UUID>?updated=1` → Alert xanh "Đã lưu thay đổi".

**E. Phân công giáo viên**
- [ ] E1: mở dialog "+ Phân công giáo viên" → focus vào input search (autoFocus).
- [ ] E2: gõ 1 phần tên teacher dev → danh sách filter.
- [ ] E3: chọn → hiển thị "Đang chọn: <tên>" → nút "Phân công" enable.
- [ ] E4: bấm Phân công → nút disable, spinner "Đang lưu…" → thành công → dialog đóng → danh sách teacher trong trang chi tiết **cập nhật ngay** (không F5) — nhờ `router.refresh()`.
- [ ] E5: mở dialog lại → teacher vừa phân công KHÔNG còn trong list (loại vì đã active membership).
- [ ] E6: giả lập bấm Phân công 3 lần liên tục → chỉ 1 bản ghi tạo (verify SQL Editor).
- [ ] E7: SQL Editor: audit `membership.assign_teacher` có `class_id, user_id, membership_role='teacher'`, không có email/full_name.
- [ ] E8: bấm "Kết thúc phân công" → dialog xác nhận nói rõ tên teacher + hậu quả → bấm "Kết thúc phân công" → danh sách active mất teacher, mục "Lịch sử thành viên đã kết thúc" hiện.

**F. Thêm học viên** — checklist tương tự E, mục tiêu student dev, RPC `add_student`, dialog "+ Thêm học viên", nút "Kết thúc tham gia".

**G. Lưu trữ lớp**
- [ ] G1: header trang chi tiết → nút "Lưu trữ" → dialog nói rõ tên + mã lớp + "Sau khi lưu trữ, không thể thêm giáo viên/học viên".
- [ ] G2: xác nhận → Alert success "Đã lưu trữ lớp" → trạng thái chuyển "Đã lưu trữ".
- [ ] G3: nút "Sửa" và "Phân công giáo viên" / "Thêm học viên" **biến mất**.
- [ ] G4: filter list = `Đã lưu trữ` → lớp smoke test hiện.
- [ ] G5: SQL Editor: `SELECT status FROM public.classes WHERE code LIKE 'SMOKE-S2B2-%';` → `archived`. `SELECT status FROM public.class_memberships WHERE class_id=<UUID>;` → mọi active membership vẫn nguyên (archive không tự end).
- [ ] G6: gọi lại `archive_class` (mở dialog lần 2 nếu nút còn) — hiện tại nút biến mất khi archived → không có cách gọi lại từ UI (đúng thiết kế).

**H. Responsive + a11y**
- [ ] H1: DevTools resize 1440×900 → bảng đầy đủ 7 cột, không tràn ngang.
- [ ] H2: resize 768×1024 → bảng vẫn hiển thị, các nút không bị che.
- [ ] H3: resize 390×844 → bảng đổi thành card list.
- [ ] H4: mở dialog phân công → nội dung đủ chiều dọc trên 390px, nút footer không bị che.
- [ ] H5: dùng Tab để nav trong dialog → focus không thoát ra ngoài (loop giữa các phần tử focusable).
- [ ] H6: bấm ESC → dialog đóng khi không đang submit; đang submit → không đóng.
- [ ] H7: mọi input đều có label khớp id (verify DevTools Accessibility panel).
- [ ] H8: message lỗi có icon + màu, không chỉ dựa vào màu.
- [ ] H9: nội dung tiếng Việt tự nhiên, xưng hô nhất quán.
- [ ] H10: DevTools → Elements → tìm hex `#EEF4F9` trong DOM class list → không xuất hiện (đã chuyển sang `--color-brand-navy-tint`).

**Bằng chứng cần đính:** screenshot (blur email nếu có), audit log SQL (không lộ email), console không có lỗi màu đỏ, network tab không có `500`.

**Sau khi test xong:** giữ lớp smoke test ở trạng thái `archived` làm bằng chứng — không xoá cứng. Không tạo nhiều lớp rác.

## 6. Kết luận

- **S2B2 code/UI đã đóng** ở lớp code/build/test tự động — commit `2a75833` push `main`, CI run `35837321767` `completed / success`, 516/516 test PASS, migration 001-005 SHA khớp bản đã nghiệm thu.
- **S2B2.5 runtime UI verification:** ⏸ **DEFERRED** — Codex chốt không tạo tài khoản dev và không chạy tiếp smoke test ở thời điểm này. Sẽ reopen trước bản demo/pilot theo §4/§5.
- **Việc hoãn runtime test KHÔNG có nghĩa UI đã PASS thực tế.** Ma trận A-H toàn bộ DEFERRED — không có PASS nào được tuyên bố.
- **Không thay đổi mã nguồn** ở lượt này. Không mutation Supabase dev. Không tạo dữ liệu/tài khoản. Không có audit log bị chạm tới.
- **Chưa chuyển sang S2C.** Chờ Codex phân công sau khi ghi nhận trạng thái DEFERRED xong (commit tài liệu + push).

## 7. SHA migration 001-005 (khớp bản đã nghiệm thu)

```
d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4  001_init_accounts.sql
3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b  002_lockdown_function_execute.sql
a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb  003_verify_app_function_defaults.sql
927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad  004_create_classes_and_memberships.sql
7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817  005_admin_class_rpcs.sql
```

Không sửa migration. Không tạo migration mới. Không re-apply.
