# Kế hoạch integration test — S2B1 (RPC admin quản lý lớp + audit)

**Trạng thái (cập nhật 2026-09-22 sau vòng 4):** kế hoạch này đã được Codex duyệt và **đã thực thi**: migration 005 apply lên Supabase dev `uumqymwawytbfmiryqeo`; `tests/s2b1-integration.sql` chạy trong 1 transaction BEGIN/ROLLBACK — **55 PASS / 0 FAIL / 0 DEFERRED**. Nhờ I1/I2/H3 PASS, C16(S2A) chuyển từ DEFERRED → PASS. Chi tiết kết quả: `docs/S2B1_INTEGRATION_RESULTS.md`. Nội dung dưới giữ nguyên nguyên bản để so đối chiếu — không hồi tố nội dung kế hoạch.

**Runner dự kiến:** `SUPABASE_BETA_RUN_SQL_QUERY` — 1 transaction `BEGIN ... ROLLBACK`. Fixtures UUID cố định + email `@example.local`. Không tạo tài khoản Auth thật ngoài fixture trong transaction.

**Fail-closed:** `_test_results.status TEXT CHECK IN ('PASS','FAIL','DEFERRED')`. Cuối script `RAISE EXCEPTION` nếu có FAIL. Áp dụng cùng pattern S2A vòng 4.

## Fixtures dự kiến

| Alias | UUID | Role | is_active |
|---|---|---|---|
| Admin A | `33333333-3333-3333-3333-333333333333` | admin | true |
| Admin B | `44444444-4444-4444-4444-444444444444` | admin | true |
| Admin locked | `aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa` | admin | **false** |
| Teacher T1 | `55555555-5555-5555-5555-555555555555` | teacher | true |
| Teacher T2 | `66666666-6666-6666-6666-666666666666` | teacher | true |
| Teacher locked | `bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb` | teacher | **false** |
| Student S1 | `77777777-7777-7777-7777-777777777777` | student | true |
| Student S2 | `88888888-8888-8888-8888-888888888888` | student | true |
| Student locked | `99999999-9999-9999-9999-999999999999` | student | **false** |

Ở mỗi test RLS/RPC gọi qua phiên đăng nhập: `SET LOCAL role authenticated + set_config('request.jwt.claim.sub', '<uuid>', true)` và verify `auth.uid()` khớp trước khi assert.

## 30 case bắt buộc (Codex mục VI)

### Nhóm A — Quyền truy cập RPC

| # | Case | Kỳ vọng |
|---|---|---|
| A1 | Admin A active gọi `create_class(...)` | Thành công; trả UUID; audit `class.create` với actor=A |
| A2 | Verify `created_by` = auth.uid() của admin A trong classes vừa tạo | TRUE |
| A3 | Verify audit_logs có `action='class.create'`, `actor_id=admin_a`, `target_id=<class>` | 1 row đúng |
| A4 | Student S1 gọi `create_class(...)` | RAISE `insufficient_privilege` |
| A5 | Student S1 gọi `update_class`, `archive_class`, `assign_teacher`, `add_student`, `end_membership` — mỗi RPC | RAISE `insufficient_privilege` cho cả 5 |
| A6 | Teacher T1 gọi 6 RPC | RAISE `insufficient_privilege` cho cả 6 |
| A7 | Anonymous (không set jwt.sub) gọi bất kỳ RPC | RAISE `insufficient_privilege` (auth.uid() IS NULL) |
| A8 | Admin locked gọi bất kỳ RPC | RAISE `insufficient_privilege` |

### Nhóm B — create_class

| # | Case | Kỳ vọng |
|---|---|---|
| B1 | Code trùng khác hoa/thường (`'ABC'` sau đó `'abc'`) | RAISE `unique_violation` |
| B2 | Code có khoảng trắng đầu/cuối → bị btrim rồi validate | Chấp nhận nếu trim hợp lệ; nếu trim rỗng → check_violation |
| B3 | end_date < start_date | RAISE `check_violation` |
| B4 | Description quá 2000 ký tự | RAISE `check_violation` |
| B5 | Client cố truyền `actor_id` — signature không có tham số này | Compile-error/không thể gọi (verify signature qua pg_proc) |

### Nhóm C — update_class

| # | Case | Kỳ vọng |
|---|---|---|
| C1 | Update `{"name":"New"}` — chỉ name đổi | Thành công; audit `class.update`; `keys_updated=["name"]` |
| C2 | Update target không tồn tại | RAISE `no_data_found`; **KHÔNG audit** (verify count audit không tăng) |
| C3 | Update `{"description": null}` — clear description | Thành công; description = NULL sau UPDATE |
| C4 | Update `{"start_date": null}` — clear | start_date = NULL |
| C5 | Update `{"end_date": null}` — clear | end_date = NULL |
| C6 | Không truyền `description` — description giữ nguyên | Giá trị cũ được giữ |
| C7 | Patch chứa key ngoài whitelist (`{"code":"X"}`) | RAISE `check_violation` |
| C8 | Patch có `{"name": null}` | RAISE `check_violation` (name không được null) |
| C9 | Patch rỗng `{}` | No-op; không audit |
| C10 | end_date < start_date sau update | RAISE `check_violation` |

### Nhóm D — archive_class

| # | Case | Kỳ vọng |
|---|---|---|
| D1 | Archive lớp active | Thành công; class.status='archived'; audit `class.archive` |
| D2 | Archive lớp KHÔNG mất membership | Membership count không đổi |
| D3 | Archive lớp đã archived (idempotent) | No-op; **KHÔNG** thêm audit |
| D4 | Archive lớp không tồn tại | RAISE `no_data_found`; không audit |

### Nhóm E — assign_teacher

| # | Case | Kỳ vọng |
|---|---|---|
| E1 | Assign T1 vào lớp active | Thành công; trả membership_id; audit `membership.assign_teacher` |
| E2 | Assign S1 (role student) làm teacher | RAISE `check_violation` "không phải giáo viên" |
| E3 | Assign teacher locked | RAISE `check_violation` "đang bị khoá" |
| E4 | Assign vào lớp archived | RAISE `check_violation` "không ở trạng thái active" |
| E5 | Assign teacher đã có membership active cùng lớp | RAISE `unique_violation` |
| E6 | Assign teacher_id không tồn tại | RAISE `no_data_found` |

### Nhóm F — add_student

| # | Case | Kỳ vọng |
|---|---|---|
| F1 | Add S1 vào lớp active | Thành công; membership_id; audit `membership.add_student` |
| F2 | Add T1 (role teacher) làm student | RAISE `check_violation` |
| F3 | Add student locked | RAISE `check_violation` |
| F4 | Add vào lớp archived | RAISE `check_violation` |
| F5 | Add student đã có membership active cùng lớp | RAISE `unique_violation` |
| F6 | assign_teacher với student_id — hardcode không cho | RPC không có tham số swap; role kiểm cụ thể |

### Nhóm G — end_membership

| # | Case | Kỳ vọng |
|---|---|---|
| G1 | End membership active | Thành công; status='inactive', ended_at ≈ now(); audit `membership.end`; meta có class_id/user_id/membership_role |
| G2 | End membership đã inactive (idempotent) | No-op; không audit thêm |
| G3 | End membership không tồn tại | RAISE `no_data_found` |
| G4 | Verify KHÔNG hard-delete: SELECT count(*) trước và sau không đổi | Count không đổi (row vẫn tồn tại) |

### Nhóm H — Bảo mật audit + privilege

| # | Case | Kỳ vọng |
|---|---|---|
| H1 | Audit meta không chứa `password`, `token`, `service.role`, `full_name`, `email`, `mfa_enrolled`. **Codex vòng 3 — chỉ kiểm audit fixture của lần test:** filter `audit_logs.created_at >= _test_epoch.started_at` VÀ action thuộc `class.%`/`membership.%`. Đòi hỏi tối thiểu 3 audit fixture; nếu 0 → FAIL vì không có bằng chứng RPC đã ghi audit. | ≥ 3 audit fixture, 0 row có meta PII. |
| H2 | audit_logs.actor_id = admin gọi RPC. **Codex vòng 3 — dùng `actor_id IS DISTINCT FROM v_admin`** để bắt cả trường hợp `actor_id IS NULL` (SQL three-valued logic không bắt được bằng `<>`). Chỉ kiểm audit fixture của lần test (created_at >= epoch). Đòi hỏi có audit fixture; nếu 0 → FAIL. | ≥ 1 audit fixture; 0 audit có actor khác admin_a hoặc NULL. |
| H3 | **Fault injection thật với marker duy nhất (Codex vòng 3 mục I):** Trong transaction test, tạo trigger tạm `_h3_audit_fault_trg` trên `public.audit_logs`. Trigger `RAISE EXCEPTION 'S2B1_H3_AUDIT_FAULT_INJECTED' USING ERRCODE = 'P0001'`. Gọi `create_class('LOP-H3','H3 test')` — RPC INSERT lớp trước rồi `PERFORM log_audit(...)` → trigger raise với marker → subtransaction PL/pgSQL rollback toàn bộ RPC. Sau đó DROP trigger + function fixture. Trigger/function fixture **KHÔNG** được đưa vào migration 005 production. | **7 điều kiện PASS đồng thời:** (1) exception raised; (2) `SQLSTATE = 'P0001'`; (3) `SQLERRM` chứa marker `S2B1_H3_AUDIT_FAULT_INJECTED`; (4) không có row `classes.code='LOP-H3'`; (5) audit không tăng; (6) function `_h3_audit_fault` không còn (kiểm `pg_proc`); (7) trigger `_h3_audit_fault_trg` không còn (kiểm `pg_trigger`, `NOT tgisinternal`). Nếu exception đến từ nguồn khác (grant/quyền/constraint lớp/…), H3 FAIL và ghi rõ SQLSTATE + SQLERRM (≤ 200 ký tự). **H3 chỉ có 2 kết quả: PASS hoặc FAIL — KHÔNG DEFERRED.** |
| H4 | `PUBLIC` và `anon` không có EXECUTE cho 6 RPC | `has_function_privilege` FALSE |
| H5 | `authenticated` có EXECUTE **đúng 6 RPC công khai** (`create_class`, `update_class`, `archive_class`, `assign_teacher`, `add_student`, `end_membership`). Helper `_require_admin()` **KHÔNG** nằm trong allowlist — được các SECURITY DEFINER RPC gọi nội bộ, không phải RPC thứ 7 cho authenticated. | Chính xác 6 GRANT EXECUTE tới authenticated; `_require_admin` FALSE cho cả anon và authenticated |
| H6 | Trigger function `tg_*` không được cấp EXECUTE cho authenticated | FALSE |
| H7 | `log_audit` không được cấp EXECUTE cho authenticated (giữ nguyên S1) | FALSE |
| H8 | Owner 6 RPC + helper `_require_admin` = app owner S1 (`postgres`) | TRUE |
| H9 | Default ACL không lộ EXECUTE cho PUBLIC/anon/authenticated (migration 003 vẫn hiệu lực) | TRUE |

### Nhóm I — Điều kiện chuyển C16 (S2A) sang PASS

| # | Case | Kỳ vọng |
|---|---|---|
| I1 | Chạy `create_class` → xác nhận audit_logs có 1 row `class.create` cùng actor_id | Đủ điều kiện chứng minh "audit RPC class ghi trong cùng transaction" |
| I2 | Chạy `assign_teacher` → xác nhận audit_logs có 1 row `membership.assign_teacher` cùng actor_id | Đủ điều kiện chứng minh "audit RPC membership ghi trong cùng transaction" |
| I3 | **Điều kiện chuyển C16(S2A) sang PASS (Codex vòng 2 mục III):** I1 PASS + I2 PASS + **H3 PASS** — cả ba đều là PASS. Nếu bất kỳ một trong ba không PASS (kể cả H3 DEFERRED hoặc FAIL) thì I3 phải **FAIL**. Không được chuyển C16 sang PASS nếu H3 DEFERRED. | Runtime PASS chỉ khi I1+I2+H3 đều PASS. Sau runtime PASS mới cập nhật `docs/S2A_INTEGRATION_RESULTS.md`: đổi C16 từ DEFERRED → PASS kèm dẫn chiếu I1/I2/H3 của S2B1. |

## Đối tượng test tạo ra trong transaction (Codex vòng 2 mục IV)

Các object test sau **chỉ tồn tại trong transaction kiểm thử** và bắt buộc được rollback sạch:
- Fixture profiles + `auth.users` (8 tài khoản `@example.local`).
- Fixture classes (`LOP-A`, `LOP-B`, `LOP-D1`, `LOP-D2`, `LOP-E`, `LOP-F`, `LOP-G`, `LOP-C34`, `LOP-C37`, …), memberships tương ứng.
- Trigger + function `_h3_audit_fault` + `_h3_audit_fault_trg` (H3 fault injection) — DROP trong H3 block; outer ROLLBACK cũng đảm bảo dọn sạch.

Post-rollback verification (kiểm ngoài transaction, chạy sau khi apply thực):
- `classes` không tăng row test.
- `class_memberships` không tăng.
- `auth.users` với email `@example.local` = 0.
- `audit_logs` không có row test.
- `pg_proc` không có function `_h3_audit_fault`.
- `pg_trigger` không có trigger `_h3_audit_fault_trg`.

## Không làm trong S2B1

- Không apply migration 005 lên Supabase cho tới khi Codex duyệt.
- Không viết UI (S2B2 sẽ làm).
- Không tạo tài khoản Auth thật.
- Không dùng service_role write làm đường ghi thường xuyên.
- Không sửa migration 001-004.
