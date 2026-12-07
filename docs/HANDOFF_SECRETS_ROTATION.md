# Hand-off — việc owner cũ làm sau khi bàn giao

**Đối tượng**: Anh Khánh (`vankhanh210690-coder` / `admin@drhoangtuan.vn`) — người
bàn giao project. **Team mới KHÔNG cần đọc file này**.

Mục đích: tránh để tài sản cũ (Supabase key, Vercel project, tài khoản demo
`Demo-2026`) tồn tại song song với môi trường mới — rủi ro về bảo mật và
confuse cho người dùng cuối (cô Hương + 42 học viên).

---

## Khi nào làm?

**Chỉ sau khi team mới đã confirm**:
- Deploy môi trường của họ thành công.
- Cô Hương đã đăng nhập vào môi trường mới (URL mới) và xác nhận hoạt động.

**KHÔNG làm trước** — sẽ phá bản demo cô Hương đang dùng hoặc khiến team mới
không có mẫu tham chiếu.

---

## Checklist rotation (theo thứ tự)

### 1. Transfer GitHub repo

- [ ] GitHub.com → `vankhanh210690-coder/chi-lan-huong-web` → Settings →
  Danger Zone → **Transfer ownership**.
- [ ] Nhập tên owner mới (team mới) + xác nhận.
- [ ] Team mới nhận email trong 24h → bấm **Accept transfer**.
- [ ] Verify repo đã chuyển: URL cũ `vankhanh210690-coder/chi-lan-huong-web`
  redirect sang `<new-owner>/chi-lan-huong-web`.

> ⚠ Sau bước này anh **MẤT** quyền push/merge/admin trên repo. Vẫn giữ local
> clone + lịch sử commit trên máy.

### 2. Rotate Supabase service role key

Supabase project `uumqymwawytbfmiryqeo` (`chi-lan-huong-web-dev`) hiện vẫn
chứa data + 5 account staging. Service role key từng share cho Vercel preview
+ production → rotate để vô hiệu hoá.

- [ ] Vào `https://supabase.com/dashboard/project/uumqymwawytbfmiryqeo/settings/api`.
- [ ] Section **Project API keys** → `service_role` → bấm **Regenerate**.
- [ ] Xác nhận → key mới hiển thị. Copy lại cho lưu trữ cá nhân (phòng trường hợp
  muốn vào lại DB sau).
- [ ] Tất cả client dùng key cũ (Vercel production + preview) sẽ fail. Chấp
  nhận — hạ tầng cũ chuẩn bị tắt rồi.

> **Không rotate `anon` key** — có thể gây 401 cho session cô Hương đang mở.
> Chỉ rotate `anon` nếu nghi key leak.

### 3. Đổi mật khẩu 5 tài khoản staging

Đang là `Demo-2026` — ai có email sẽ đăng nhập được nếu môi trường cũ còn
chạy. Đổi về password random:

- [ ] Vào Supabase dashboard → Authentication → Users.
- [ ] Với từng email `*.staging@levienlanhuong.com`:
  - Hover vào user → `⋮` → **Send password recovery** (vô hiệu password hiện tại)
  - Hoặc edit user → set password tay thành random string 32 ký tự.
- [ ] 5 email cần đổi:
  ```
  admin.staging@levienlanhuong.com
  teacher-a.staging@levienlanhuong.com
  teacher-b.staging@levienlanhuong.com
  student-a.staging@levienlanhuong.com
  student-b.staging@levienlanhuong.com
  ```

### 4. Tắt Vercel project cũ

Vercel preview + production trên account anh (`khanh-nguyen-s-projects2`) không
còn phục vụ cô Hương sau khi team mới up. Tắt để tránh Vercel tiếp tục build
mỗi khi team mới push lên repo đã transfer (vẫn còn webhook cũ).

- [ ] Vào `https://vercel.com/khanh-nguyen-s-projects2/chi-lan-huong-web`.
- [ ] Settings → tab **Git** → **Disconnect** (ngắt link với repo).
- [ ] Settings → tab **General** → scroll xuống **Delete Project** → gõ tên project
  xác nhận → xoá.
- [ ] Verify URL `https://chi-lan-huong-web.vercel.app` + các preview URL đều 404.

> ⚠ **KHÔNG** xoá Vercel team/account của anh — chỉ xoá project này. Account vẫn
> dùng cho các dự án khác.

### 5. Dọn Supabase project cũ (optional)

Nếu không cần giữ data dev làm reference:

- [ ] Backup data cần giữ: `pg_dump "$PGURL" > backup-20261207.sql`.
- [ ] Vào Supabase dashboard → project settings → **Pause project** (free tier
  pause sau 7 ngày không hoạt động — tự động, không tính phí).
- [ ] Hoặc **Delete project** nếu chắc chắn không dùng lại.

### 6. Dọn file local có secret

Trên máy anh:

- [ ] Xoá `.env.local` trong repo (nếu có): `rm /path/to/chi-lan-huong-web/.env.local`
- [ ] Xoá `.vercel/` folder (Vercel link local): `rm -rf /path/to/chi-lan-huong-web/.vercel`
- [ ] Xoá credential trong macOS Keychain:
  ```
  Keychain Access → tìm "supabase-chi-lan-huong-web-dev-db" → xoá
  ```
- [ ] (optional) Revoke Supabase personal access token nếu có dùng:
  `https://supabase.com/dashboard/account/tokens`

### 7. Dọn Composio MCP connection (chỉ anh)

- [ ] Composio dashboard → disconnect `supabase` toolkit nếu không dùng project
  khác trên Supabase.
- [ ] Tương tự cho `vercel` nếu chỉ dùng cho dự án này.

---

## Rủi ro nếu bỏ qua

| Bỏ bước | Hậu quả |
|---|---|
| 1 (transfer repo) | Team mới không có quyền admin → không thay đổi được branch protection, webhook, Actions secrets. |
| 2 (rotate key) | Nếu key cũ leak (vd ai đó có `.env.local` cũ), họ có thể đọc/sửa toàn bộ data cô Hương qua API Supabase. |
| 3 (đổi password staging) | Ai biết `Demo-2026` có thể đăng nhập bản demo cũ (nếu còn chạy) và thao tác với data test. Ít nghiêm trọng vì chỉ dev data, nhưng cần dọn. |
| 4 (tắt Vercel) | 2 phiên bản chạy song song → cô Hương + học viên confuse không biết URL nào mới nhất. Phí Vercel Hobby = 0 nhưng vẫn ăn bandwidth. |
| 5 (Supabase pause) | Free tier auto-pause → không có hậu quả. Chỉ cần xem để biết. |
| 6 (dọn local) | Secret trên máy anh. Rủi ro thấp nếu máy anh an toàn. |
| 7 (Composio) | Composio vẫn có access tới Supabase/Vercel qua token của anh. Nếu dự án không dùng nữa, nên disconnect. |

---

## Thời gian ước tính

Toàn bộ 7 bước: **~30-45 phút** nếu có sẵn email để accept transfer.

Nếu team mới ở timezone khác, bước 1 có thể kéo dài 1-2 ngày (chờ accept).
Các bước còn lại làm luôn được sau khi transfer thành công.
