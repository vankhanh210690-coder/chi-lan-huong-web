# S2B1 — Kết quả integration test (Codex S2B1 vòng 4)

**Project:** `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`), region `ap-northeast-1`, status `ACTIVE_HEALTHY`.
**Runner:** `SUPABASE_BETA_RUN_SQL_QUERY` — 1 transaction `BEGIN ... ROLLBACK`.
**File test:** `tests/s2b1-integration.sql`
**Ngày chạy:** 2026-09-22 (vòng 4).

## Migration đã apply

| File | SHA-256 | Trạng thái |
|---|---|---|
| 001 | `d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4` | Nguyên vẹn |
| 002 | `3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b` | Nguyên vẹn |
| 003 | `a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb` | Nguyên vẹn |
| 004 | `927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad` | Nguyên vẹn |
| 005 | `7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817` | **Đã apply vòng 4** |

## Preflight (trước apply)

| Kiểm | Kết quả |
|---|---|
| Project `chi-lan-huong-web-dev` (`uumqymwawytbfmiryqeo`) `ACTIVE_HEALTHY` | ✅ |
| 2 bảng S2A (`classes`, `class_memberships`) tồn tại | ✅ |
| 6 RPC S2B1 + `_require_admin` chưa tồn tại | ✅ (`s2b1_funcs_existing = 0`) |
| Không có `_h3_audit_fault` / `_h3_audit_fault_trg` sót | ✅ |
| Số classes / memberships / audit_logs / fixture users = 0 | ✅ |

## Apply migration 005

Apply nguyên vẹn `supabase/migrations/20260922080000_admin_class_rpcs.sql` (23.565 bytes) một lần. Không dùng `supabase db push`. Response Supabase: `successful: true`, command `CREATE OR`.

## Catalog verification (sau apply)

7 function xuất hiện đúng thiết kế:

| Function | Owner | SECURITY DEFINER | `search_path` | PUBLIC EXECUTE | anon EXECUTE | authenticated EXECUTE |
|---|---|---|---|---|---|---|
| `create_class` | postgres | ✅ | `public, pg_catalog` | ✅ FALSE | ✅ FALSE | ✅ TRUE |
| `update_class` | postgres | ✅ | `public, pg_catalog` | ✅ FALSE | ✅ FALSE | ✅ TRUE |
| `archive_class` | postgres | ✅ | `public, pg_catalog` | ✅ FALSE | ✅ FALSE | ✅ TRUE |
| `assign_teacher` | postgres | ✅ | `public, pg_catalog` | ✅ FALSE | ✅ FALSE | ✅ TRUE |
| `add_student` | postgres | ✅ | `public, pg_catalog` | ✅ FALSE | ✅ FALSE | ✅ TRUE |
| `end_membership` | postgres | ✅ | `public, pg_catalog` | ✅ FALSE | ✅ FALSE | ✅ TRUE |
| `_require_admin` | postgres | ✅ | `public, pg_catalog` | ✅ FALSE | ✅ FALSE | ✅ FALSE |

`log_audit` và 5 trigger function (`tg_*`): authenticated FALSE, anon FALSE ✅.

Default ACL của owner postgres không cấp EXECUTE cho PUBLIC/anon/authenticated → migration 003 vẫn hiệu lực (verified qua H9).

## Kết quả integration test

**PASS: 55 | FAIL: 0 | DEFERRED: 0** trên 55 case (A1–I3).

### Chi tiết H1/H2/H3 (Codex vòng 3-4 mục I-III)

| ID | Status | Ghi chú |
|---|---|---|
| **H1** | ✅ PASS | 25 audit fixture, meta không chứa PII (password/token/service.role/full_name/email/mfa_enrolled). Filter `created_at >= _test_epoch.started_at` với `transaction_timestamp()` đảm bảo chỉ quét audit của lần test. |
| **H2** | ✅ PASS | 25 audit fixture, all `actor_id = admin_a` (kiểm bằng `IS DISTINCT FROM`, bắt cả NULL). |
| **H3** | ✅ PASS | **Exception đúng nguồn** — `SQLSTATE = 'P0001'` + `SQLERRM` chứa marker `S2B1_H3_AUDIT_FAULT_INJECTED`; class `LOP-H3` không tồn tại; audit không tăng; function `_h3_audit_fault` không còn (`pg_proc`); trigger `_h3_audit_fault_trg` không còn (`pg_trigger`, `NOT tgisinternal`). |

### Chi tiết I1/I2/I3

| ID | Status | Ghi chú |
|---|---|---|
| **I1** | ✅ PASS | 7 audit `class.create` với actor_id = admin_a. |
| **I2** | ✅ PASS | 2 audit `membership.assign_teacher` với actor_id = admin_a. |
| **I3** | ✅ PASS | I1 + I2 + H3 đều PASS → **đủ điều kiện chuyển C16(S2A) từ DEFERRED sang PASS**. |

### Tất cả 55 case

Xem `tests/s2b1-integration.sql` cho toàn bộ query test; kết quả PASS cho mỗi case ghi trong bảng dưới (rút gọn).

**Nhóm A — Quyền truy cập RPC (8 case):** A1-A8 PASS. Admin active tạo lớp, `created_by=auth.uid()`, audit đúng. Student/teacher/anonymous/admin locked đều bị từ chối `insufficient_privilege`.

**Nhóm B — create_class (5 case):** B1-B5 PASS. Trùng code CI raise, btrim OK, end<start raise, description>2000 raise, signature không có actor_id/created_by.

**Nhóm C — update_class (10 case):** C1-C10 PASS. Update name + audit, target không tồn tại raise + không audit, clear NULL với description/start_date/end_date, giữ nguyên khi không truyền key, key ngoài whitelist raise, name=null raise, patch rỗng no-op, end<start sau update raise.

**Nhóm D — archive_class (4 case):** D1-D4 PASS. Archive + audit, membership không mất, idempotent (đã archived → no-op không audit), không tồn tại raise.

**Nhóm E — assign_teacher (6 case):** E1-E6 PASS. Assign OK + audit, student làm teacher raise, teacher locked raise, lớp archived raise, trùng active raise, không tồn tại raise.

**Nhóm F — add_student (6 case):** F1-F6 PASS. Add OK + audit, teacher làm student raise, student locked raise, lớp archived raise, trùng raise, signature không nhận role.

**Nhóm G — end_membership (4 case):** G1-G4 PASS. End + audit meta đủ class_id/user_id/membership_role, idempotent, không tồn tại raise, không hard-delete.

**Nhóm H — Bảo mật + privilege (9 case):** H1-H9 PASS. Audit meta không PII, actor đúng, fault injection có marker, PUBLIC/anon không EXECUTE, authenticated đúng 6 RPC, trigger + log_audit không grant, owner postgres, default ACL sạch.

**Nhóm I — Điều kiện chuyển C16 (3 case):** I1-I3 PASS.

## Post-rollback verification

Sau `ROLLBACK` cuối script:

```
public.classes                                        : 0
public.class_memberships                              : 0
public.audit_logs                                     : 0
auth.users WHERE email LIKE '%@example.local'         : 0
pg_proc _h3_audit_fault                               : 0
pg_trigger _h3_audit_fault_trg (NOT tgisinternal)     : 0
6 RPC + _require_admin (migration 005)                : 7 ✅ vẫn tồn tại
```

**Không leak fixture** — cả fixture nghiệp vụ lẫn H3 trigger/function fixture. Schema migration 005 (7 function production) vẫn nguyên.

## Điều kiện chuyển C16(S2A) sang PASS

I1 + I2 + H3 đều PASS trong lần chạy này. **Đủ điều kiện chuyển C16 của S2A vòng 4 từ `DEFERRED` sang `PASS`.** Cập nhật `docs/S2A_INTEGRATION_RESULTS.md` (kèm dẫn chiếu) sau runtime này.

## Không làm

- Không commit, không push, không deploy.
- Không làm UI S2B2.
- Không chuyển S2C.
- Không cấu hình domain/DNS/hosting.
- Không đụng project khác.
