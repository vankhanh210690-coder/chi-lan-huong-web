# S2C3.5 Picker Platform — Integration test plan (vòng 2)

**Trạng thái:** CHƯA CHẠY — chờ Codex nghiệm thu static + duyệt apply migration 008 lên Supabase dev.

**Migration:** `20261001120000_lesson_candidate_search.sql`
**SHA-256 vòng 2:** `ba2a92c581add6809fe9697b5f36c5e769cacd28aaec2b82526a9c5587815f69`

**Runner dự kiến:** Composio `SUPABASE_BETA_RUN_SQL_QUERY` + `SUPABASE_RUN_READ_ONLY_QUERY` giống S2C2 vòng 4.

**Project dev:** `uumqymwawytbfmiryqeo` (chi-lan-huong-web-dev).

**Số case canonical: 24.**

## Lưu ý về NUL byte

Codex vòng 2 mục 1: byte NUL (0x00) KHÔNG được xuất hiện trong file migration source. PostgreSQL/protocol từ chối NUL khi string đi qua FE/BE protocol (TEXT không chứa NUL). Hàm chỉ kiểm được các control char PostgreSQL thực sự có thể nhận: `\t` (0x09), `\n` (0x0a), `\r` (0x0d), `\v` (0x0b), `\f` (0x0c), `\x7F` (DEL) — bắt qua POSIX class `[[:cntrl:]]`. KHÔNG test runtime NUL vào function (invalid test setup); case kiểm NUL là static test ở `tests/migration-008-static.test.ts`.

## Nhóm A — Admin positive (5 case)

| Mã | Mô tả |
|---|---|
| **A1** | Admin + `p_search=''` + `p_class_id=NULL` → trả toàn bộ student active trong hệ thống (kể cả student chưa có membership). Verify limit cap 20. |
| **A2** | Admin + `p_search='Nguyễn'` → chỉ student có `full_name` match ILIKE (unicode). |
| **A3** | Admin + `p_class_id` của class active → chỉ student thuộc class đó. Student khác (dù active) KHÔNG xuất hiện. |
| **A4** | Admin + `p_class_id` của class archived → trả [] (class không active). |
| **A5** | **Admin thấy student active chưa thuộc lớp** (orphan). `class_ids=[]`, `class_codes=[]`. Verify không bị INNER JOIN loại (Codex vòng 2 mục 3). |

## Nhóm T — Teacher trong scope (5 case)

| Mã | Mô tả |
|---|---|
| **T1** | Teacher class X (active, teaching active) + `p_search=''` + `p_class_id=NULL` → thấy student thuộc class X. |
| **T2** | Teacher class X + `p_class_id=X` → chỉ student class X. |
| **T3** | Teacher class X + Y → thấy student X ∪ Y, DISTINCT. `class_ids` chứa cả X và Y nếu student thuộc 2 lớp. |
| **T4** | Teacher search tiếng Việt có dấu (`Nguyễn Văn A`) → match đúng, không bị escape nhầm. |
| **T5** | **Teacher KHÔNG thấy student chưa thuộc lớp** (orphan — ngược với A5). |

## Nhóm X — Deny / out-of-scope (6 case)

| Mã | Mô tả |
|---|---|
| **X1** | Student (role=student) gọi RPC → RAISE 42501 `insufficient_privilege`. |
| **X2** | Teacher không phụ trách class nào (0 teacher membership active) → trả []. |
| **X3** | **Teacher class X truyền `p_class_id=Y`** (teacher không teach Y) → RAISE 42501 trước query (verify qua `is_class_teacher()`). |
| **X4** | Teacher `is_active=FALSE` → RAISE 42501 `Tài khoản không active`. |
| **X5** | **Student `is_active=FALSE` KHÔNG xuất hiện** trong kết quả cho admin + teacher (dù có membership active). |
| **X6** | **Membership `status='inactive'`** không lọt teacher scope. Student có membership active ở class khác → vẫn thấy, nhưng `class_codes` không chứa class inactive. |

## Nhóm I — Input validation (4 case)

| Mã | Mô tả |
|---|---|
| **I1** | `p_search` có control char `\t` → RAISE 22023 (POSIX `[[:cntrl:]]`). |
| **I2** | `p_search` 250 byte (ví dụ 125 ký tự × 2 byte UTF-8) → RAISE 22023 (`octet_length > 200`). |
| **I3** | `p_search = '%'` escape → không match tất cả (nếu không escape, `'%'` sẽ match mọi row). Verify 0 kết quả nếu không student nào có `%` thật trong name. |
| **I4** | `p_search = '_'` escape → tương tự: không match 1 ký tự bất kỳ. |

## Nhóm L — Limit (3 case)

| Mã | Mô tả |
|---|---|
| **L1** | `p_limit=999` → clamp 50 (verify kết quả ≤ 50). |
| **L2** | `p_limit=0` → clamp 1 (verify kết quả ≤ 1). |
| **L3** | `p_limit=NULL` → default 20 (verify kết quả ≤ 20). |

## Nhóm F — Field protection + ordering (1 case)

| Mã | Mô tả |
|---|---|
| **F1** | Response TABLE chỉ 4 cột `student_id, display_name, class_ids, class_codes`. KHÔNG có `email`, `phone`, `role`, `password_hash`. Order ổn định `display_name, student_id`. |

## Tổng = 5 + 5 + 6 + 4 + 3 + 1 = **24 case**.

## Fixture

Dự kiến dựng (dùng admin JWT) trong `BEGIN...ROLLBACK`:

- 2 admin (1 active, 1 inactive — dự phòng cho X4 nếu admin test).
- 3 teacher:
  - teacher_X: teach class A active.
  - teacher_Y: teach class B active + class D (archived).
  - teacher_none: không có membership active.
  - teacher_inactive: `is_active=FALSE`.
- 10 student:
  - 7 active, trong đó:
    - 3 trong class A.
    - 2 trong class B.
    - 1 trong class A+B (DISTINCT test).
    - 1 orphan (chưa có membership — cho A5/T5).
  - 2 inactive (có membership active ở A — cho X5).
  - 1 có membership active ở class C (archived) — cho X6.
- 4 class:
  - A active (có teacher_X).
  - B active (có teacher_Y).
  - C archived.
  - D archived (có teacher_Y archived membership).

## Rollback

Toàn bộ fixture nằm trong `BEGIN; ... ROLLBACK;` — không ghi dữ liệu thật, không chạm production.

## Chạy khi nào

Sau khi:
1. Codex nghiệm thu ZIP v2.
2. Codex duyệt apply migration 008 lên dev.
3. Có task runtime verification riêng.

Tới đó em sẽ:
- Apply migration 008 qua Composio.
- Chạy integration SQL trong `BEGIN...ROLLBACK`.
- Rollback sạch 100%.
- Verify catalog + grants + search_path post-apply.
- Chạy 24 case canonical, assert PASS/FAIL/DEFERRED.
