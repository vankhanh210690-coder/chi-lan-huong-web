# S2C2 — Integration test runtime results (vòng 4)

**Ngày chạy:** 2026-09-26.
**Project Supabase dev:** `uumqymwawytbfmiryqeo` (chi-lan-huong-web-dev).
**Sprint trước:** S2C2 vòng 3 (ZIP v3 SHA-256 `7b8b6c97…c37f`).
**Runner:** Composio `SUPABASE_BETA_RUN_SQL_QUERY` + `SUPABASE_RUN_READ_ONLY_QUERY`, dưới Node 24.21.0.
**Kết quả tổng:** **TOTAL=57 · PASS=57 · FAIL=0 · DEFERRED=0**. Rollback sạch 100%. Migration 001-006 SHA không đổi.

## 1. Trạng thái Supabase dev trước apply

- Project ref khớp: `uumqymwawytbfmiryqeo`.
- DB service ACTIVE_HEALTHY (auth, rest, storage cũng healthy; realtime UNHEALTHY nhưng không liên quan).
- Migration 001-006 objects: 7/7 bảng có mặt (`profiles`, `audit_logs`, `classes`, `class_memberships`, `lessons`, `lesson_class_permissions`, `lesson_user_permissions`), 16/16 function pre-007 có mặt.
- Migration 007 chưa apply: 0/13 function (5 helper + 8 RPC) hiện diện.
- 0 row ở tất cả 8 bảng liên quan (S2C1 vòng 4 rollback sạch).
- SUPABASE_LIST_MIGRATION_HISTORY trả về `details=[]` — S2C1 vòng 4 apply qua SQL trực tiếp (không dùng CLI migration flow), consistent với vòng 4 S2C2 apply cùng đường.

## 2. Apply migration 007

- File: `supabase/migrations/20260924120000_lesson_management_rpcs.sql`.
- SHA-256: `d0d83e5321b835eba26fdd451653834a2f1c87bbd4f14d3dc24018810ad80f88`.
- Kích thước: 45,631 byte.
- Payload: JSON `{ref, query}` (43,926 char query, tiếng Việt UTF-8 giữ nguyên).
- Composio response: `successful: true`, `command: "CREATE OR"`, `rows_affected: 0` (DDL không đếm row).
- Không sửa migration trong lúc apply. Không apply lại migration 001-006. Không `db reset`. Không drop schema. Không dùng `--force`.

Verify catalog post-apply:

| Function | Args | Return | Security | Volatility | Grants (client) |
|---|---|---|---|---|---|
| `_require_active_lesson_manager` | `()` | void | DEFINER | stable | — |
| `_require_lesson_owner_or_admin` | `(uuid)` | void | DEFINER | stable | — |
| `_require_teacher_class_scope` | `(uuid)` | void | DEFINER | stable | — |
| `_require_teacher_student_scope` | `(uuid)` | void | DEFINER | stable | — |
| **`_validate_lesson_source_url`** | `(text)` | text | **INVOKER** | **immutable** | — |
| `create_lesson` | `(text × 7, int, text, boolean)` | uuid | DEFINER | volatile | `authenticated: EXECUTE` |
| `update_lesson` | `(uuid, timestamptz, jsonb)` | timestamptz | DEFINER | volatile | `authenticated: EXECUTE` |
| `archive_lesson` | `(uuid)` | uuid | DEFINER | volatile | `authenticated: EXECUTE` |
| `grant_lesson_to_class` | `(uuid, uuid)` | uuid | DEFINER | volatile | `authenticated: EXECUTE` |
| `revoke_lesson_from_class` | `(uuid, uuid)` | uuid | DEFINER | volatile | `authenticated: EXECUTE` |
| `grant_lesson_to_student` | `(uuid, uuid)` | uuid | DEFINER | volatile | `authenticated: EXECUTE` |
| `revoke_lesson_from_student` | `(uuid, uuid)` | uuid | DEFINER | volatile | `authenticated: EXECUTE` |
| `record_lesson_view` | `(uuid)` | `TABLE(...)` | DEFINER | volatile | `authenticated: EXECUTE` |

- 13/13 function có `search_path = public, pg_catalog`.
- Helper H1-H5: 0 grant cho PUBLIC/anon/authenticated (đúng thiết kế nội bộ).
- RPC R1-R8: 0 grant PUBLIC/anon, chỉ `authenticated: EXECUTE` (đúng thiết kế client-callable).
- Default privilege function-scope trong schema public không có anon/authenticated leak (2 entries hiện tại là supabase_admin/postgres default, đã có từ trước).
- Migration 001-006 pre-existing objects: 16/16 function + 7/7 bảng nguyên vẹn.

## 3. Fix test-harness (không đụng migration 007)

3 case FAIL lần chạy đầu do assumption sai về RLS trong harness — không phải bug migration:

| Case | Root cause | Fix |
|---|---|---|
| `T5_TEACHER_AUDIT_ACTOR` | Policy `audit_select_admin` chỉ cho admin SELECT `audit_logs` → teacher_1 không thấy row → EXISTS = false. | Chuyển `request.jwt.claim.sub` sang admin trước `SELECT EXISTS`, đổi lại về teacher_1 sau. |
| `X1_TEACHER_UPDATE_OTHERS` | Policies trên `lessons` chỉ cho creator/admin/enrolled student SELECT → teacher_3 đọc `updated_at` ra NULL → RPC raise `Thiếu lesson_id hoặc expected_updated_at` (22023) thay 42501. | Pre-fetch `v_ts := lessons.updated_at` khi còn admin, rồi mới switch sang teacher_3 để gọi `update_lesson(v_lesson_2, v_ts, ...)`. |
| `I4_STALE_EXPECTED_TS_CONFLICT` | Trigger `lessons_touch_updated_at` dùng `now()` = `transaction_timestamp()` (constant trong 1 tx). Hai lần UPDATE trong cùng tx nhận cùng `updated_at` → không mô phỏng stale qua đọc-lại-row được. | Truyền một `p_expected_updated_at` KNOWN không khớp (`now() - interval '1 hour'`) → RPC RAISE `lock_not_available` 55P03 ngay double-check. Kiểm đúng semantic optimistic lock ở tầng RPC (server không apply write khi expected lệch), không phụ thuộc trigger. |

Fix chỉ chạm `tests/s2c2-integration.sql`. Migration 007 SHA giữ nguyên `d0d83e53…d80f88`.

## 4. Kết quả 57 case canonical theo nhóm

Fail-closed 3-way (PASS/FAIL/DEFERRED) + canonical missing/extra check trong 1 transaction `BEGIN…ROLLBACK`. Response Composio: `successful: true`, `command: "BEGIN"` (last statement tag), không có RAISE — nghĩa là:
- `v_missing IS NULL`
- `v_extra IS NULL`
- `v_fail = 0`
- `v_defer = 0`
- `v_pass = v_expected_count = 57`

Bao phủ:

| Nhóm | Số case | Kết quả |
|---|---|---|
| A (Admin) | 7 | 7/7 PASS |
| T (Teacher trong scope) | 7 (thêm T7 vòng 2) | 7/7 PASS |
| X (Teacher ngoài scope / denial) | 7 (thêm X7 vòng 2) | 7/7 PASS |
| S (Student) | 6 | 6/6 PASS |
| AN (Anonymous / inactive) | 3 | 3/3 PASS |
| I (Integrity / race / audit / URL) | 20 (I1-I9 + I10-I13 vòng 2 + I14-I20 vòng 3) | 20/20 PASS |
| V (record_lesson_view) | 4 | 4/4 PASS |
| H (Helper grant + count) | 3 (5 helper + 8 RPC = 13) | 3/3 PASS |
| **TOTAL** | **57** | **57 PASS** |

### 4.1. URL validation runtime (I6 + I10-I20)

| Case | Input | Kỳ vọng | Runtime |
|---|---|---|---|
| I6 | `create_lesson(source_url='http://…')` | RAISE 23514 (helper) | ✅ |
| I10 | `update_lesson(patch={source_url:'http://…'})` | RAISE 23514 | ✅ |
| I11 | `update_lesson(patch={source_url:'javascript:…'})` | RAISE 23514 | ✅ |
| I12 | `create_lesson(source_url='https://user:pass@host/…')` | RAISE 23514 (userinfo) | ✅ |
| I13 | `create_lesson(source_url='   https://…   ')` | Trim → lưu URL không có khoảng trắng | ✅ |
| I14 | `create_lesson(source_url='https:///path/only')` | RAISE 23514 (authority rỗng) | ✅ |
| I15 | `create_lesson(source_url='https://?q=onlyquery')` | RAISE 23514 (authority rỗng) | ✅ |
| I16 | `create_lesson(source_url='https://#onlyfragment')` | RAISE 23514 (authority rỗng) | ✅ |
| I17 | `create_lesson(source_url=E'https://…/foo\bar')` | RAISE 23514 (backslash) | ✅ |
| I18 | `create_lesson(source_url=E'https://…/\tfoo')` | RAISE 23514 (control char) | ✅ |
| I19 | `create_lesson(source_url='//example.test/…')` | RAISE 23514 (không bắt đầu bằng https://) | ✅ |
| I20 | `create_lesson(source_url= 'https://…' \|\| repeat('a', 2100))` | RAISE 23514 (>2048) | ✅ |

### 4.2. Revoke sau mất scope (T6, T7, X6, X7)

| Case | Scenario | Kỳ vọng | Runtime |
|---|---|---|---|
| T6 | Admin `end_membership(student_a, class_1)` → teacher_1 revoke LUP mình đã cấp (granted_by=self) | PASS, `revoked_by=teacher_1` | ✅ |
| T7 | Admin `end_membership(teacher_1, class_1)` → teacher_1 revoke LCP mình đã cấp (granted_by=self) sau khi bị gỡ khỏi lớp | PASS, `revoked_by=teacher_1` | ✅ |
| X6 | teacher_3 revoke LUP do admin cấp cho student_b (out of scope + not grantor) | RAISE 42501 | ✅ |
| X7 | teacher_3 IS creator lesson_3 nhưng KHÔNG grantor + KHÔNG in-scope class_1, revoke LCP do admin cấp | RAISE 42501 (đi vào block OR-based mới của vòng 2) | ✅ |

### 4.3. Audit rollback (I9)

- I9 tạo trigger tạm `_i9_audit_fault_trg` RAISE `S2C2_I9_AUDIT_FAULT_INJECTED` (P0001) trên INSERT `audit_logs`.
- Gọi `create_lesson` → subtransaction rollback toàn bộ RPC (INSERT lesson + INSERT audit đều bị revert).
- Verify: `COUNT(*) FROM lessons` không tăng post-fault vs pre-fault.
- Runtime: ✅ PASS.

### 4.4. Chống spam + concurrency

- **V2 (anti-spam 60s window)** — Runtime ✅ PASS. Gọi `record_lesson_view` 2 lần liên tiếp cùng `(student_a, lesson)` → chỉ 1 audit row.
- **V3 (meta audit chỉ `source_type`)** — Runtime ✅ PASS. Meta `{"source_type": "external_link"}`, không URL/title/token/PII.
- **Advisory lock `pg_advisory_xact_lock` theo cặp `(actor, lesson)`** — **STATIC VERIFIED / RUNTIME CONCURRENCY DEFERRED**. Static test kiểm regex đã confirm lock TRƯỚC EXISTS-check + key kết hợp `v_uid::text || ':' || p_lesson_id::text` + xact scope + không session-level + không nuốt lỗi audit. Harness Composio chạy 1 transaction — không tách 2 session song song để test race thật. Cần harness hai psql session để verify runtime concurrency; hoãn tới khi Codex duyệt và cung cấp.

## 5. Cleanup fixture (pre/post rollback)

| Bảng | Trước test | Sau test (post ROLLBACK) | Δ |
|---|---|---|---|
| `public.profiles` | 0 | 0 | 0 |
| `auth.users` | 0 | 0 | 0 |
| `public.classes` | 0 | 0 | 0 |
| `public.class_memberships` | 0 | 0 | 0 |
| `public.lessons` | 0 | 0 | 0 |
| `public.lesson_class_permissions` | 0 | 0 | 0 |
| `public.lesson_user_permissions` | 0 | 0 | 0 |
| `public.audit_logs` | 0 | 0 | 0 |
| Trigger tạm `_i9_audit_fault_trg` | 0 | 0 | 0 |
| Function tạm `_i9_audit_fault` | 0 | 0 | 0 |
| Function migration 007 | 13 (sau apply) | 13 | 0 |

Rollback sạch tuyệt đối. Không xoá dữ liệu không thuộc fixture (không có gì để giữ vì bảng đã trống trước test). Migration 007 objects preserved.

## 6. Quality gates local

Chạy dưới Node 24.21.0 + pnpm 12.4.2:

| Gate | Command | Kết quả |
|---|---|---|
| Install | `pnpm install --frozen-lockfile` | ✅ Lockfile up to date |
| Format | `pnpm format:check` | ✅ All files use Prettier code style |
| Lint | `pnpm lint` | ✅ Không output |
| Typecheck | `pnpm typecheck` | ✅ Không output |
| Test | `pnpm test` | ✅ 36/36 file, 690/690 test PASS, 0 skipped |
| Build | `pnpm build` | ✅ Compiled |
| Git diff check | `git diff --check` | ✅ Không whitespace issue |

## 7. SHA-256 migration 001-007 (không đổi)

```
d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4  supabase/migrations/20260918140000_init_accounts.sql
3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b  supabase/migrations/20260919090000_lockdown_function_execute.sql
a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb  supabase/migrations/20260919120000_verify_app_function_defaults.sql
927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad  supabase/migrations/20260921090000_create_classes_and_memberships.sql
7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817  supabase/migrations/20260922080000_admin_class_rpcs.sql
77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d  supabase/migrations/20260923110000_create_lessons_and_permissions.sql
d0d83e5321b835eba26fdd451653834a2f1c87bbd4f14d3dc24018810ad80f88  supabase/migrations/20260924120000_lesson_management_rpcs.sql
```

## 8. Xác nhận không mở phạm vi

- ✅ CHƯA commit / push / deploy.
- ✅ CHƯA cấu hình domain / DNS / hosting.
- ✅ CHƯA tạo tài khoản / dữ liệu học viên thật.
- ✅ CHƯA bắt đầu S2C3 (UI bài giảng).
- ✅ HEAD vẫn `f40b726d2781ffb58da52044b4da0e27b9a8ff70`.
- ✅ Không sửa migration 001-006 (6 SHA verify không đổi).
- ✅ Không đụng project Supabase khác ngoài `uumqymwawytbfmiryqeo`.
- ✅ Không in access token / service-role key / connection string ra terminal/báo cáo.
- ✅ Không tự HTTP crawl URL / không tuyên bố URL an toàn tuyệt đối.
