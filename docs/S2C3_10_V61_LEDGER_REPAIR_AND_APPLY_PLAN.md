# S2C3.10 vòng 6.1 — Ledger repair + apply migration 010 plan (REVISED)

**Trạng thái:** CHUẨN BỊ XONG — CHƯA THỰC HIỆN. Thực hiện SAU khi QA v6.1 PASS.
**Project dev:** `uumqymwawytbfmiryqeo` (chi-lan-huong-web-dev)
**Thay thế:** `docs/S2C3_10_V6_LEDGER_REPAIR_AND_APPLY_PLAN.md` (vòng 6 — có nhiều lỗi, không dùng).

## Thay đổi so với plan vòng 6

Codex vòng 6.1 phát hiện 4 nhóm lỗi trong plan vòng 6:

1. **ACL10 kiểm quá yếu** (sửa `tests/s2c3-library-acl-hardening.sql` ở vòng 6.1).
2. **CLI commands:** `--project-ref` ĐƯỢC hỗ trợ (verify qua `supabase migration repair --help`); nhưng khuyến nghị thêm `--linked` làm alternative; bỏ phương án API apply tự sinh timestamp cho mig 010.
3. **Payload truy vấn:** chuyển sang `jq --rawfile` + file SQL + verify ledger columns thực tế (KHÔNG có `inserted_at`); backup đầy đủ `statements[]` để đối chiếu với file 009.
4. **Error handling:** sau mỗi lỗi phải re-read ledger qua kết nối mới; KHÔNG db push khi ledger lệch; cleanup cover cả classes, memberships, audit_logs.

## 1. Verify CLI version + help (ĐÃ KIỂM TRA Ở VÒNG 6.1)

```bash
supabase --version
# → 2.118.0 (ok; migration repair, migration list, db push all available)

supabase migration repair --help
# FLAGS:
#   --status choice (applied, reverted)
#   --db-url string
#   --linked
#   --local
#   --project-ref string      ← SUPPORT
#   --password, -p string

supabase migration list --help
# → tương tự: --project-ref SUPPORT

supabase db push --help
# FLAGS: --dry-run, --include-all, --project-ref SUPPORT
```

→ Dùng `--project-ref uumqymwawytbfmiryqeo` an toàn. Alternatively dùng `--linked` nếu đã `supabase link --project-ref uumqymwawytbfmiryqeo` trước. Report này mặc định dùng `--project-ref` để tường minh.

## 2. Verify ledger schema thực tế (ĐÃ KIỂM TRA Ở VÒNG 6.1)

Columns thực tế của `supabase_migrations.schema_migrations`:

| Column | Type |
| :--- | :--- |
| `version` | text |
| `statements` | ARRAY (text[]) — chứa SQL body đã apply |
| `name` | text |
| `created_by` | text |
| `idempotency_key` | text |
| `rollback` | ARRAY (text[]) |

**KHÔNG có `inserted_at`** — plan vòng 6 giả định sai cột này. Vòng 6.1 không dùng.

Entry wrong-version hiện tại qua kết nối mới:

```
version:          20261015065446
name:             20261013120000_learning_resources_catalog
created_by:       vankhanh210690@gmail.com
idempotency_key:  null
n_stmts:          1
n_rollback:       null
```

→ `statements[1]` chứa toàn bộ body migration 009. Có thể backup + diff với file local để verify SQL khớp SHA `af6a5a7c…`.

## 3. Pre-repair verification (BẮT BUỘC trước mọi mutation)

### 3.1 Save entry ledger hiện tại qua kết nối mới

```bash
# Tạo backup file ngoài repo
BACKUP_DIR=~/Desktop/levienlanhuong-qa/ledger-backup-$(date +%Y%m%d-%H%M%S)
mkdir -p "$BACKUP_DIR"

# Dump entry wrong-version + entries lân cận
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT version, name, created_by, idempotency_key, statements, rollback FROM supabase_migrations.schema_migrations ORDER BY version;"
}' > "$BACKUP_DIR/ledger-full-before.json"

# Dump riêng entry 20261015065446 (wrong version — sẽ bị revert)
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT version, name, created_by, idempotency_key, statements, rollback FROM supabase_migrations.schema_migrations WHERE version='\''20261015065446'\'';"
}' > "$BACKUP_DIR/ledger-entry-20261015065446-before.json"
```

### 3.2 Verify SQL body ledger khớp file 009

```bash
# Extract statements[1] từ backup → file so sánh
# (dùng jq để parse JSON của Composio result)
jq -r '.data.result[0].statements[0]' \
  "$BACKUP_DIR/ledger-entry-20261015065446-before.json" \
  > "$BACKUP_DIR/ledger-sql-20261015065446.sql"

# Hash + diff với file source 009
LEDGER_SHA=$(shasum -a 256 "$BACKUP_DIR/ledger-sql-20261015065446.sql" | awk '{print $1}')
FILE_SHA=$(shasum -a 256 supabase/migrations/20261013120000_learning_resources_catalog.sql | awk '{print $1}')
echo "ledger SQL SHA: $LEDGER_SHA"
echo "file SQL SHA:   $FILE_SHA (expected af6a5a7c…)"

# Diff khung chi tiết (chuẩn hoá line-ending)
diff <(sed 's/\r$//' "$BACKUP_DIR/ledger-sql-20261015065446.sql") \
     <(sed 's/\r$//' supabase/migrations/20261013120000_learning_resources_catalog.sql)
```

**Lưu ý:** Supabase CLI đôi khi normalise whitespace / wrap statements khi apply, nên SHA có thể lệch dù body logic giống. Nếu SHA lệch:
- Dùng `diff` để xem chi tiết — nếu chỉ khác whitespace/comment → OK proceed
- Nếu diff lộ statement DDL khác hoàn toàn → **DỪNG + báo** (schema cloud không khớp file local; không repair mù)

### 3.3 Verify objects thực tế match migration 009

```bash
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT
    (SELECT COUNT(*) FROM pg_type WHERE typname IN (''resource_audience'', ''resource_category_group'', ''resource_variant_language'')) AS enums,
    (SELECT COUNT(*) FROM pg_tables WHERE schemaname=''public'' AND tablename IN (''learning_resources'', ''learning_resource_variants'')) AS tables,
    (SELECT COUNT(*) FROM pg_policy WHERE polrelid IN (''public.learning_resources''::regclass, ''public.learning_resource_variants''::regclass)) AS policies,
    (SELECT COUNT(*) FROM pg_trigger WHERE tgrelid = ''public.learning_resources''::regclass AND tgname = ''learning_resources_set_updated_at'' AND NOT tgisinternal) AS trigger_updated_at,
    (SELECT COUNT(*) FROM pg_indexes WHERE schemaname=''public'' AND tablename IN (''learning_resources'', ''learning_resource_variants'')) AS indexes;"
}' > "$BACKUP_DIR/objects-before-repair.json"
```

Expected: enums=3, tables=2, policies=4, trigger_updated_at=1, indexes=8.

**Stop condition:** nếu object count không khớp → DỪNG + báo. Object counts là **supplementary**, KHÔNG replace SQL body comparison (phần 3.2).

## 4. Ledger repair qua Supabase CLI

**Nguyên tắc:**
- Metadata-only — KHÔNG rollback schema, KHÔNG re-run migration 009.
- KHÔNG `INSERT/UPDATE/DELETE` trực tiếp `supabase_migrations.schema_migrations`.

### 4.1 Repair wrong version → reverted

```bash
# Nếu đã link project trước (one-time): supabase link --project-ref uumqymwawytbfmiryqeo
# Alternative: dùng --project-ref ở lệnh (như dưới)

supabase migration repair \
    --project-ref uumqymwawytbfmiryqeo \
    --status reverted \
    20261015065446
```

### 4.2 Repair correct version → applied

```bash
supabase migration repair \
    --project-ref uumqymwawytbfmiryqeo \
    --status applied \
    20261013120000
```

### 4.3 Verify qua kết nối mới

```bash
# 4.3.1 Qua Supabase CLI
supabase migration list --project-ref uumqymwawytbfmiryqeo

# 4.3.2 Qua Composio (double-check cùng project ref)
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;"
}' > "$BACKUP_DIR/ledger-after-repair.json"
```

**Expected sau repair:**

| version | name |
| :--- | :--- |
| 20260918140000 → 20261001120000 (×8) | (migrations 001-008, không đổi) |
| **20261013120000** | **20261013120000_learning_resources_catalog** |

→ 9 rows, KHÔNG có `20261015065446`.

**Stop conditions:**
- Nếu ledger-after-repair.json vẫn có `20261015065446` → DỪNG, báo. KHÔNG tự insert/update ledger.
- Nếu ledger KHÔNG có `20261013120000` sau repair → DỪNG, re-read lần nữa qua new query để confirm; nếu vẫn thiếu → báo lỗi CLI, KHÔNG tự thêm.
- Nếu repair fail (CLI exit non-zero): re-read ledger qua kết nối mới; KHÔNG giả định version cũ vẫn tồn tại hay không.

## 5. Dry-run apply migration 010

**CHỈ chạy nếu ledger repair ở §4 PASS (verify version 20261013120000 có, 20261015065446 không có).** Nếu ledger lệch → KHÔNG db push.

```bash
# Dry-run — HIỂN THỊ migrations pending, KHÔNG apply
supabase db push --project-ref uumqymwawytbfmiryqeo --dry-run > "$BACKUP_DIR/dry-run.txt" 2>&1

cat "$BACKUP_DIR/dry-run.txt"
```

**Expected output:**

```
Would apply migration 20261016090000_catalog_grants_hardening.sql
```

**Stop conditions (STRICT):**
- Nếu dry-run output có **bất kỳ** version nào khác `20261016090000` → **DỪNG + báo**. KHÔNG proceed.
- Nếu dry-run định re-apply 001-009 → DỪNG. Nguyên nhân có thể: ledger repair ở §4 chưa hoàn thành đúng cách.
- Nếu dry-run include file migration ngoài scope (ví dụ _harness/, backup files…) → DỪNG + báo.
- Nếu dry-run exit non-zero → DỪNG, debug trước khi proceed.

## 6. Apply migration 010

**CHỈ chạy nếu §5 dry-run PASS với output chính xác 1 migration `20261016090000`.**

```bash
supabase db push --project-ref uumqymwawytbfmiryqeo > "$BACKUP_DIR/push.txt" 2>&1
cat "$BACKUP_DIR/push.txt"
```

**KHÔNG dùng** `SUPABASE_APPLY_A_MIGRATION` API tool — sẽ lặp lại lỗi vòng 5 (auto-timestamp làm ledger lệch).

### 6.1 Verify ledger sau apply 010

```bash
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;"
}' > "$BACKUP_DIR/ledger-after-010.json"
```

Expected 10 rows:

| version | name |
| :--- | :--- |
| 20260918140000 → 20261013120000 (×9) | (001-009) |
| **20261016090000** | **catalog_grants_hardening** |

**Stop condition:** nếu ledger không có `20261016090000` sau apply → DỪNG + báo. KHÔNG re-apply.

## 7. Run ACL effective check (10 → 35 assertion)

```bash
# Build payload qua jq --rawfile để tránh shell quote issues
jq -n \
    --arg ref "uumqymwawytbfmiryqeo" \
    --rawfile query tests/s2c3-library-acl-hardening.sql \
    --argjson ro false \
    '{ref:$ref, query:$query, read_only:$ro}' \
    > "$BACKUP_DIR/acl-payload.json"

composio execute SUPABASE_BETA_RUN_SQL_QUERY -d @"$BACKUP_DIR/acl-payload.json" \
    > "$BACKUP_DIR/acl-result.json" 2>&1

cat "$BACKUP_DIR/acl-result.json"
```

**Expected NOTICE output (từ harness vòng 6.1 revised):**

```
=== S2C3.10 ACL hardening check summary ===
TOTAL=35 PASS=35 FAIL=0
Breakdown: 32 effective priv + 1 pg_attribute.attacl + 2 PUBLIC relacl = 35 expected
All 35 ACL assertion PASS — migration 010 grants hardening hiệu lực.
```

**Stop conditions:**
- Nếu bất kỳ ACL fail → **DỪNG**, KHÔNG chạy harness 33-case. Báo ACL fail list.
- Nếu `TOTAL != 35` → báo discrepancy (có thể PG version không hỗ trợ MAINTAIN).

## 8. Run harness 33-case

**CHỈ chạy nếu §7 PASS với 35/35 ACL check.**

```bash
jq -n \
    --arg ref "uumqymwawytbfmiryqeo" \
    --rawfile query tests/s2c3-library-integration.sql \
    --argjson ro false \
    '{ref:$ref, query:$query, read_only:$ro}' \
    > "$BACKUP_DIR/harness-payload.json"

composio execute SUPABASE_BETA_RUN_SQL_QUERY -d @"$BACKUP_DIR/harness-payload.json" \
    > "$BACKUP_DIR/harness-result.json" 2>&1

cat "$BACKUP_DIR/harness-result.json"
```

**Expected NOTICE:**

```
=== S2C3.10 Library Catalog Integration Summary ===
TOTAL=33 UNIQUE=33 PASS=33 FAIL=0 DEFERRED=0
Missing: (none)  Extra: (none)
```

**Note về W1-W6 (sau mig 010 apply):** `authenticated` không còn INSERT/UPDATE/DELETE grants → raise 42501 ở GRANT layer (thay vì RLS layer vòng 5). SQLSTATE giống nhau → test vẫn PASS; defense depth đúng ý "mutations only via RPC SECURITY DEFINER".

### 8.1 Nếu harness fail (bất kỳ case)

```bash
# 8.1.1 Harness tự rollback TRANSACTION (BEGIN...ROLLBACK) — KHÔNG tự thêm cleanup.
# 8.1.2 Verify qua KẾT NỐI MỚI (critical — RAISE EXCEPTION tự thân không đủ bằng chứng cleanup):
sleep 2   # chờ connection cũ đóng
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT
    (SELECT COUNT(*) FROM auth.users WHERE id::text LIKE ''caaa0909-0909-4909-aaaa-00000000e0%'') AS fx_auth,
    (SELECT COUNT(*) FROM public.profiles WHERE id::text LIKE ''caaa0909-0909-4909-aaaa-00000000e0%'') AS fx_prof,
    (SELECT COUNT(*) FROM public.learning_resources WHERE code LIKE ''s2c3l%'') AS fx_res,
    (SELECT COUNT(*) FROM public.learning_resource_variants WHERE source_url LIKE ''https://docs.example.local/s2c3l/%'') AS fx_var;"
}' > "$BACKUP_DIR/cleanup-after-fail.json"

# Nếu bất kỳ fx_* > 0 → fixture rò. STOP, báo discrepancy, bàn giao cho Codex.
```

## 9. Full cleanup verify via new connection

**CHỈ chạy khi harness PASS 33/33.**

### 9.1 Fixture namespace empty (vòng 6.1: expand so với vòng 6)

```bash
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT
    (SELECT COUNT(*) FROM auth.users WHERE id::text LIKE ''caaa0909-0909-4909-aaaa-00000000e0%'') AS fx_auth,
    (SELECT COUNT(*) FROM public.profiles WHERE id::text LIKE ''caaa0909-0909-4909-aaaa-00000000e0%'') AS fx_prof,
    (SELECT COUNT(*) FROM public.learning_resources WHERE code LIKE ''s2c3l%'') AS fx_res,
    (SELECT COUNT(*) FROM public.learning_resources) AS lr_total,
    (SELECT COUNT(*) FROM public.learning_resource_variants WHERE source_url LIKE ''https://docs.example.local/s2c3l/%'') AS fx_var,
    (SELECT COUNT(*) FROM public.learning_resource_variants) AS lrv_total;"
}' > "$BACKUP_DIR/cleanup-fixture-ns.json"

# Expected: all 0
```

### 9.2 Baseline S2C3.9 preserved (vòng 6.1: expand cover classes, memberships, audit_logs)

```bash
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT ''auth.users'' tbl, (SELECT COUNT(*) FROM auth.users) n
            UNION ALL SELECT ''profiles'', (SELECT COUNT(*) FROM public.profiles)
            UNION ALL SELECT ''classes'', (SELECT COUNT(*) FROM public.classes)
            UNION ALL SELECT ''class_memberships'', (SELECT COUNT(*) FROM public.class_memberships)
            UNION ALL SELECT ''lessons'', (SELECT COUNT(*) FROM public.lessons)
            UNION ALL SELECT ''lesson_class_permissions'', (SELECT COUNT(*) FROM public.lesson_class_permissions)
            UNION ALL SELECT ''lesson_user_permissions'', (SELECT COUNT(*) FROM public.lesson_user_permissions)
            UNION ALL SELECT ''audit_logs'', (SELECT COUNT(*) FROM public.audit_logs)
            UNION ALL SELECT ''consent_records'', (SELECT COUNT(*) FROM public.consent_records)
            UNION ALL SELECT ''data_deletion_requests'', (SELECT COUNT(*) FROM public.data_deletion_requests);"
}' > "$BACKUP_DIR/baseline-post-harness.json"

# Expected (match baseline Section II snapshot):
#   auth.users=5, profiles=5, classes=2, class_memberships=4, lessons=2,
#   lesson_class_permissions=1, lesson_user_permissions=1, audit_logs=11,
#   consent_records=0, data_deletion_requests=0
```

**Stop condition:** nếu bất kỳ count KHÔNG match baseline → DỪNG + báo. Fixture S2C3.9 bị side-effect.

### 9.3 Schema migration 009 + 010 vẫn ở sau harness ROLLBACK

```bash
composio execute SUPABASE_RUN_READ_ONLY_QUERY -d '{
  "ref": "uumqymwawytbfmiryqeo",
  "query": "SELECT
    (SELECT COUNT(*) FROM supabase_migrations.schema_migrations) AS ledger_rows,
    (SELECT COUNT(*) FROM pg_tables WHERE schemaname=''public'' AND tablename IN (''learning_resources'', ''learning_resource_variants'')) AS tables,
    (SELECT COUNT(*) FROM pg_policy WHERE polrelid IN (''public.learning_resources''::regclass, ''public.learning_resource_variants''::regclass)) AS policies,
    (SELECT COUNT(*) FROM pg_type WHERE typname IN (''resource_audience'', ''resource_category_group'', ''resource_variant_language'')) AS enums;"
}' > "$BACKUP_DIR/schema-persist.json"

# Expected: ledger_rows=10, tables=2, policies=4, enums=3
```

## 10. Rollback plan (nếu bước nào fail)

| Bước fail | Action |
| :--- | :--- |
| §3 verify SQL/object | DỪNG, báo discrepancy, KHÔNG repair |
| §4 repair reverted | Re-read ledger via new connection; nếu vẫn còn 20261015065446 → DỪNG, báo; nếu đã rever → OK proceed |
| §4 repair applied | Re-read ledger via new connection; nếu KHÔNG có 20261013120000 → DỪNG, báo; KHÔNG tự thêm |
| §5 dry-run bất thường | DỪNG, điều tra; KHÔNG db push |
| §6 db push | Re-read ledger; nếu không có 20261016090000 → DỪNG, báo; KHÔNG re-apply |
| §7 ACL fail | DỪNG, KHÔNG chạy harness; báo ACL fail list |
| §8 harness fail | Verify cleanup qua new connection (§8.1); nếu fixture rò → báo nghiêm trọng |
| §9 baseline lệch | DỪNG, báo, KHÔNG tự reset |

## 11. KHÔNG được làm (constraint vòng 6.1)

- ❌ KHÔNG `INSERT/UPDATE/DELETE` trực tiếp `supabase_migrations.schema_migrations`
- ❌ KHÔNG re-apply migration 001-009
- ❌ KHÔNG dùng `SUPABASE_APPLY_A_MIGRATION` API cho mig 010 (auto-timestamp lặp lại lỗi vòng 5)
- ❌ KHÔNG tạo migration 011+ trong lượt này
- ❌ KHÔNG đổi RLS policy / schema / RPC / Auth / service_role
- ❌ KHÔNG mở quyền student
- ❌ KHÔNG thay fixture S2C3.9 (preserve: auth.users=5, profiles=5, classes=2, class_memberships=4, lessons=2, LCP=1, LUP=1, audit_logs=11, consent=0, deletion=0)
- ❌ KHÔNG commit/push/PR/deploy
- ❌ KHÔNG đụng worktree QA
- ❌ KHÔNG assert `information_schema.column_privileges = 0` làm proof (quá yếu)

## 12. Checklist tổng (thực hiện tuần tự sau QA v6.1 PASS)

- [ ] Verify CLI version `supabase 2.118.0`+ + help cho repair/list/push
- [ ] Verify ledger schema columns (version, statements[], name, created_by, idempotency_key, rollback[])
- [ ] Save backup entry 20261015065446 (full statements[])
- [ ] Diff ledger SQL body vs file 009 (SHA + line diff)
- [ ] Verify objects (3 enum + 2 table + 4 policy + 1 trigger + 8 index)
- [ ] `supabase migration repair --project-ref ... --status reverted 20261015065446`
- [ ] Re-read ledger via new connection → confirm 20261015065446 không còn
- [ ] `supabase migration repair --project-ref ... --status applied 20261013120000`
- [ ] Re-read ledger → confirm 9 rows với 20261013120000 có mặt
- [ ] `supabase db push --dry-run` → confirm chỉ 1 migration (20261016090000)
- [ ] `supabase db push` → apply mig 010
- [ ] Re-read ledger → confirm 10 rows với 20261016090000 cuối
- [ ] Run `tests/s2c3-library-acl-hardening.sql` → 35/35 PASS (expected)
- [ ] Run `tests/s2c3-library-integration.sql` → 33/33 PASS
- [ ] Cleanup verify qua new connection — fixture namespace empty + baseline S2C3.9 identical + schema 009/010 persist
- [ ] Save integration report v6.1 với evidence (không secret/PII)

Dừng sau report; không commit/push/PR/deploy.
