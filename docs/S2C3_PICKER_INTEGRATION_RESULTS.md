# S2C3.5 Picker Platform — Integration Results (vòng 4 harness hardening)

**Ngày chạy:** 2026-10-01 (vòng 4 — Codex PASS migration/code/catalog, flag harness)
**Branch:** `feat/s2c3-picker-platform`
**Supabase dev project:** `uumqymwawytbfmiryqeo` (chi-lan-huong-web-dev)
**Migration 008 SHA (apply + runtime):** `ba2a92c581add6809fe9697b5f36c5e769cacd28aaec2b82526a9c5587815f69`
**Runner:** Supabase CLI 2.118.0 (`supabase db push --yes`) + Composio `SUPABASE_BETA_RUN_SQL_QUERY` cho integration (BEGIN...ROLLBACK) + `SUPABASE_RUN_READ_ONLY_QUERY` cho catalog verify.

## 1. Trạng thái migration ledger

**Trước apply:**
```
local                remote               time
20260918140000       20260918140000       2026-09-18 14:00:00
20260919090000       20260919090000       2026-09-19 09:00:00
20260919120000       20260919120000       2026-09-19 12:00:00
20260921090000       20260921090000       2026-09-21 09:00:00
20260922080000       20260922080000       2026-09-22 08:00:00
20260923110000       20260923110000       2026-09-23 11:00:00
20260924120000       20260924120000       2026-09-24 12:00:00
20261001120000       (empty — PENDING)    2026-10-01 12:00:00
```

**Sau apply (chỉ migration 008 push):**
```
20261001120000       20261001120000       2026-10-01 12:00:00
```

Local SHA migration 008 vẫn giữ `ba2a92c5…815f69` sau apply.

**Lệnh apply:** `~/.local/bin/supabase db push --yes` sau `--dry-run` xác nhận chỉ `20261001120000_lesson_candidate_search.sql` sẽ push. KHÔNG raw SQL, KHÔNG db reset, KHÔNG force.

## 2. Catalog verification sau apply

### 2.1. Function metadata (via pg_proc)

| Function | security_definer | provolatile | search_path | owner |
|---|---|---|---|---|
| `_escape_ilike_literal(text)` | `false` (INVOKER) | `i` (IMMUTABLE) | `public, pg_catalog` | `postgres` |
| `search_lesson_student_candidates(text, uuid, int4)` | `true` (DEFINER) | `s` (STABLE) | `public, pg_catalog` | `postgres` |

### 2.2. Function grants (proacl)

| Function | proacl |
|---|---|
| `_escape_ilike_literal` | `{postgres=X/postgres, service_role=X/postgres}` |
| `search_lesson_student_candidates` | `{postgres=X/postgres, service_role=X/postgres, authenticated=X/postgres}` |

**Phân tích:**
- Helper nội bộ `_escape_ilike_literal`: 0 grant cho `anon` / `authenticated` / `PUBLIC` ✅ (đúng yêu cầu Codex).
- RPC public `search_lesson_student_candidates`: `authenticated` có EXECUTE ✅. `anon`/`PUBLIC` KHÔNG có ✅.
- Owner `postgres` — role hợp lệ cho dự án Supabase (khớp owner migration 001-007).

## 3. Kết quả 24 integration case

**Chạy trong 1 transaction `BEGIN...ROLLBACK`. Composio response: `successful: true`, không RAISE.**

| Nhóm | Case | Mô tả | Kết quả |
|---|---|---|---|
| **A** | A1 | Admin + search='' + class_id=NULL → ≥ 8 student active, limit 20 | ✅ PASS |
| | A2 | Admin + search='Nguyễn' → chỉ 1 student match (unicode OK) | ✅ PASS |
| | A3 | Admin + p_class_id=class_a → chỉ 4 student active trong A | ✅ PASS |
| | A4 | Admin + p_class_id=class_archived → trả [] | ✅ PASS |
| | A5 | Admin thấy student orphan (chưa có class), class_ids=[], class_codes=[] | ✅ PASS |
| **T** | T1 | Teacher X + search='' → 4 student thuộc class A | ✅ PASS |
| | T2 | Teacher X + p_class_id=A → chỉ 4 student A | ✅ PASS |
| | T3 | Teacher teach A+B → student_6 DISTINCT, class_codes.length=2 | ✅ PASS |
| | T4 | Teacher X search 'Nguyễn' → 1 match | ✅ PASS |
| | T5 | Teacher X KHÔNG thấy student orphan | ✅ PASS |
| **X** | X1 | Student gọi RPC → RAISE 42501 insufficient_privilege | ✅ PASS |
| | X2 | Teacher không teach class nào → trả [] | ✅ PASS |
| | X3 | Teacher X + p_class_id=class_b (không teach) → RAISE 42501 | ✅ PASS |
| | X4 | Teacher inactive → RAISE 42501 | ✅ PASS |
| | X5 | Student inactive KHÔNG xuất hiện | ✅ PASS |
| | X6 | Membership inactive + class archived KHÔNG lọt scope | ✅ PASS |
| **I** | I1 | search chứa `\t` → RAISE 22023 (POSIX `[[:cntrl:]]`) | ✅ PASS |
| | I2 | search > 200 byte → RAISE 22023 (`octet_length > 200`) | ✅ PASS |
| | I3 | search='%' → escape, 0 match | ✅ PASS |
| | I4 | search='_' → escape, 0 match | ✅ PASS |
| **L** | L1 | limit=999 → clamp 50 | ✅ PASS |
| | L2 | limit=0 → clamp 1 | ✅ PASS |
| | L3 | limit=NULL → default 20 | ✅ PASS |
| **F** | F1 | Response TABLE đúng 4 cột (student_id, display_name, class_ids, class_codes) + order ổn định `display_name, student_id` | ✅ PASS |

**TOTAL = 24 / PASS = 24 / FAIL = 0 / DEFERRED = 0.**

### Codex vòng 4 harness hardening (migration 008 KHÔNG đổi)

**5 nhóm fix (không chạm migration 008 đã apply):**

1. **A5 strict assert:** thay `IS NULL` check bằng `SELECT INTO + ROW_COUNT + cardinality(class_ids)=0 + cardinality(class_codes)=0`. PASS chỉ khi chính xác 1 row + match_id = v_student_orphan + cả 2 array cardinality = 0.

2. **A1 marker-based:** search `'s2c3p'` → chính xác 9 fixture student (loại trừ dependency vào pre-count mơ hồ).

3. **X6 tách sub-assert:**
   - **X6a** (admin filter class_a): student_inactive_mem (mem inactive) không xuất hiện.
   - **X6b** (teacher scope + admin filter class_c archived): student_in_archived không xuất hiện trong CẢ 2 scope.
   - PASS chỉ khi X6a AND X6b.

4. **L1-L3 fixture:** INSERT 55 orphan student bổ sung với marker `'s2c3p-limit'`. Pool 55 > limit max 50 → L1 EXACT 50, L2 EXACT 1, L3 EXACT 20 (dùng `=` thay `≤`).

5. **Fail-closed hardening:**
   - `rec()` dùng INSERT ONLY (không UPSERT) + PRIMARY KEY trên test_id → trùng = unique_violation RAISE immediate.
   - Summary assert `v_total=24 AND v_unique=24 AND v_fail=0 AND v_defer=0 AND missing=NULL AND extra=NULL`. RAISE nếu bất kỳ deviation.

### Fix test-harness trong lúc viết (không đụng migration 008)

Trong quá trình viết integration SQL, em gặp 4 issue test-harness (KHÔNG phải bug migration):

1. **Trigger `tg_class_memberships_validate` chặn INSERT membership active cho profile inactive:**
   - Fix: INSERT memberships khi profile đang active; UPDATE profiles → inactive SAU đó (trigger không fire ở profiles).

2. **Check constraint `class_memberships_status_lifecycle` cấm INSERT thẳng `status='inactive'`:**
   - Fix: INSERT với `status='active'`, UPDATE sang `inactive` + `ended_at=now()` sau.

3. **Role `authenticated` trong block test không có INSERT grant lên `class_memberships` (RLS):**
   - Fix: `SET LOCAL role='postgres'` TRƯỚC ad-hoc INSERT T3; RESET sau.

4. **Role `authenticated` không SELECT được pg_proc/pg_class/pg_attribute (F1 shape check):**
   - Fix: thay bằng `row_to_json(r)` + `jsonb_object_keys` trên result thật của RPC (chạy với authenticated vì đã có EXECUTE).

**Migration 008 SHA KHÔNG đổi** qua các fix test-harness.

## 4. Rollback cleanliness

**Row count 8 bảng sau khi `ROLLBACK` script integration:**

| Bảng | Pre | Post | Delta |
|---|---|---|---|
| `auth.users` | 0 | 0 | 0 |
| `profiles` | 0 | 0 | 0 |
| `classes` | 0 | 0 | 0 |
| `class_memberships` | 0 | 0 | 0 |
| `lessons` | 0 | 0 | 0 |
| `lesson_class_permissions` | 0 | 0 | 0 |
| `lesson_user_permissions` | 0 | 0 | 0 |
| `audit_logs` | 0 | 0 | 0 |

**Fixture delta = 0 ở tất cả bảng.** Supabase dev là clean environment (0 row pre-apply) nên rollback hoàn toàn sạch.

### Function + ledger preserved sau rollback

- `_escape_ilike_literal(text)` ✅ vẫn tồn tại (INVOKER + IMMUTABLE).
- `search_lesson_student_candidates(text, uuid, int4)` ✅ vẫn tồn tại (DEFINER + STABLE).
- Migration ledger 001-008 ✅ nguyên vẹn.
- Không function/trigger/table tạm nào bị để lại (temp table `_test_results` + `_pre_counts` tự drop khi ROLLBACK).

## 5. Deferred items

| Hạng mục | Trạng thái |
|---|---|
| UI picker components (dropdown + search box) | ⏸ Phiên UI tiếp |
| Email/phone enrich cho admin dashboard | ⏸ Nếu cần, RPC riêng |
| Pagination student picker | ⏸ Hiện limit 50 đủ cho UX picker |
| Apply lên staging / production | ⏸ Chờ Codex nghiệm thu + task riêng |
