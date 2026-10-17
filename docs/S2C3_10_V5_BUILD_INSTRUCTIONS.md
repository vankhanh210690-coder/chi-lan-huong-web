# S2C3.10 v5 — Build instructions (dựng độc lập từ base)

Dành cho reviewer / phiên QA độc lập. ZIP v5 chứa đủ file để dựng candidate
hoàn chỉnh trên worktree sạch tại commit base, không cần overlay v1/v2/v3/v4.

## Yêu cầu môi trường

- Node **24.21.0** (xem `.nvmrc`) · pnpm **12.4.2** (từ `packageManager` field).
- Clone repo tại commit `fef43ccf424070c694c6f5e8abd3004707e30f57`.

## Bước dựng

```bash
# 1. Clone + checkout base
git clone <repo> chi-lan-huong-web
cd chi-lan-huong-web
git checkout fef43ccf424070c694c6f5e8abd3004707e30f57

# 2. Node + pnpm
nvm use 24.21.0
corepack prepare pnpm@12.4.2 --activate

# 3. Extract ZIP v5 vào root worktree
unzip -o <path>/S2C3_10_LIBRARY_REVIEW_v5.zip -d .

# 4. Verify integrity manifest
shasum -a 256 -c MANIFEST_V5.sha256
# → tất cả OK

# 5. Install (frozen lockfile — không đổi lock)
pnpm install --frozen-lockfile

# 6. Gates
pnpm format:check   # Prettier clean
pnpm lint           # 0 warn / 0 error
pnpm typecheck      # tsc --noEmit OK
pnpm test           # 1249/1249 PASS (57 file)
pnpm build          # compile OK

# 7. Verify migration 009 SHA
shasum -a 256 supabase/migrations/20261013120000_learning_resources_catalog.sql
# → af6a5a7c0e40731dc9dc6695785fdb1a8c480fe26a800e8e394bd89d25f36ecf

# 8. Harness integrity (chỉ bàn giao, KHÔNG chạy cloud ở gói này)
grep -c "33 case canonical" tests/s2c3-library-integration.sql  # 1
grep -c "FIXTURE_COLLISION_GUARD" tests/s2c3-library-integration.sql  # 4
grep -c "FIXTURE_SANITY_ASSERTION" tests/s2c3-library-integration.sql  # 7
grep -c "ROLE_PROOF" tests/s2c3-library-integration.sql  # 5
# 33 case ID distinct:
grep -oE "pg_temp\.(pass|fail)\('[A-Z0-9]+" tests/s2c3-library-integration.sql \
  | grep -oE "'[A-Z0-9]+" | tr -d "'" | sort -u | wc -l   # 33
```

## Phạm vi và giới hạn

- **UI runtime** CHƯA kiểm thử (cần Supabase session cookie thật).
- **Cloud integration** CHƯA chạy (chờ QA độc lập xác nhận candidate v5 rồi
  mới apply migration 009 lên dev + chạy harness).
- **Student catalog flow** vẫn là HƯỚNG DỰ KIẾN; harness S1-S3 chỉ chứng minh
  denial đúng contract migration 009, KHÔNG tuyên bố luồng catalog PASS.
- Screenshots trong `docs/screenshots-v2/` tái sử dụng từ v2 (chụp từ dev
  preview fixture, KHÔNG phải production RBAC). Mục đích: xác nhận hình thức
  UI composition; không dùng để claim runtime pass.

## Mục tiêu kiểm chứng của ZIP v5

- Discriminated union category filter (`{ kind: "none"|"null"|"program" }`)
  + URL token spec (`__null__` sentinel, `p:<value>` prefix).
- Harness 33 case canonical bảo toàn làm integration gate duy nhất.
- Migration 001-009 KHÔNG sửa.
- Không có 8-assertion smoke test thay thế 33-case gate.
- Standalone build từ base `fef43cc` không cần overlay candidate khác.
