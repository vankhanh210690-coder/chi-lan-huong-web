# Supabase seed scripts

Script seed data cho **dev/staging only**. KHÔNG dùng cho production.

## `seed-demo-accounts.mjs`

Tạo 5 tài khoản demo (admin · 2 giáo viên · 2 học viên) để test UI nhanh.
Password tất cả: `Demo-2026`.

```bash
# Yêu cầu .env.local có:
#   NEXT_PUBLIC_SUPABASE_URL
#   SUPABASE_SERVICE_ROLE_KEY

node supabase/seed/seed-demo-accounts.mjs
```

**Idempotent**: chạy lại nhiều lần không tạo trùng — email tồn tại sẽ được
skip, role + full_name vẫn được update.

Danh sách email seed:

| Vai trò | Email |
|---|---|
| Quản trị | `admin.demo@levienlanhuong.com` |
| Giáo viên | `teacher-a.demo@levienlanhuong.com` |
| Giáo viên | `teacher-b.demo@levienlanhuong.com` |
| Học viên | `student-a.demo@levienlanhuong.com` |
| Học viên | `student-b.demo@levienlanhuong.com` |

Script gate không chạy nếu `NODE_ENV=production`.
