# S2C3.10 v6 — Build instructions (dựng từ base + overlay v6)

v6 là **delta patch** trên v5. KHÔNG self-contained — reviewer cần có v5 artifact + source v5 trước, HOẶC rebuild v5 từ base + overlay v6.

## Yêu cầu

- Node **24.21.0** · pnpm **12.4.2**
- Base commit `fef43ccf424070c694c6f5e8abd3004707e30f57`
- v5 artifact: `S2C3_10_LIBRARY_REVIEW_v5.zip` SHA `1c38ddd1…`

## Cách dựng v6

### Option A — Overlay trên v5 extracted

```bash
# 1. Clone base
git clone <repo> chi-lan-huong-web
cd chi-lan-huong-web
git checkout fef43ccf424070c694c6f5e8abd3004707e30f57

# 2. Extract v5 (candidate đã QA PASS)
unzip -o <path>/S2C3_10_LIBRARY_REVIEW_v5.zip -d .

# 3. Overlay v6 (patch files only)
unzip -o <path>/S2C3_10_LIBRARY_REVIEW_v6.zip -d .

# 4. Verify v6 manifest
shasum -a 256 -c MANIFEST_V6.sha256

# 5. Install + gates
nvm use 24.21.0
corepack prepare pnpm@12.4.2 --activate
pnpm install --frozen-lockfile
pnpm format:check   # clean
pnpm lint           # 0 warn / 0 error
pnpm typecheck      # OK
pnpm test           # 1268/1268 PASS (58 file) — +19 vs v5
pnpm build          # compile OK

# 6. Verify migration 010 SHA
shasum -a 256 supabase/migrations/20261016090000_catalog_grants_hardening.sql
# Expect: 07ae91df42147990c3df11314ef97cb6dad8912be33a87f3779d46a122309fea

# 7. Verify harness fix U3
grep -A1 "U3 —" tests/s2c3-library-integration.sql | head -5
# Expect: variant_code 'udup' (lowercase, not 'uDup')
```

### Option B — Chỉ review diff vs v5 (QA quick scan)

```bash
# File mới hoặc modified trong v6 so với v5:
#   tests/s2c3-library-integration.sql          (fix U3 casing)
#   supabase/migrations/20261016090000_catalog_grants_hardening.sql  (NEW)
#   tests/s2c3-library-acl-hardening.sql        (NEW)
#   tests/migration-010-static.test.ts          (NEW)
#   docs/S2C3_10_V6_BUILD_INSTRUCTIONS.md       (NEW — file này)
#   docs/S2C3_10_V6_LEDGER_REPAIR_AND_APPLY_PLAN.md  (NEW)
#   DELTA_V5_TO_V6.md                           (NEW — root ZIP)
#   S2C3_10_LIBRARY_V6_HANDOFF.md               (NEW — root ZIP)
#   MANIFEST_V6.sha256                          (NEW — root ZIP)

unzip -l S2C3_10_LIBRARY_REVIEW_v6.zip
# → ~9 files, 1 modified từ v5 + 5 mới + 3 metadata
```

## Phạm vi v6 (bị QA scope)

- ✅ Harness U3 fix: `'uDup'` → `'udup'` (2 chỗ)
- ✅ Migration 010 grants hardening (REVOKE ALL FROM authenticated + GRANT SELECT)
- ✅ ACL effective check SQL (10 assertion)
- ✅ migration-010-static.test.ts (19 case)
- ✅ Ledger repair + apply 010 plan documentation

## Phạm vi KHÔNG trong v6

- ❌ KHÔNG mở lại Library UI (đã PASS vòng 5)
- ❌ KHÔNG sửa cosmetic naming
- ❌ KHÔNG đổi RLS policy / schema / RPC / Auth / service_role
- ❌ KHÔNG mở quyền student (fail-closed theo contract giữ nguyên)
- ❌ KHÔNG triển khai student catalog flow
- ❌ KHÔNG tạo migration 011+
- ❌ KHÔNG apply migration 010 lên cloud (chuẩn bị only; thực hiện sau QA v6)
- ❌ KHÔNG repair ledger (chuẩn bị only)
- ❌ KHÔNG chạy harness cloud

## Giới hạn kiểm thử

- **UI runtime** CHƯA kiểm chứng mới (giữ như v5)
- **Cloud DB integration** CHƯA chạy — chờ QA v6 duyệt plan + chạy repair + apply + harness
- **Student catalog flow** vẫn fail-closed (migration 010 KHÔNG mở quyền student)
- **Screenshots v2** tái sử dụng — visual composition only
