# S2C3.10 Library Catalog — Integration test plan (vòng 4 · migration 009)

**Trạng thái:** CHƯA CHẠY — chờ Codex nghiệm thu plan + duyệt apply migration 009 lên Supabase dev.
Không trong lượt này; chỉ chuẩn bị harness.

**Migration:** `supabase/migrations/20261013120000_learning_resources_catalog.sql`
**SHA-256:** `af6a5a7c0e40731dc9dc6695785fdb1a8c480fe26a800e8e394bd89d25f36ecf`
**Runner dự kiến:** Composio `SUPABASE_BETA_RUN_SQL_QUERY` giống S2C2/S2C3.5.
**Project dev:** `uumqymwawytbfmiryqeo` (chi-lan-huong-web-dev).
**Số case canonical: 33.**

## Vòng 4 — hardening (Codex findings)

Harness vòng 4 bổ sung 3 lớp bảo vệ TRƯỚC khi vào 33 case:

| Lớp | Mục đích | Hành động khi fail |
| :-- | :-- | :-- |
| `FIXTURE_COLLISION_GUARD` | Kiểm UUID/code namespace `s2c3l` còn trống trước khi insert — tuyệt đối không ghi đè dữ liệu sẵn có | `RAISE EXCEPTION` → transaction abort → ROLLBACK auto |
| `FIXTURE_SANITY_ASSERTION` | Sau insert, assert owner view thấy đúng 6 resources + 8 variants + 6 profiles — chống false PASS khi case 0-row denial chạy trên fixture vắng | `RAISE EXCEPTION` → ROLLBACK auto |
| `ROLE_PROOF` | Assert `current_setting('role')='authenticated'` + `auth.uid()` match khi SET LOCAL role authenticated — chứng minh case RLS KHÔNG còn chạy với quyền owner/postgres | `RAISE EXCEPTION` → ROLLBACK auto |

Thêm chú thích rõ ràng cho mỗi case: `[RLS]`, `[GRANT]`, hoặc `[CONSTRAINT]` để phân biệt (xem §Bảng case).

Sentinel fix (Finding B): code đã đổi `"unassigned"` → `"__unassigned__"` ở UI layer. SQL harness KHÔNG chịu ảnh hưởng (migration 009 không có logic sentinel). TypeScript tests đã bổ sung case verify literal "unassigned" không trùng sentinel (xem `tests/s2c3-library-category-filter.test.ts` + `s2c3-library-pages.test.ts`).

## Nguyên tắc kiểm thử (ĐỌC TRƯỚC)

1. **Không tự phát minh quyền mới để test PASS.** Hợp đồng quyền hiện tại
   của migration 009 (xem SQL section 6):
   - **Admin** → SELECT toàn bộ `learning_resources` + `learning_resource_variants`, bất kể status.
   - **Teacher active** → SELECT `learning_resources` khi `status='active'` (bất kể audience); SELECT variants của resource active.
   - **Student** → **KHÔNG** có SELECT policy → fail-closed (0 row).
     Chủ ý của Codex: luồng student catalog **chưa hoàn thành** (chờ migration 010 bổ sung mapping qua lesson permission). Nhóm case `S*` test đúng hành vi denial; KHÔNG dùng để claim student flow pass.
   - **Anon** → không có GRANT → `insufficient_privilege`.
   - **Inactive / missing profile** → `is_current_user_active()` trả FALSE → policy không match → 0 row.
   - **INSERT/UPDATE/DELETE** cho `authenticated` → không có GRANT → `insufficient_privilege`. Mutations chỉ qua RPC SECURITY DEFINER (vòng sau).

2. **Fixture tổng hợp riêng, không sửa fixture S2C3.9** (picker). Namespace UUID: `caaa0909-0909-4909-aaaa-00000000e0XX`. Email `@s2c3l.test`. Marker string: `s2c3l` (library).

3. **Transaction BEGIN/ROLLBACK**. Nếu bất kỳ case FAIL, missing, extra, hoặc summary không khớp expected → `RAISE EXCEPTION` → rollback tự động.

4. **Role simulation:**
   - Anonymous: `SET LOCAL role anon`
   - Authenticated: `SET LOCAL role authenticated` + `set_config('request.jwt.claim.sub', <uuid>, TRUE)`
   - Postgres (trusted writer, bypass RLS/GRANT) chỉ dùng cho URL CHECK + UNIQUE tests (nhóm V, U) để cô lập test constraint khỏi test quyền.

5. **Fail-closed detection ở lỗi assertion**: dùng `PRIMARY KEY` trên `_test_results.test_id` + `INSERT ONLY` (không UPSERT). Ghi 2 lần cùng id → `unique_violation` → fail ngay. Theo pattern S2C3.5 vòng 4.

---

## Fixture tổng hợp

### Users (`auth.users` + `public.profiles`)

| Nickname | UUID (suffix) | role | is_active | profile tồn tại | ghi chú |
| :-- | :-- | :-- | :-- | :-- | :-- |
| admin_a | `…e001` | admin | TRUE | yes | created_by cho resources |
| admin_inactive | `…e002` | admin | FALSE | yes | dự phòng (chưa dùng trong 33 case) |
| teacher_a | `…e003` | teacher | TRUE | yes | positive teacher cases |
| teacher_b | `…e004` | teacher | TRUE | yes | dự phòng cross-teacher |
| teacher_inactive | `…e005` | teacher | FALSE | yes | X2 |
| student_a | `…e006` | student | TRUE | yes | S1/S2/S3 |
| orphan_no_profile | `…e007` | — | — | **NO** | X3 (auth.users có, profile không có) |

### Resources (`public.learning_resources`)

| Nickname | code | program | category_group | audience | status | ghi chú |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| R1 | `s2c3l-r1` | CK1 | lop-hoc | student | active | base case |
| R2 | `s2c3l-r2` | CK1 | lop-hoc | teacher | active | teacher-only audience |
| R3 | `s2c3l-r3` | CK1 | lop-hoc | both | active | shared audience |
| R4 | `s2c3l-r4` | CK1 | lop-hoc | student | **archived** | H1/H2 |
| R5 | `s2c3l-r5` | Giáo viên | giao-vien | student | active | program non-ASCII |
| R6 | `s2c3l-r6` | NULL | lop-hoc | both | active | program NULL (Chưa phân loại) |

Tổng: 5 active + 1 archived = 6 resources.

### Variants (`public.learning_resource_variants`)

| Nickname | resource | variant_code | language | source_url pattern |
| :-- | :-- | :-- | :-- | :-- |
| V1 | R1 | `v1` | vi | `https://docs.example.local/s2c3l/r1-vi` |
| V2 | R1 | `v2` | bilingual | `https://docs.example.local/s2c3l/r1-bi` |
| V3 | R2 | `v1` | vi | `https://docs.example.local/s2c3l/r2-vi-teacher` |
| V4 | R3 | `v1` | vi | `https://docs.example.local/s2c3l/r3-vi` |
| V5 | R3 | `v2` | en | `https://docs.example.local/s2c3l/r3-en` |
| V6 | R4 | `v1` | vi | `https://docs.example.local/s2c3l/r4-vi` (parent archived) |
| V7 | R5 | `v1` | vi | `https://docs.example.local/s2c3l/r5-vi` |
| V8 | R6 | `v1` | vi | `https://docs.example.local/s2c3l/r6-vi` |

Tổng: 8 variants. Variants của R4 (V6) chỉ admin thấy; teacher không thấy vì policy JOIN yêu cầu parent active.

---

## Nhóm A — Admin positive (4 case)

| Mã | Mô tả |
|---|---|
| **A1** | Admin + `SELECT * FROM learning_resources WHERE status='active'` → **5** fixture resources (R1-R3, R5, R6). |
| **A2** | Admin + `SELECT * FROM learning_resources WHERE status='archived'` → **1** (R4). |
| **A3** | Admin + `SELECT COUNT(*) FROM learning_resource_variants` → **8** (admin thấy toàn bộ variants, bao gồm V6 của R4 archived). |
| **A4** | Admin + `SELECT COUNT(*) FROM learning_resources` → **6** (active + archived). |

## Nhóm T — Teacher active (5 case)

| Mã | Mô tả |
|---|---|
| **T1** | Teacher active + `SELECT COUNT(*) FROM learning_resources` → **5** (chỉ active, không thấy R4). |
| **T2** | Teacher active + `SELECT ... WHERE audience='teacher'` → **1** (R2 — teacher thấy bản teacher-only). |
| **T3** | Teacher active + `SELECT ... WHERE audience='both'` → **2** (R3, R6). |
| **T4** | Teacher active + `SELECT ... WHERE audience='student'` → **2** (R1, R5 — teacher cần biết bản student để hướng dẫn). |
| **T5** | Teacher active + `SELECT COUNT(*) FROM learning_resource_variants` → **7** (variants của R1-R3, R5, R6; KHÔNG có V6 của R4 archived). |

## Nhóm S — Student denial (3 case) · luồng catalog CHƯA hoàn thành

| Mã | Mô tả |
|---|---|
| **S1** | Student active + `SELECT COUNT(*) FROM learning_resources` → **0** (fail-closed — không có SELECT policy cho student). |
| **S2** | Student active + `SELECT COUNT(*) FROM learning_resource_variants` → **0** (parent không visible → variant không visible). |
| **S3** | Student active + `SELECT * FROM learning_resources WHERE audience='student'` → **0** (ngay cả resource audience='student' cũng không visible — xác nhận chưa có LCP/LUP mapping; chờ migration 010). |

> **Ghi chú luồng học tập:** 3 case trên **CHỨNG MINH DENIAL ĐÚNG THEO HỢP ĐỒNG HIỆN TẠI**, KHÔNG chứng minh student catalog flow đã hoạt động. Khi migration 010 bổ sung `learning_resource_class_permissions` / `learning_resource_user_permissions` + policy student tương tự lessons, cần thêm case `SP1-SP*` kiểm tra student có LCP/LUP thấy đúng resource.

## Nhóm X — Anonymous / inactive / missing profile (3 case)

| Mã | Mô tả |
|---|---|
| **X1** | `SET LOCAL role anon` + `SELECT ... FROM learning_resources` → `insufficient_privilege` (42501). Không có GRANT cho anon. |
| **X2** | Teacher `is_active=FALSE` + `SELECT COUNT(*) FROM learning_resources` → **0** (policy teacher yêu cầu `is_current_user_active()`). |
| **X3** | Auth user có `auth.users` nhưng KHÔNG có `public.profiles` + `SELECT COUNT(*)` → **0** (policy không match: `(SELECT role FROM profiles WHERE id=auth.uid())` trả NULL). |

## Nhóm W — Write denial (6 case)

Mọi role authenticated (admin / teacher / student) đều KHÔNG được INSERT/UPDATE/DELETE trực tiếp (chưa có RPC SECURITY DEFINER). Mỗi case setup `SET LOCAL role authenticated` + JWT claim role tương ứng.

| Mã | Mô tả |
|---|---|
| **W1** | Admin (JWT) + `INSERT INTO learning_resources ...` → 42501. |
| **W2** | Teacher (JWT) + `INSERT INTO learning_resources ...` → 42501. |
| **W3** | Student (JWT) + `INSERT INTO learning_resources ...` → 42501. |
| **W4** | Teacher (JWT) + `UPDATE learning_resources SET status='archived' WHERE id=R1` → 42501. |
| **W5** | Teacher (JWT) + `DELETE FROM learning_resources WHERE id=R6` → 42501. |
| **W6** | Teacher (JWT) + `INSERT INTO learning_resource_variants ...` → 42501. |

## Nhóm V — URL CHECK constraint (3 case) · run as postgres bypass RLS

| Mã | Mô tả |
|---|---|
| **V1** | `INSERT INTO learning_resource_variants (source_url='http://example.local/x', …)` → `check_violation` (23514) do fail HTTPS regex. |
| **V2** | `INSERT ... (source_url='https://user:pass@host.local/x', …)` → `check_violation` do fail no-userinfo (`position('@' in split_part(source_url, '/', 3)) = 0`). |
| **V3** | `INSERT ... (source_url='https://a')` (length 9 < 12) → `check_violation` do fail length range. |

## Nhóm U — Unique & relation (4 case)

| Mã | Mô tả |
|---|---|
| **U1** | `INSERT 2 learning_resources` cùng `code='s2c3l-dup'` status='active' → 2nd fails `unique_violation` (23505) partial index `learning_resources_code_active_uniq`. |
| **U2** | `INSERT 2 learning_resources` cùng code `'s2c3l-dup2'` nhưng status khác nhau (`'active'` + `'archived'`) → **cả hai INSERT thành công** (partial index chỉ enforce WHERE status='active'). |
| **U3** | `INSERT 2 learning_resource_variants` cùng `(resource_id=R1, variant_code='dup')` → 2nd fails `unique_violation` do `UNIQUE (resource_id, variant_code)`. |
| **U4** | `DELETE FROM learning_resources WHERE id=R-tmp` (tạo R tạm với 2 variants) → variants cascade delete (`ON DELETE CASCADE`). Verify COUNT variants trước/sau. |

## Nhóm H — Archive hiding (2 case)

| Mã | Mô tả |
|---|---|
| **H1** | Teacher SELECT `learning_resources WHERE id=R4` (archived) → **0 row** (policy teacher yêu cầu `status='active'`). |
| **H2** | Teacher SELECT `learning_resource_variants WHERE resource_id=R4` → **0 row** (JOIN với parent active). |

## Nhóm M — Count/metadata không vượt quyền (3 case)

| Mã | Mô tả |
|---|---|
| **M1** | Student `SELECT COUNT(*) FROM learning_resources` → **0** (không rò số resource toàn hệ). |
| **M2** | Teacher `SELECT COUNT(*) FROM learning_resources` → **5** (chỉ active, không rò archived R4). |
| **M3** | Admin `SELECT COUNT(*) FROM learning_resources` → **6** (toàn bộ). |

---

## Tổng = 4 + 5 + 3 + 3 + 6 + 3 + 4 + 2 + 3 = **33 case**

Expected whitelist (final summary assert):

```
A1,A2,A3,A4,T1,T2,T3,T4,T5,S1,S2,S3,X1,X2,X3,W1,W2,W3,W4,W5,W6,V1,V2,V3,U1,U2,U3,U4,H1,H2,M1,M2,M3
```

---

## Giới hạn kiểm thử

1. **Student catalog flow chưa test** — chỉ test denial. Khi migration 010 sẵn sàng, sẽ bổ sung nhóm `SP*` positive student flow.
2. **RPC admin mutation chưa test** — vì chưa có RPC trong migration 009. Vòng sau khi `admin_create_resource` / `admin_add_variant` xuất hiện, bổ sung nhóm `RPC*`.
3. **UI integration chưa test** — chỉ test SQL layer. UI `lib/library/queries.getLibraryViewForCurrentUser()` hiện đọc `lessons` (chưa đọc `learning_resources`). Khi UI chuyển qua catalog, cần bổ sung integration test đồng bộ.
4. **Full-text search / ILIKE search chưa test** — không trong scope migration 009.
5. **Trigger `updated_at` chưa assert** — static assume reuse `tg_set_updated_at` migration 001; runtime verify nếu cần sau khi apply.

---

## Checklist thực thi (sau khi Codex duyệt — **KHÔNG thực hiện trong lượt này**)

Bước thực hiện tuần tự qua Composio Supabase MCP:

1. **Xác minh project dev** đúng là `uumqymwawytbfmiryqeo` (chi-lan-huong-web-dev).
   ```
   composio execute SUPABASE_GET_PROJECT_DETAILS --project_id uumqymwawytbfmiryqeo
   ```
   Confirm name = `chi-lan-huong-web-dev`.

2. **Kiểm ledger migration 001-008 đã apply + 009 CHƯA apply:**
   ```sql
   SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;
   ```
   Expect 8 rows (migration 001-008). Verify `20261013120000` KHÔNG có mặt.

3. **Kiểm hash migration 009** trong source match SHA đã khai báo:
   ```bash
   shasum -a 256 supabase/migrations/20261013120000_learning_resources_catalog.sql
   # expect: af6a5a7c0e40731dc9dc6695785fdb1a8c480fe26a800e8e394bd89d25f36ecf
   ```

4. **Áp dụng migration 009 qua ledger** (dùng cơ chế migration chính thức, không chạy SQL raw):
   ```
   composio execute SUPABASE_APPLY_MIGRATION \
     --project_id uumqymwawytbfmiryqeo \
     --name 20261013120000_learning_resources_catalog \
     --query "$(cat supabase/migrations/20261013120000_learning_resources_catalog.sql)"
   ```

5. **Verify post-apply** (từ comment cuối migration 009):
   ```sql
   SELECT COUNT(*) FROM pg_type WHERE typname IN ('resource_audience', 'resource_category_group', 'resource_variant_language');
   -- expect 3
   SELECT COUNT(*) FROM pg_tables WHERE schemaname='public' AND tablename IN ('learning_resources', 'learning_resource_variants');
   -- expect 2
   SELECT COUNT(*) FROM pg_policy WHERE polrelid IN ('public.learning_resources'::regclass, 'public.learning_resource_variants'::regclass);
   -- expect 4 (admin + teacher cho mỗi bảng)
   SELECT has_table_privilege('authenticated', 'public.learning_resources', 'SELECT');  -- true
   SELECT has_table_privilege('authenticated', 'public.learning_resources', 'INSERT'); -- false
   SELECT has_table_privilege('anon', 'public.learning_resources', 'SELECT');          -- false
   ```

6. **Snapshot pre-fixture counts** (tránh fixture leak sau rollback):
   ```sql
   SELECT 'auth.users' tbl, COUNT(*) FROM auth.users
   UNION ALL SELECT 'profiles', COUNT(*) FROM public.profiles
   UNION ALL SELECT 'learning_resources', COUNT(*) FROM public.learning_resources
   UNION ALL SELECT 'learning_resource_variants', COUNT(*) FROM public.learning_resource_variants;
   ```
   Ghi lại kết quả `pre_counts`.

7. **Chạy harness** `tests/s2c3-library-integration.sql`:
   ```
   composio execute SUPABASE_BETA_RUN_SQL_QUERY \
     --project_id uumqymwawytbfmiryqeo \
     --query "$(cat tests/s2c3-library-integration.sql)"
   ```
   - Expect: NOTICE summary `TOTAL=33 UNIQUE=33 PASS=33 FAIL=0 DEFERRED=0 Missing=none Extra=none`.
   - Nếu FAIL/missing/extra → RAISE EXCEPTION → rollback tự động, không fixture tràn.

8. **Snapshot post-fixture counts** → so với pre_counts, phải **IDENTICAL** (rollback đảm bảo). Nếu lệch → ghi là bug nghiêm trọng (harness commit nhầm).

9. **Verify schema còn nguyên sau rollback fixture:**
   ```sql
   SELECT COUNT(*) FROM pg_tables WHERE tablename IN ('learning_resources','learning_resource_variants');
   -- expect 2 (DDL migration 009 vẫn tồn tại; rollback chỉ hoàn fixture DML)
   SELECT COUNT(*) FROM pg_policy WHERE polrelid IN ('public.learning_resources'::regclass, 'public.learning_resource_variants'::regclass);
   -- expect 4
   ```

**Rủi ro & dừng điều kiện:**

- Nếu bước 2 hiển thị project tên khác → **DỪNG**, kiểm tra lại project_id.
- Nếu bước 3 hash lệch → **DỪNG**, source đã bị mutate sau khi report ghi SHA → cần làm lại báo cáo.
- Nếu bước 7 FAIL ở bất kỳ case → KHÔNG tiếp tục; đọc summary NOTICE để xác định case + nguyên nhân; sửa migration/plan rồi làm lại từ bước 3.
- Nếu bước 8 có delta > 0 → fixture rò → **nghiêm trọng**; cần điều tra transaction isolation của Composio runner trước khi chạy lại.

---

## Delta so với ZIP v3

**ZIP v3 (`84c0c83a…`) GIỮ NGUYÊN.** Vòng chuẩn bị DB integration bổ sung 2 file mới ngoài ZIP v3:

- `tests/S2C3_LIBRARY_INTEGRATION_PLAN.md` (file này)
- `tests/s2c3-library-integration.sql`

Không sửa migration 009 source, không sửa UI/queries. Khi QA xong ZIP v3 + Codex duyệt plan này, 2 file sẽ gộp vào ZIP v4 cùng evidence runtime nếu chạy harness.
