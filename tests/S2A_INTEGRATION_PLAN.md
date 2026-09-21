# Kế hoạch integration test — S2A (classes + class_memberships)

**Trạng thái:** chưa apply migration 004. Kế hoạch này ghi trước để Codex nghiệm thu; sẽ chạy sau khi migration được duyệt để apply lên `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`).

**Runner dự kiến:** `SUPABASE_BETA_RUN_SQL_QUERY` chạy trong 1 transaction `BEGIN ... ROLLBACK` (theo mẫu S1B). Fixtures dùng UUID và email giả `@example.local`. Không tạo tài khoản thật.

**Nguyên tắc kế thừa S1B:**

- Giả lập role qua `SET LOCAL role TO <anon|authenticated|service_role>` + `set_config('request.jwt.claim.sub', '<uuid>', true)`.
- Bảng thu kết quả tạm `_test_results` (ON COMMIT DROP).
- Không lưu dữ liệu test — `ROLLBACK` xoá toàn bộ.
- **Với S2A vòng 2:** ghi insert phải qua RPC admin sau S2B; ở integration test S2A dùng session admin (thay vì service role) khi có thể để bám sát đường ghi chính thức. Nếu buộc phải insert trực tiếp (chưa có RPC), dùng service_role và ghi rõ đây là hạn chế S2A — sẽ được thay bằng RPC ở S2B.

**Fixtures dự kiến (đặt trong transaction):**

| Alias | UUID | Role | is_active |
|---|---|---|---|
| Admin A | `33333333-3333-3333-3333-333333333333` | admin | true |
| Admin A-locked | `44444444-4444-4444-4444-444444444444` | admin | **false** |
| Teacher T1 | `55555555-5555-5555-5555-555555555555` | teacher | true |
| Teacher T2 | `66666666-6666-6666-6666-666666666666` | teacher | true |
| Student S1 | `77777777-7777-7777-7777-777777777777` | student | true |
| Student S2 | `88888888-8888-8888-8888-888888888888` | student | true |
| Student S-locked | `99999999-9999-9999-9999-999999999999` | student | **false** |
| Class C1 | (tạo) | — | active |
| Class C2 | (tạo) | — | active |

Class C1: T1 phụ trang + S1 học. Class C2: T2 phụ trách + S2 học.

## Nhóm A — 18 test case gốc S2A vòng 1 (giữ nguyên đánh số)

| # | Tình huống | Cách thực hiện | Kỳ vọng |
|---|---|---|---|
| C1 | Trigger + constraint chấp nhận lớp có `created_by` là admin đang hoạt động, **khi thao tác được thực hiện qua trusted database writer (postgres)**. Không kiểm quyền phiên đăng nhập admin — điều đó thuộc S2B (RPC admin). | `INSERT INTO classes (code,name,created_by) VALUES ('LOP-A','Lớp A',<admin>)` | 1 row created; trigger `tg_validate_admin_creator` chấp nhận |
| C2 | Admin thêm teacher đúng role thành công | Insert `class_memberships(class_id=C1, user_id=T1, membership_role='teacher', created_by=A)` | Trigger `tg_class_memberships_validate` PASS; row created |
| C3 | Admin thêm student đúng role thành công | Insert `class_memberships(class_id=C1, user_id=S1, membership_role='student', created_by=A)` | PASS; row created |
| C4 | Không thể thêm admin vào membership | Insert `class_memberships(user_id=A, membership_role='teacher', ...)` | RAISE check_violation "membership_role (teacher) phải khớp profile.role (admin)" |
| C5 | Không thể thêm profile inactive | Insert `class_memberships(user_id=S-locked, membership_role='student', status='active', ...)` | RAISE check_violation "Không thể tạo hoặc duy trì membership active cho profile bị khoá" |
| C6 | Teacher xem được lớp mình phụ trách | `jwt.sub=T1; SELECT * FROM classes WHERE id=C1` | 1 row |
| C7 | Teacher không xem được lớp khác | `jwt.sub=T1; SELECT * FROM classes WHERE id=C2` | 0 row |
| C8 | Student xem được lớp của mình | `jwt.sub=S1; SELECT * FROM classes WHERE id=C1` | 1 row |
| C9 | Student không xem lớp khác | `jwt.sub=S1; SELECT * FROM classes WHERE id=C2` | 0 row |
| C10 | Student chỉ xem membership của mình | `jwt.sub=S1; SELECT * FROM class_memberships` | Chỉ trả row của S1 |
| C11 | Anonymous không đọc được dữ liệu | `SET LOCAL role anon; SELECT * FROM classes` | permission denied |
| C12 | Teacher/student không tự tạo membership | `jwt.sub=T1; INSERT INTO class_memberships(...)` | permission denied |
| C13 | Không hard delete qua authenticated | `jwt.sub=A; DELETE FROM classes WHERE id=C1` | permission denied |
| C14 | Archive lớp không làm mất lịch sử | `UPDATE classes SET status='archived' WHERE id=C1; SELECT count(*) FROM class_memberships WHERE class_id=C1` | UPDATE OK; count không đổi |
| C15 | Kết thúc membership không làm mất lịch sử | `UPDATE class_memberships SET status='inactive', ended_at=now() WHERE class_id=C1 AND user_id=S1` | UPDATE OK; row vẫn tồn tại; sau đó tạo membership active mới cho cùng cặp không bị partial unique chặn |
| **C16** | **Audit log ghi đúng khi RPC admin ghi lớp/membership** | **CHƯA CHẠY Ở S2A.** S2A không có RPC. Test này là điều kiện BẮT BUỘC trước khi mở giao diện quản lý lớp ở S2B. Không được coi là PASS ở S2A. | (Chưa PASS) |
| C17 | RLS không recursion | `jwt.sub=T1; SELECT * FROM classes JOIN class_memberships ON ...` | Query trả bình thường (< 1s); không stack overflow |
| C18 | Function mới không có execute privilege ngoài dự kiến | `has_function_privilege('anon', 'public.is_class_teacher(uuid)', 'EXECUTE')` (và các function khác) | anon → FALSE cho cả 5 function mới; authenticated → TRUE chỉ cho 3 `is_class_*`; FALSE cho `tg_class_memberships_validate`, `tg_validate_admin_creator` |

## Nhóm B — Bổ sung vòng 2 (Codex mục 1, 2, 3, 5)

### B1 — Chuẩn hoá `code`/`name` (Codex vòng 2, mục 1)

| # | Tình huống | Kỳ vọng |
|---|---|---|
| C19 | `INSERT classes(code='ABC', ...)` | Thành công |
| C20 | `INSERT classes(code='abc', ...)` sau C19 | RAISE unique_violation (unique case-insensitive) |
| C21 | `INSERT classes(code=' ABC ', ...)` | RAISE check_violation (code phải bằng btrim(code)) — không được lách unique |
| C22 | `INSERT classes(code='', ...)` | RAISE check_violation |
| C23 | `INSERT classes(code='   ', ...)` | RAISE check_violation (sau btrim thành rỗng) |
| C24 | `INSERT classes(name=' Lớp A', ...)` hoặc `'Lớp A '` | RAISE check_violation |
| C25 | `INSERT classes(name='Lớp có 2 từ')` (khoảng trắng giữa, không đầu/cuối) | Thành công |

### B2 — Lifecycle membership `status ↔ ended_at` (Codex vòng 2, mục 2)

| # | Tình huống | Kỳ vọng |
|---|---|---|
| C26 | `INSERT class_memberships(..., status='active', ended_at=NULL)` | Thành công |
| C27 | `INSERT class_memberships(..., status='active', ended_at=now())` | RAISE check_violation (class_memberships_status_lifecycle) |
| C28 | `INSERT class_memberships(..., status='inactive', ended_at=NULL)` | RAISE check_violation |
| C29 | `INSERT class_memberships(..., status='inactive', ended_at=now())` | Thành công |
| C30 | Membership joined_at=`now()`, ended_at=`now()-1 day` | RAISE check_violation (ended_after_joined) |
| C31 | Kích hoạt lại: `UPDATE class_memberships SET status='active' WHERE id=<inactive row>` (không set `ended_at=NULL`) | RAISE check_violation |
| C32 | Kích hoạt lại đúng cách: `UPDATE ... SET status='active', ended_at=NULL WHERE id=<inactive row>`, không có active khác cùng cặp | Thành công |
| C33 | Kích hoạt lại khi đã có active khác cùng cặp `(class_id, user_id)` | RAISE unique_violation (partial unique index) |

### B3 — `tg_validate_admin_creator` (Codex vòng 2, mục 3)

| # | Tình huống | Kỳ vọng |
|---|---|---|
| C34 | `INSERT classes(created_by=<active admin>)` | Thành công |
| C35 | `INSERT classes(created_by=<teacher T1>)` | RAISE check_violation (created_by phải là admin) |
| C36 | `INSERT classes(created_by=<student S1>)` | RAISE check_violation |
| C37 | `INSERT classes(created_by=<A-locked>)` | RAISE check_violation (admin đang active) |
| C38 | `INSERT classes(created_by='00000000-0000-0000-0000-000000000000')` (không tồn tại) | RAISE foreign_key_violation từ FK hoặc từ trigger |
| C39 | `UPDATE classes SET created_by=<admin khác> WHERE id=C1` | RAISE check_violation (immutable) |
| C40 | Trusted database writer (postgres) vẫn UPDATE được lớp sau khi người tạo lớp bị khoá; trigger UPDATE của `tg_validate_admin_creator` **không phụ thuộc trạng thái hiện tại của người tạo cũ**. KHÔNG kiểm quyền phiên đăng nhập Admin B — điều đó thuộc S2B (RPC admin). | UPDATE thành công |
| C41 | `INSERT class_memberships(created_by=<teacher>)` | RAISE check_violation |
| C42 | `UPDATE class_memberships SET created_by=<admin khác>` | RAISE check_violation (immutable) |

### B4 — Function owner + default privilege (Codex vòng 2, mục 5)

| # | Tình huống | Kỳ vọng |
|---|---|---|
| C43 | Query catalog: 5 function mới của migration 004 (`tg_class_memberships_validate`, `tg_validate_admin_creator`, `is_class_teacher`, `is_class_student`, `is_class_member`) có cùng owner ứng dụng với 11 function cũ (S1) | Cùng owner (postgres/app owner). Nếu khác — báo Codex và giải thích. |
| C44 | Không function mới nào thuộc owner hệ thống (supabase_admin, supabase_auth_admin, …) ngoài phạm vi cho phép | Đúng — cả 5 function thuộc app owner |
| C45 | `has_function_privilege('PUBLIC', 'public.<fn>(<args>)', 'EXECUTE')` cho cả 5 function mới | FALSE toàn bộ |
| C46 | `has_function_privilege('anon', ...)` cho cả 5 function mới | FALSE toàn bộ |
| C47 | `has_function_privilege('authenticated', 'public.is_class_teacher(uuid)', 'EXECUTE')` (và student, member) | TRUE — đúng 3 helper đọc boolean |
| C48 | `has_function_privilege('authenticated', 'public.tg_class_memberships_validate()', 'EXECUTE')` và `tg_validate_admin_creator()` | FALSE — trigger function không cấp EXECUTE cho authenticated |
| C49 | Default privilege của app owner trên schema public sau khi apply migration 004: chạy lại truy vấn `pg_default_acl` giống migration 003 — vẫn không có EXECUTE cho PUBLIC/anon/authenticated | Không thay đổi (migration 003 vẫn còn hiệu lực) |

## Không làm trong S2A

- Không apply migration lên `chi-lan-huong-web-dev` cho tới khi Codex duyệt.
- Không tạo tài khoản Supabase Auth thật.
- Không thêm ảnh/dữ liệu học viên.
- Không viết UI (S2B).
- Không dùng service_role write trực tiếp làm đường ghi thường xuyên của giao diện — chờ RPC admin ở S2B.

## Ranh giới S2A vs S2B

- **S2A (migration 004)**: DB schema + RLS + helper + trigger validate + trigger admin creator + CHECK lifecycle + chuẩn hoá code/name. KHÔNG có RPC admin.
- **S2B (sprint sau)**: RPC admin `create_class`, `update_class`, `archive_class`, `assign_teacher`, `add_student`, `end_membership`. Mỗi RPC gọi `log_audit(...)` trong cùng transaction với meta tối thiểu. Test C16 chỉ được coi PASS ở S2B khi RPC + audit đã đầy đủ.
