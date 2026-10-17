# S2C3.10 v6.1 — Build instructions

v6.1 là **delta patch** fix 4 lỗi Codex phát hiện trong v6. Overlay thứ tự:
`base fef43cc` → `v5` → `v6` → `v6.1`.

## Yêu cầu

- Node **24.21.0** · pnpm **12.4.2**
- Base commit `fef43ccf424070c694c6f5e8abd3004707e30f57`
- v5 artifact: `S2C3_10_LIBRARY_REVIEW_v5.zip` SHA `1c38ddd1…`
- v6 artifact: `S2C3_10_LIBRARY_REVIEW_v6.zip` SHA `f394ecc9…` (QA đọc trực tiếp để ra v6.1)

## Overlay sequence

```bash
# 1. Clone base
git clone <repo> chi-lan-huong-web
cd chi-lan-huong-web
git checkout fef43ccf424070c694c6f5e8abd3004707e30f57

# 2. Overlay v5 (QA PASS)
unzip -o <path>/S2C3_10_LIBRARY_REVIEW_v5.zip -d .

# 3. Overlay v6 (U3 fix + mig 010 base)
unzip -o <path>/S2C3_10_LIBRARY_REVIEW_v6.zip -d .

# 4. Overlay v6.1 (ACL rewrite + plan rewrite + mig 010 comment fix)
unzip -o <path>/S2C3_10_LIBRARY_REVIEW_v6.1.zip -d .

# 5. Verify manifest v6.1
shasum -a 256 -c MANIFEST_V61.sha256
# → tất cả OK

# 6. Install + gates
nvm use 24.21.0
corepack prepare pnpm@12.4.2 --activate
pnpm install --frozen-lockfile
pnpm format:check   # clean
pnpm lint           # 0 warn / 0 error
pnpm typecheck      # OK
pnpm test           # 1268/1268 PASS (58 file)
pnpm build          # compile OK

# 7. Verify migration SHAs
shasum -a 256 supabase/migrations/20261013120000_learning_resources_catalog.sql
# → af6a5a7c0e40731dc9dc6695785fdb1a8c480fe26a800e8e394bd89d25f36ecf  (009, không đổi)
shasum -a 256 supabase/migrations/20261016090000_catalog_grants_hardening.sql
# → 9aa744ec82184fe2f7a5ba56f95ebc247a548e1699086c5c04c871b33015aa7b  (010, SHA MỚI)

# 8. Verify ACL harness rewrite
grep -c "pg_attribute.attacl\|pg_class c, LATERAL unnest" tests/s2c3-library-acl-hardening.sql
# → >= 1 (both new patterns present)

grep "information_schema.column_privileges" tests/s2c3-library-acl-hardening.sql
# → (empty — vòng 6.1 bỏ pattern này)

# 9. Verify plan v6.1 có stop conditions + jq --rawfile
grep -c "Stop condition" docs/S2C3_10_V61_LEDGER_REPAIR_AND_APPLY_PLAN.md
# → >= 5

grep "jq --rawfile" docs/S2C3_10_V61_LEDGER_REPAIR_AND_APPLY_PLAN.md
# → có mặt
```

## v6.1 scope

- ✅ Rewrite `tests/s2c3-library-acl-hardening.sql` — 35 assertion dùng pg_attribute.attacl + relacl + 8-priv matrix
- ✅ Fix comment `supabase/migrations/20261016090000_catalog_grants_hardening.sql` (SHA mới `9aa744ec…`)
- ✅ Rewrite `docs/S2C3_10_V61_LEDGER_REPAIR_AND_APPLY_PLAN.md` thay plan vòng 6
- ✅ Thêm `DELTA_V6_TO_V61.md` + `MANIFEST_V61.sha256`

## v6.1 KHÔNG đổi

- Harness U3 fix (lowercase `'udup'`) — giữ nguyên vòng 6
- Harness 33 case canonical + guards — giữ nguyên
- Expected SQLSTATE cho U3 = 23505 — không nới
- Migration 010 body REVOKE/GRANT — giữ nguyên (chỉ comment đổi)
- Library UI code — không đụng (đã PASS v5)
- Migration 001-009 — không sửa
- `tests/migration-010-static.test.ts` — không đụng (vẫn PASS vì không hash SHA)

## Phạm vi chưa kiểm thử

- **Cloud ledger repair** — plan sẵn, chưa chạy
- **Cloud apply migration 010** — plan sẵn, chưa chạy
- **Cloud harness 33 case run** — chưa chạy
- **Cloud ACL effective check 35 assertion** — plan sẵn, chưa chạy
- **UI/E2E runtime** — không trong scope
- **Student catalog flow** — không trong scope (mig 010 chỉ hardening grants)
