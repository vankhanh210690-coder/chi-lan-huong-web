# S2C3.10 vòng 6 — Ledger repair + apply migration 010 plan

**Trạng thái:** CHUẨN BỊ XONG — CHƯA THỰC HIỆN. Thực hiện SAU khi QA v6 PASS.
**Project dev:** `uumqymwawytbfmiryqeo` (chi-lan-huong-web-dev)

Theo brief vòng 6:
> "Trong lượt chuẩn bị này chưa repair ledger, chưa apply 010, chưa chạy harness
> cloud. Sau QA đạt, thực hiện đúng thứ tự: repair ledger → verify → apply 010
> → verify ACL → chạy đủ 33 case → xác minh cleanup bằng kết nối mới."

---

## 1. Vấn đề hiện tại (từ DB integration vòng 5)

Ledger entry cho migration 009 bị lệch so với file timestamp:

| Thuộc tính | File (local) | Remote ledger |
| :--- | :--- | :--- |
| version | `20261013120000` | `20261015065446` ⚠️ |
| name | `20261013120000_learning_resources_catalog` | `20261013120000_learning_resources_catalog` ✓ |

Nguyên nhân: `SUPABASE_APPLY_A_MIGRATION` API tự gán timestamp hiện tại (không giữ file timestamp). Khác với `supabase db push` file-based.

Hậu quả: khi `supabase db push` chạy lại từ CLI, nó sẽ không nhận ra `20261013120000` đã apply (vì ledger ghi khác version) → sẽ cố re-apply migration 009.

---

## 2. Pre-repair verification (BẮT BUỘC)

Trước khi chạy repair, verify SQL body + object + migration local khớp với ledger entry hiện tại:

```bash
# 2.1 Lưu bản sao entry ledger hiện tại
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT version, name, inserted_at FROM supabase_migrations.schema_migrations ORDER BY version;"
}' > /tmp/ledger-before-repair.json

# 2.2 Verify SHA file 009 chưa đổi
shasum -a 256 supabase/migrations/20261013120000_learning_resources_catalog.sql
# Expect: af6a5a7c0e40731dc9dc6695785fdb1a8c480fe26a800e8e394bd89d25f36ecf

# 2.3 Verify object thực tế match migration 009 body
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT
    (SELECT COUNT(*) FROM pg_type WHERE typname IN (''resource_audience'', ''resource_category_group'', ''resource_variant_language'')) AS enums,
    (SELECT COUNT(*) FROM pg_tables WHERE schemaname=''public'' AND tablename IN (''learning_resources'', ''learning_resource_variants'')) AS tables,
    (SELECT COUNT(*) FROM pg_policy WHERE polrelid IN (''public.learning_resources''::regclass, ''public.learning_resource_variants''::regclass)) AS policies,
    (SELECT COUNT(*) FROM pg_trigger WHERE tgrelid = ''public.learning_resources''::regclass AND tgname = ''learning_resources_set_updated_at'') AS trigger_updated_at;"
}'
# Expect: enums=3, tables=2, policies=4, trigger_updated_at=1
```

**Stop condition:** nếu SHA lệch, enum/table/policy/trigger count không khớp → DỪNG, không repair. Báo discrepancy để Codex quyết.

---

## 3. Ledger repair qua Supabase CLI

**Nguyên tắc:** metadata-only fix. KHÔNG rollback schema, KHÔNG re-run migration 009, KHÔNG INSERT/UPDATE/DELETE trực tiếp vào `supabase_migrations.schema_migrations`.

```bash
# Login + link project (chỉ chạy lần đầu — token lưu secure, KHÔNG log)
supabase login
supabase link --project-ref uumqymwawytbfmiryqeo

# 3.1 Mark wrong version (API-assigned timestamp) as reverted — metadata only.
# Hành động: cập nhật trạng thái của entry `20261015065446` thành reverted;
# KHÔNG chạy DDL nào, KHÔNG rollback bất kỳ object nào trong schema.
supabase migration repair --project-ref uumqymwawytbfmiryqeo \
    --status reverted 20261015065446

# 3.2 Mark correct version (file timestamp) as applied — metadata only.
# Hành động: thêm entry `20261013120000` với trạng thái applied; KHÔNG chạy
# body SQL (schema đã có từ apply trước); KHÔNG touch bảng catalog nào.
supabase migration repair --project-ref uumqymwawytbfmiryqeo \
    --status applied 20261013120000
```

**Verify sau repair:**

```bash
# 3.3 Confirm ledger
supabase migration list --project-ref uumqymwawytbfmiryqeo
# Expect: 9 rows với version 20261013120000 (applied) + KHÔNG có 20261015065446
```

Hoặc qua Composio:

```bash
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;"
}'
```

**Expected result:**

| version | name |
| :--- | :--- |
| 20260918140000 | init_accounts |
| 20260919090000 | lockdown_function_execute |
| 20260919120000 | verify_app_function_defaults |
| 20260921090000 | create_classes_and_memberships |
| 20260922080000 | admin_class_rpcs |
| 20260923110000 | create_lessons_and_permissions |
| 20260924120000 | lesson_management_rpcs |
| 20261001120000 | lesson_candidate_search |
| **20261013120000** | **20261013120000_learning_resources_catalog** (via repair) |

**Stop condition:** nếu ledger không chứa `20261013120000` sau repair HOẶC vẫn có `20261015065446` → DỪNG, báo. KHÔNG tự insert/update ledger.

---

## 4. Apply migration 010 — dry-run plan

Sau khi ledger repair xong, `supabase db push --dry-run` sẽ chỉ hiển thị migration 010 cần apply (001-009 đã có trong ledger).

```bash
# 4.1 Dry-run — HIỂN THỊ các migration sẽ apply, KHÔNG thực thi
supabase db push --project-ref uumqymwawytbfmiryqeo --dry-run

# Expected output:
#   Pending migration: 20261016090000_catalog_grants_hardening
#   Would apply 1 migration.
```

**Stop condition (CRITICAL):**
- Nếu dry-run định chạy lại 001-009 → DỪNG + báo. KHÔNG proceed.
- Nếu dry-run định chạy migration ngoài scope (ví dụ migration 010 có DDL schema change bất ngờ) → DỪNG + báo.
- Nếu dry-run output chứa bất kỳ migration nào khác ngoài `20261016090000_catalog_grants_hardening` → DỪNG + báo.

```bash
# 4.2 Nếu dry-run PASS (chỉ apply 1 migration = 010):
supabase db push --project-ref uumqymwawytbfmiryqeo

# Hoặc dùng Composio để giữ consistency với vòng 5:
MIG010_SQL=$(cat supabase/migrations/20261016090000_catalog_grants_hardening.sql)
composio execute SUPABASE_APPLY_A_MIGRATION -d @<(jq -n --arg ref uumqymwawytbfmiryqeo \
  --arg name "20261016090000_catalog_grants_hardening" \
  --arg query "$MIG010_SQL" '{ref:$ref, name:$name, query:$query}')
```

**Note:** nếu dùng `SUPABASE_APPLY_A_MIGRATION`, version lại bị API-assigned (lệch file timestamp). Nếu Codex muốn giữ file timestamp cho mig 010, DÙNG `supabase db push` sau khi ledger 009 đã repair; CLI sẽ dùng file timestamp.

Khuyến nghị: **Dùng `supabase db push`** cho mig 010 để tránh lặp lại lỗi lệch ledger của vòng 5.

---

## 5. Verify ACL effective sau apply 010

```bash
ACL_SQL=$(cat tests/s2c3-library-acl-hardening.sql)
composio execute SUPABASE_BETA_RUN_SQL_QUERY -d @<(jq -n --arg ref uumqymwawytbfmiryqeo \
  --arg query "$ACL_SQL" --argjson ro false '{ref:$ref, query:$query, read_only:$ro}')

# Expected NOTICE output:
#   === S2C3.10 ACL hardening check summary ===
#   TOTAL=10 PASS=10 FAIL=0
#   All 10 ACL assertions PASS — migration 010 grants hardening hiệu lực.
```

10 ACL case (ACL1-ACL10) báo riêng với 33 case nghiệp vụ harness.

**Stop condition:** nếu bất kỳ ACL fail → DỪNG, không chạy 33-case harness; báo tức thì.

---

## 6. Run harness 33-case (chỉ chạy khi ACL PASS)

```bash
HARNESS_SQL=$(cat tests/s2c3-library-integration.sql)
composio execute SUPABASE_BETA_RUN_SQL_QUERY -d @<(jq -n --arg ref uumqymwawytbfmiryqeo \
  --arg query "$HARNESS_SQL" --argjson ro false '{ref:$ref, query:$query, read_only:$ro}')

# Expected NOTICE:
#   === S2C3.10 Library Catalog Integration Summary (vòng 4) ===
#   TOTAL=33 UNIQUE=33 PASS=33 FAIL=0 DEFERRED=0
#   Missing: (none)  Extra (none)
```

**Note về W1-W6 (write denial):** sau mig 010 apply, `authenticated` KHÔNG còn INSERT/UPDATE/DELETE grant. W1-W6 vẫn expect SQLSTATE 42501 (`insufficient_privilege`) — bây giờ raise ở GRANT layer thay vì RLS layer. SQLSTATE giống nhau → test vẫn PASS; nhưng raison d'être defense bây giờ ĐÚNG như intent "mutations only via RPC SECURITY DEFINER".

---

## 7. Cleanup verify via new connection

```bash
# 7.1 Fixture namespace rolled back
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT
    (SELECT COUNT(*) FROM auth.users WHERE id::text LIKE ''caaa0909-0909-4909-aaaa-00000000e0%'') AS fixture_auth,
    (SELECT COUNT(*) FROM public.profiles WHERE id::text LIKE ''caaa0909-0909-4909-aaaa-00000000e0%'') AS fixture_prof,
    (SELECT COUNT(*) FROM public.learning_resources) AS lr_total,
    (SELECT COUNT(*) FROM public.learning_resource_variants) AS lrv_total;"
}'
# Expect: all 0

# 7.2 Baseline S2C3.9 preserved
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT ''auth.users'' tbl, (SELECT COUNT(*) FROM auth.users) n UNION ALL
            SELECT ''profiles'', (SELECT COUNT(*) FROM public.profiles) UNION ALL
            SELECT ''lessons'', (SELECT COUNT(*) FROM public.lessons) UNION ALL
            SELECT ''lesson_class_permissions'', (SELECT COUNT(*) FROM public.lesson_class_permissions) UNION ALL
            SELECT ''lesson_user_permissions'', (SELECT COUNT(*) FROM public.lesson_user_permissions);"
}'
# Expect: auth.users=5, profiles=5, lessons=2, LCP=1, LUP=1 (identical baseline)

# 7.3 Schema migration 009 + 010 còn đầy đủ
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT
    (SELECT COUNT(*) FROM supabase_migrations.schema_migrations) AS ledger_rows,
    (SELECT COUNT(*) FROM pg_tables WHERE schemaname=''public'' AND tablename IN (''learning_resources'', ''learning_resource_variants'')) AS tables,
    (SELECT COUNT(*) FROM pg_policy WHERE polrelid IN (''public.learning_resources''::regclass, ''public.learning_resource_variants''::regclass)) AS policies;"
}'
# Expect: ledger_rows=10, tables=2, policies=4
```

---

## 8. Rollback plan (nếu lỗi)

**8.1 Nếu ledger repair fail:** không rollback. Ledger giữ nguyên trạng `20261015065446`. Báo discrepancy; không retry tự động.

**8.2 Nếu apply migration 010 fail:**
- Transaction DDL thường atomic; fail → tự rollback.
- Verify qua new connection: `SELECT COUNT(*) FROM supabase_migrations.schema_migrations;` — nếu không có row mới cho 010 → rollback thành công.
- Verify ACL vẫn ở trạng thái vòng 5 (authenticated có INSERT/UPDATE/DELETE grants).
- Báo lỗi + stop.

**8.3 Nếu ACL check fail sau apply 010:**
- Mig 010 đã apply nhưng không hiệu lực → báo discrepancy giữa migration code và state thực.
- KHÔNG tự chạy lại migration 010 với nội dung khác (sẽ cần migration 011 nếu phải fix).

**8.4 Nếu 33-case harness fail (như vòng 5):**
- Harness tự rollback transaction (BEGIN/ROLLBACK).
- Verify cleanup qua new connection.
- Báo case fail; chuyển về phiên triển khai để fix.

---

## 9. KHÔNG được làm (constraint vòng 6)

- ❌ KHÔNG direct INSERT/UPDATE/DELETE vào `supabase_migrations.schema_migrations`
- ❌ KHÔNG re-apply migration 001-009 (schema đã có)
- ❌ KHÔNG tạo migration 011+ trong lượt này
- ❌ KHÔNG đổi RLS policy / schema / RPC / Auth / service_role
- ❌ KHÔNG mở quyền student
- ❌ KHÔNG thay fixture S2C3.9
- ❌ KHÔNG commit/push/PR/deploy
- ❌ KHÔNG đụng worktree QA

---

## 10. Checklist tổng (thực hiện tuần tự sau QA v6 PASS)

- [ ] Save `/tmp/ledger-before-repair.json` + hash file 009
- [ ] Verify SHA 009 = `af6a5a7c…`, objects khớp (3 enum + 2 table + 4 policy + 1 trigger)
- [ ] `supabase migration repair --status reverted 20261015065446`
- [ ] `supabase migration repair --status applied 20261013120000`
- [ ] `supabase migration list` → verify 9 rows với version đúng
- [ ] `supabase db push --dry-run` → verify chỉ apply mig 010
- [ ] `supabase db push` → apply mig 010
- [ ] Verify ledger 10 rows với `20261016090000` cuối
- [ ] Run `tests/s2c3-library-acl-hardening.sql` → 10/10 PASS
- [ ] Run `tests/s2c3-library-integration.sql` → 33/33 PASS, 0 fail/missing/extra
- [ ] Verify cleanup qua new connection
- [ ] Save integration report v6 với evidence (không secret/PII)

Dừng sau report; không commit/push/PR/deploy.
