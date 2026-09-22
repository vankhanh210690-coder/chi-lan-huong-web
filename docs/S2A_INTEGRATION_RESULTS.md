# S2A — Kết quả integration test (Codex S2A vòng 4)

**Project:** `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`), region `ap-northeast-1`
**Runner:** `SUPABASE_BETA_RUN_SQL_QUERY` — 1 transaction `BEGIN ... ROLLBACK`.
**File test:** `tests/s2a-integration.sql`
**Ngày chạy:** 2026-09-21 (vòng 4)

## Migration đã apply

| File | SHA-256 | Trạng thái |
|---|---|---|
| `20260918140000_init_accounts.sql` (001) | `d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4` | Nguyên vẹn |
| `20260919090000_lockdown_function_execute.sql` (002) | `3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b` | Nguyên vẹn |
| `20260919120000_verify_app_function_defaults.sql` (003) | `a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb` | Nguyên vẹn |
| `20260921090000_create_classes_and_memberships.sql` (004) | `927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad` | Đã apply vòng 3 — KHÔNG apply lại ở vòng 4 |

## Cơ chế fail-closed (Codex vòng 4 — mục 1)

`tests/s2a-integration.sql` ghi kết quả vào `_test_results` với cột `status TEXT CHECK IN ('PASS','FAIL','DEFERRED')`. Sau khi chạy hết case, khối cuối:

```sql
IF v_fail_cnt > 0 THEN
    RAISE EXCEPTION 'S2A integration FAILED (% FAIL / % PASS / % DEFERRED): ...';
END IF;
```

Nếu có bất kỳ FAIL nào, runner **thực sự lỗi** — Supabase HTTP API trả `successful: false` + error message chứa danh sách FAIL. Ứng xử rollback:

- **Không có FAIL:** script chạy tới `ROLLBACK` cuối file.
- **Có FAIL:** `RAISE EXCEPTION` đưa transaction vào trạng thái aborted; SQL runner/API kết thúc truy vấn với lỗi. Câu lệnh `ROLLBACK` sau `RAISE EXCEPTION` **không** được thực thi trực tiếp; transaction chưa commit được rollback khi request/connection kết thúc.

Kết quả thử nghiệm đã xác nhận **cả hai trường hợp đều không làm rò rỉ fixture** (bằng chứng dưới).

Trạng thái 3-way: `PASS` / `FAIL` / `DEFERRED`. DEFERRED không làm runner fail nhưng được đếm và hiển thị riêng.

## Bằng chứng fail-closed (chạy có kiểm soát)

Chèn 1 case `pg_temp.fail('C99-injected', 'FAIL nhân tạo …')` **tạm thời qua Python** (không lưu vào source), chạy lại runner. Kết quả:

```
successful: False
error: SQL query failed with status 400: Failed to run sql query:
ERROR:  P0001: S2A integration FAILED (1 FAIL / 48 PASS / 1 DEFERRED):
C99-injected — FAIL nhân tạo để chứng minh runner throw
CONTEXT:  PL/pgSQL function inline_code_block line 22 at RAISE
```

Xác nhận:
- Runner báo lỗi thực sự (`successful=False`).
- Danh sách FAIL được liệt kê nguyên văn trong exception.
- File `tests/s2a-integration.sql` **không** bị thay đổi (SHA của file gốc không đổi; bản inject chỉ tồn tại trong buffer Python, không ghi ra source).
- Rollback vẫn sạch tuyệt đối (kiểm sau đó: `classes=0, memberships=0, fixture_users=0`).

## Tổng kết vòng 4 (bản chạy chính thức, không inject)

**PASS: 48 | FAIL: 0 | DEFERRED: 1** tại thời điểm S2A vòng 4 chạy (2026-09-21).

- **C16** — Lịch sử: tại S2A vòng 4 case này ở trạng thái `DEFERRED` với note "audit qua RPC admin chưa có (S2B) — không tính PASS".
- **Cập nhật sau S2B1 vòng 4 (2026-09-22):** Migration 005 apply, `tests/s2b1-integration.sql` chạy với I1 PASS (RPC `create_class` ghi `class.create` audit đúng `actor_id`) + I2 PASS (RPC `assign_teacher` ghi `membership.assign_teacher` audit đúng `actor_id`) + H3 PASS (fault injection chứng minh audit fail → RPC rollback nghiệp vụ, exception có SQLSTATE=P0001 + marker `S2B1_H3_AUDIT_FAULT_INJECTED`). **C16 được xác minh hoàn tất và chuyển sang `PASS`** — dẫn chiếu `docs/S2B1_INTEGRATION_RESULTS.md` mục "Chi tiết I1/I2/I3". Không sửa hoặc che lịch sử; giữ nguyên ghi chú DEFERRED tại thời điểm S2A vòng 4.
- `RAISE NOTICE` cuối in: `S2A integration summary: PASS=48, FAIL=0, DEFERRED=1` (kết quả runtime tại vòng S2A; không tự cập nhật khi rerun).
- Không có FAIL → assertion cuối không RAISE → runner thành công.

## Đính chính mô tả C1 và C40 (Codex vòng 4 — mục 3)

Các case dùng INSERT/UPDATE trực tiếp qua **trusted database writer (postgres)** chỉ chứng minh trigger/constraint chấp nhận. KHÔNG chứng minh phiên đăng nhập Admin có quyền — điều đó thuộc S2B (RPC admin có kiểm quyền qua `is_current_user_admin()` + audit qua `log_audit()`).

Các case bị đính chính:

- **C1:** *Trigger + constraint chấp nhận lớp có `created_by` là admin đang hoạt động, khi thao tác được thực hiện qua trusted database writer.* KHÔNG kiểm quyền phiên đăng nhập Admin A.
- **C40:** *Trusted database writer vẫn UPDATE được lớp sau khi người tạo lớp bị khoá; trigger UPDATE không phụ thuộc trạng thái hiện tại của người tạo cũ.* KHÔNG kiểm quyền phiên đăng nhập Admin B.

Các case dùng `SET LOCAL role authenticated + set_config('request.jwt.claim.sub', ...)` (C6-C13, C17) vẫn kiểm quyền của phiên đăng nhập thật, với verify `auth.uid()` khớp fixture trước khi assert.

## Verify sau khi apply (không thay đổi từ vòng 3)

| Kiểm tra | Kết quả |
|---|---|
| Bảng `public.classes` + `public.class_memberships` tồn tại | ✅ |
| 5 function mới, `prosecdef=true` + `proconfig=[search_path=public, pg_catalog]` | ✅ |
| 5 trigger đầy đủ | ✅ |
| 8 index | ✅ |
| 6 policy SELECT | ✅ |
| RLS `ENABLE + FORCE` cả 2 bảng | ✅ |
| Grant: `authenticated SELECT`, anon nothing, không INSERT/UPDATE/DELETE cho authenticated | ✅ |
| Owner tables + function = `postgres` (khớp S1) | ✅ |
| Default ACL không lộ EXECUTE cho PUBLIC/anon/authenticated (migration 003 vẫn hiệu lực) | ✅ |

## Kết quả 49 case (bản chạy chính thức)

### Nhóm A — 18 case gốc S2A vòng 1

| ID | Status | Ghi chú |
|---|---|---|
| C1 | ✅ PASS | trigger+constraint chấp nhận lớp có created_by=admin active (trusted writer) |
| C2 | ✅ PASS | Teacher T1 thêm vào LOP-A |
| C3 | ✅ PASS | Student S1 thêm vào LOP-A |
| C4 | ✅ PASS | check_violation membership_role/profile.role |
| C5 | ✅ PASS | check_violation profile bị khoá |
| C6 | ✅ PASS | T1 thấy LOP-A (auth.uid() verify T1) |
| C7 | ✅ PASS | T1 không thấy LOP-B |
| C8 | ✅ PASS | S1 thấy LOP-A |
| C9 | ✅ PASS | S1 không thấy LOP-B |
| C10 | ✅ PASS | S1 chỉ xem membership own |
| C11 | ✅ PASS | anon permission denied |
| C12 | ✅ PASS | T1 không INSERT được |
| C13 | ✅ PASS | authenticated không DELETE |
| C14 | ✅ PASS | Archive lớp giữ lịch sử |
| C15 | ✅ PASS | Kết thúc membership giữ lịch sử |
| **C16** | ✅ **PASS** (sau S2B1 vòng 4) | Lịch sử: DEFERRED tại S2A vòng 4. Chuyển PASS sau khi S2B1 vòng 4 xác minh RPC class + RPC membership ghi audit trong cùng transaction + audit fail → rollback. Xem `docs/S2B1_INTEGRATION_RESULTS.md` mục "Chi tiết I1/I2/I3". |
| C17 | ✅ PASS | RLS không recursion |
| C18 | ✅ PASS | privilege matrix OK |

### Nhóm B1 — Chuẩn hoá code/name (C19-C25): 7 PASS

C19 ABC OK · C20 unique CI · C21 btrim reject · C22 empty reject · C23 all-space reject · C24 name leading space reject · C25 khoảng trắng giữa OK.

### Nhóm B2 — Lifecycle status ↔ ended_at (C26-C33): 8 PASS

C26 active+NULL · C27 active+non-null reject · C28 inactive+NULL reject · C29 inactive+ended OK · C30 ended<joined reject · C31 kích hoạt thiếu clear · C32 kích hoạt đúng cách · C33 partial unique chặn.

### Nhóm B3 — tg_validate_admin_creator (C34-C42): 9 PASS

C34 admin active OK · C35 teacher reject · C36 student reject · C37 admin locked reject · C38 UUID không tồn tại · C39 UPDATE created_by classes immutable · C40 trusted writer vẫn UPDATE được lớp khi creator bị khoá · C41 teacher created_by membership reject · C42 UPDATE created_by membership immutable.

### Nhóm B4 — Function owner + default privilege (C43-C49): 7 PASS

C43 5 function cùng owner với S1 · C44 không supabase_admin · C45 PUBLIC no EXECUTE · C46 anon no EXECUTE · C47 authenticated EXECUTE 3 helper · C48 authenticated không EXECUTE trigger · C49 default ACL app owner không lộ.

## Rollback verification (bản chạy chính thức + bản inject)

Sau `ROLLBACK` cuối `s2a-integration.sql`:

```
SELECT count(*) FROM public.classes;                                     -- 0
SELECT count(*) FROM public.class_memberships;                           -- 0
SELECT count(*) FROM auth.users WHERE email LIKE '%@example.local';      -- 0
```

Cả bản chạy chính thức lẫn bản inject FAIL đều trả 0 — **không leak fixture**. Migration 004 schema vẫn còn.

## Ghi chú vận hành: migration history baseline (Codex vòng 4)

Supabase dev hiện KHÔNG dùng bảng `supabase_migrations.schema_migrations`. Migration 001-004 đã được apply trực tiếp qua SQL runner (không qua Supabase CLI/`db push`).

**Bắt buộc phải giải quyết trước production/pilot:**

1. Trước khi dùng `supabase db push` hoặc triển khai môi trường mới, phải thực hiện bước baseline / repair migration history có kiểm soát:
   - Tạo bảng `supabase_migrations.schema_migrations` (do Supabase CLI tự tạo lần đầu).
   - Chèn 4 record ứng với 4 migration đã apply (version + name + statements hash) — đây là "baseline" để CLI biết migration nào đã chạy.
   - **Không được để CLI apply lại 001-004** — sẽ conflict với schema đã tồn tại.
2. Không giả định CLI đã biết các migration này.
3. Không tự tạo bảng migration history trong S2A — Codex mục 4 dặn rõ.
4. Không thay đổi migration 004 tại S2A.

Việc này sẽ do sprint triển khai production xử lý riêng, có kiểm soát.

## Giới hạn còn lại

- **C16** đã chuyển từ DEFERRED → **PASS** ở S2B1 vòng 4 (2026-09-22) — xem `docs/S2B1_INTEGRATION_RESULTS.md`. Lịch sử DEFERRED tại thời điểm S2A vòng 4 vẫn được giữ ở trên.
- 6 RPC admin ghi qua `log_audit()` cho lớp/membership đã có ở **migration 005 (S2B1)** — SHA `7647f33c…6817`, apply dev 2026-09-22.
- Chưa test trên PostgREST HTTP endpoint (chỉ SQL direct). RLS + GRANT là nguồn thực thi cuối, đủ cho lớp DB.
- Chưa baseline migration history trên `supabase_migrations.schema_migrations` — chờ sprint triển khai production/pilot.
