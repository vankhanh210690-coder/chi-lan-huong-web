# S2C2 vòng 2 — Báo cáo Codex 14 mục

**Ngày:** 2026-09-22.
**Vòng trước:** ZIP v1 SHA-256 `20afde9e…7b59d08` (Codex duyệt thiết kế, flag 3 điểm sửa).
**Trạng thái ZIP v2:** ĐÃ build; **CHƯA apply/commit/push/deploy**. Chờ Codex nghiệm thu.

## Mục 1 — Phạm vi vòng 2

Chỉ đụng lớp SQL của migration 007 và bộ test kèm theo + docs. Không đụng UI, không đụng migration 001-006, không tạo bảng mới, không tạo extension, không service-role. 3 fix bắt buộc từ Codex vòng 1:

- **Mục 2** — `revoke_lesson_from_class` đối xứng với `revoke_lesson_from_student`.
- **Mục 3** — `source_url` validation qua helper H5 dùng chung cho `create_lesson` VÀ `update_lesson`.
- **Mục 4** — `record_lesson_view` chống race bằng `pg_advisory_xact_lock` transaction-scoped.

## Mục 2 — Sửa `revoke_lesson_from_class` (đối xứng student)

**File:** `supabase/migrations/20260924120000_lesson_management_rpcs.sql` (lines ~654-725).

**Trước (vòng 1):**
```sql
IF NOT public.is_current_user_admin() THEN
    SELECT created_by INTO v_creator FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND OR v_creator IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'Chỉ người tạo bài giảng hoặc admin mới được thu hồi.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    PERFORM public._require_teacher_class_scope(p_class_id); -- cứng, chặn khi teacher bị gỡ khỏi lớp
END IF;
```

**Sau (vòng 2 — đối xứng với `revoke_lesson_from_student`):**
```sql
IF NOT public.is_current_user_admin() THEN
    SELECT created_by INTO v_creator FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND OR v_creator IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'Chỉ người tạo bài giảng hoặc admin mới được thu hồi.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    v_still_scope := public.is_class_teacher(p_class_id);
    SELECT granted_by INTO v_grantor
      FROM public.lesson_class_permissions
     WHERE lesson_id = p_lesson_id AND class_id = p_class_id AND revoked_at IS NULL
     LIMIT 1;
    IF NOT v_still_scope AND (v_grantor IS DISTINCT FROM v_uid) THEN
        RAISE EXCEPTION 'Không có quyền thu hồi permission ngoài phạm vi.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
END IF;
```

- Admin bypass giữ nguyên.
- Chỉ revoke active; nếu không có active → RETURN NULL (no-op, không audit).
- Cases integration:
  - **T7_TEACHER_REVOKE_CLASS_AS_GRANTOR_AFTER_REMOVED** (positive): admin `end_membership(teacher_1, class_1)`; teacher_1 revoke LCP mình cấp ở T3 — vẫn phải PASS.
  - **X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR** (negative): teacher_3 IS creator lesson_3, admin grant LCP `(lesson_3, class_1)`, teacher_3 không phụ trách class_1 và không phải grantor → RAISE 42501 (phải đi vào block OR-based mới).

Static test: `describe("Teacher revoke rule … vòng 2 mục 2")` có 1 test mới verify KHÔNG còn `PERFORM _require_teacher_class_scope`, có `is_class_teacher` + `SELECT granted_by … FROM lesson_class_permissions`, và block `IF NOT v_still_scope AND (v_grantor IS DISTINCT FROM v_uid)`.

## Mục 3 — Helper H5 `_validate_lesson_source_url`

**File:** `supabase/migrations/20260924120000_lesson_management_rpcs.sql` (lines ~228-296 helper; ~322-360 create_lesson; ~488-495 update_lesson).

**Helper mới (H5):**
```sql
CREATE OR REPLACE FUNCTION public._validate_lesson_source_url(p_url TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
IMMUTABLE
AS $$
DECLARE
    v_url TEXT;
BEGIN
    IF p_url IS NULL THEN
        RAISE EXCEPTION 'source_url không được để trống.'
            USING ERRCODE = 'check_violation';
    END IF;
    v_url := btrim(p_url);
    IF char_length(v_url) = 0 THEN
        RAISE EXCEPTION 'source_url không được để trống.'
            USING ERRCODE = 'check_violation';
    END IF;
    IF char_length(v_url) < 12 OR char_length(v_url) > 2048 THEN
        RAISE EXCEPTION 'source_url phải có 12-2048 ký tự.'
            USING ERRCODE = 'check_violation';
    END IF;
    IF v_url ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION 'source_url chứa ký tự control không hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;
    IF v_url ~ '\s' THEN
        RAISE EXCEPTION 'source_url chứa khoảng trắng.'
            USING ERRCODE = 'check_violation';
    END IF;
    -- Strict HTTPS: scheme + host (không userinfo ở đây, kiểm sau) + optional port + path/query/fragment
    IF v_url !~ '^https://[A-Za-z0-9._~%+-]+(:\d{1,5})?(/[A-Za-z0-9._~%!$&''()*+,;=:@/-]*)?(\?[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?(#[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?$' THEN
        RAISE EXCEPTION 'source_url phải là URL HTTPS hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;
    -- Chặn userinfo user:pass@host: '@' xuất hiện trong authority (segment 3 khi split '/')
    IF position('@' in split_part(v_url, '/', 3)) <> 0 THEN
        RAISE EXCEPTION 'source_url không được chứa userinfo (user:pass@host).'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN v_url;
END;
$$;
REVOKE ALL ON FUNCTION public._validate_lesson_source_url(TEXT) FROM PUBLIC, anon, authenticated;
-- KHÔNG GRANT — chỉ dùng nội bộ.
```

**Gắn vào `create_lesson`:**
```sql
DECLARE
    v_url TEXT;
    ...
BEGIN
    ...
    v_url := public._validate_lesson_source_url(p_source_url);
    ...
    INSERT INTO public.lessons (..., source_url, ...)
    VALUES (..., v_url, ...);
    ...
    PERFORM public.log_audit(
        'lesson.create', 'lesson', v_id,
        jsonb_build_object('slug', v_slug, 'skill', v_skill_norm)  -- KHÔNG còn title/source_url
    );
```

**Gắn vào `update_lesson`:**
```sql
IF p_patch ? 'source_url' THEN
    IF jsonb_typeof(p_patch->'source_url') = 'null' THEN
        RAISE EXCEPTION 'source_url không được để trống.' USING ERRCODE = 'check_violation';
    END IF;
    v_new_url := public._validate_lesson_source_url(p_patch->>'source_url');
END IF;
```

**Cases integration:**
- **I10_UPDATE_URL_HTTP_BLOCKED**: patch `http://…` → RAISE 23514.
- **I11_UPDATE_URL_JAVASCRIPT_BLOCKED**: patch `javascript:…` → RAISE 23514.
- **I12_URL_USERINFO_BLOCKED**: create với `https://user:pass@host/…` → RAISE 23514.
- **I13_URL_TRIMMED_BEFORE_STORE**: create với `'   https://…   '` → lưu vào bảng đúng phiên bản đã trim.

**Không tự crawl URL. Không audit URL. Không phá CHECK constraint HTTPS đã có ở migration 006** — helper là lớp kiểm STRICT hơn, chạy TRƯỚC INSERT/UPDATE, RAISE ngay tại RPC boundary trước khi vào bảng.

## Mục 4 — Advisory lock `record_lesson_view`

**File:** `supabase/migrations/20260924120000_lesson_management_rpcs.sql` (lines ~917-935).

**Trước (vòng 1):** EXISTS-check + INSERT. Hai request đồng thời của cùng `(actor, lesson)` có thể vượt EXISTS-check song song rồi cả hai INSERT audit thứ hai.

**Sau (vòng 2):**
```sql
IF NOT public.can_current_user_view_lesson(p_lesson_id) THEN
    RAISE EXCEPTION 'Không có quyền xem bài giảng này.'
        USING ERRCODE = 'insufficient_privilege';
END IF;

-- Codex vòng 2 mục 4: chống race cùng (actor, lesson) tạo 2 audit song song.
PERFORM pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':' || p_lesson_id::text, 0)
);

SELECT EXISTS (
    SELECT 1 FROM public.audit_logs
     WHERE actor_id = v_uid
       AND action = 'lesson.view'
       AND target_type = 'lesson'
       AND target_id = p_lesson_id
       AND created_at > (now() - interval '60 seconds')
) INTO v_spam;
```

- **Transaction scope** (`pg_advisory_xact_lock`) — tự release ở COMMIT/ROLLBACK, an toàn với pooler.
- **Key kết hợp** `(v_uid, p_lesson_id)` — cặp khác không xung đột, không deadlock.
- **KHÔNG session-level lock** — tránh leak khi client reuse connection.
- **KHÔNG nuốt lỗi audit** — không có `EXCEPTION WHEN OTHERS`.
- Static test verify: `pg_advisory_xact_lock` tồn tại + xuất hiện TRƯỚC EXISTS-check + key có cả `v_uid::text` và `p_lesson_id::text` + KHÔNG có `pg_advisory_lock(...)` session-level.

## Mục 5 — Rà security migration 007

| Kiểm | Kết quả |
|---|---|
| Tất cả 5 helper + 8 RPC có SECURITY DEFINER | ✅ |
| Tất cả có SET search_path = public, pg_catalog | ✅ |
| Tất cả REVOKE ALL FROM PUBLIC, anon, authenticated | ✅ |
| Helper H1-H5: KHÔNG GRANT EXECUTE | ✅ |
| RPC R1-R8: GRANT EXECUTE TO authenticated | ✅ |
| KHÔNG dynamic SQL (`EXECUTE format(...)`, `EXECUTE '…'`) | ✅ |
| KHÔNG ALTER/DROP function/table migration 001-006 | ✅ |
| KHÔNG DROP/ALTER TABLE, KHÔNG ALTER DEFAULT PRIVILEGES | ✅ |
| KHÔNG bảng `class_members` (dùng `class_memberships`) | ✅ |
| KHÔNG import extension `http`/`plpython`/`plperl` | ✅ |
| Actor lấy từ `auth.uid()`, KHÔNG param client | ✅ |
| Optimistic lock `update_lesson` giữ nguyên (55P03) | ✅ |
| Audit fail → rollback (I9 marker `S2C2_I9_AUDIT_FAULT_INJECTED`) | ✅ (giữ nguyên vòng 1) |
| Helper H5 IMMUTABLE (pure function) | ✅ |
| Advisory lock: xact scope, key kết hợp actor+lesson | ✅ |
| Meta audit `lesson.view` chỉ `source_type` (không URL/token) | ✅ (giữ nguyên vòng 1) |
| Meta audit `lesson.create` không còn `title`/`source_url` | ✅ (vòng 2) |

## Mục 6 — Quality gates

| Gate | Kết quả |
|---|---|
| `npx tsc --noEmit` | Sạch (không lỗi) |
| `npx eslint .` | Sạch (không warning) |
| `npx vitest run tests/migration-007-static.test.ts` | **91/91 PASS** (78 vòng 1 + 13 vòng 2) |
| `npx vitest run` (toàn bộ) | **686/689 PASS**. 3 fail là `s1c-*.test.ts` glob API pre-existing từ sprint trước, không liên quan migration 007 |

Chi tiết bổ sung 13 test vòng 2:
- Cấu trúc H5 + REVOKE (2 test qua HELPERS array).
- H5 body kiểm regex + trim + length + control + whitespace + userinfo (1 test).
- `create_lesson` gọi H5 (1 test).
- `update_lesson` gọi H5 (1 test).
- Meta audit `lesson.create` không có title/source_url (1 test).
- `revoke_lesson_from_class` đối xứng student (1 test).
- Advisory lock xact + key kết hợp + trước EXISTS + không session-level + không nuốt lỗi audit (3 test).

## Mục 7 — Integration test vòng 2

**File:** `tests/s2c2-integration.sql` — 762 → **~890 line** (bổ sung T7, X7, I10-I13; cập nhật H_FUNCTION_COUNT 4→5 helper, `v_expected_count` 44→50, canonical array + 6 case).

**Kế hoạch chạy:** `SUPABASE_BETA_RUN_SQL_QUERY` trên `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`). BEGIN…ROLLBACK. Fail-closed 3-way. Không apply migration 007 trước khi Codex nghiệm thu ZIP v2.

**Trạng thái:** **CHƯA CHẠY**. Không có PASS runtime. Sẽ chạy sau khi Codex nghiệm thu vòng 2.

## Mục 8 — Danh sách file thay đổi vòng 2

**Sửa (6):**
1. `supabase/migrations/20260924120000_lesson_management_rpcs.sql` — header + H5 helper + create/update dùng H5 + revoke_class OR-rule + record_view advisory lock.
2. `tests/migration-007-static.test.ts` — thêm H5 vào HELPERS + 3 describe mới (URL validation helper, advisory lock, revoke class rule) + bump header assertion.
3. `tests/s2c2-integration.sql` — T7 + X7 + I10-I13 + H_FUNCTION_COUNT 4→5 helper + `v_expected_count` 44→50 + canonical array.
4. `tests/S2C2_INTEGRATION_PLAN.md` — section vòng 2 + delta 6 case + H count.
5. `docs/S2C2_IMPLEMENTATION_RESULTS.md` — section 0/11 mới, cập nhật 2.1/4/7/9/10.
6. `PROJECT_STATUS.md` + `DECISIONS.md` (Q071 mới).

**Mới (1):**
7. `docs/S2C2_VONG_2_REPORT.md` (file này).

**Không đụng (giữ nguyên):**
- Migration 001-006 (6 SHA giữ nguyên).
- UI/component (S2C3 chưa bắt đầu).
- Bất kỳ file production trong `app/`, `components/`, `lib/`.

## Mục 9 — SHA-256 file thay đổi

Xem "Mục 12 — ZIP v2" cho SHA-256 gói + `sha256sum` từng file bên trong.

## Mục 10 — Xác nhận không phá bảo mật hiện có

- KHÔNG lộ service-role vào đường ghi (không có `supabase.admin` hoặc `service_role` string).
- KHÔNG bypass audit ở bất kỳ nhánh nào (mọi mutation vẫn `PERFORM log_audit`).
- KHÔNG tạo tài khoản/dữ liệu thật trên Supabase dev.
- KHÔNG cấu hình DNS/domain/hosting.
- KHÔNG tự crawl `source_url` — chỉ syntactic validation.
- KHÔNG lộ URL/token vào meta audit `lesson.view` (giữ pattern vòng 1: `{source_type}`).
- Bỏ `title`/`source_url` khỏi meta audit `lesson.create` (vòng 2) — thu hẹp bề mặt lộ PII.

## Mục 11 — Xác nhận không chạm S2C3 / phạm vi ngoài

- KHÔNG thêm route `/lessons/*` hoặc UI page.
- KHÔNG thêm server action / API route mới.
- KHÔNG thêm component client render lesson.
- KHÔNG cấu hình storage/upload.
- KHÔNG chạy tests runtime lên Supabase.
- KHÔNG commit/push/deploy.

## Mục 12 — ZIP v2 (chờ build cuối)

**Nội dung ZIP v2 (7 file):**
1. `supabase/migrations/20260924120000_lesson_management_rpcs.sql`
2. `tests/migration-007-static.test.ts`
3. `tests/s2c2-integration.sql`
4. `tests/S2C2_INTEGRATION_PLAN.md`
5. `docs/S2C2_IMPLEMENTATION_RESULTS.md`
6. `docs/S2C2_VONG_2_REPORT.md`
7. `PROJECT_STATUS.md` + `DECISIONS.md` (context)

**SHA-256 gói + từng file:**

```
# Gói ZIP v2
a12f2fd015e51ce541cc3c5bcfa4f81e6859d868033c5dff15b9b9ebb619b592  s2c2-vong2.zip

# Nội dung 8 file (chú ý: báo cáo này ở trong ZIP nên hash của chính nó phản ánh
# state SAU khi ghi các dòng SHA khác; chỉ có ý nghĩa audit — file đầy đủ là gói ZIP).
30fef57ed41f8a3f596785a85d5d092bec98e158a8470702fe2856e99eb02b0d  supabase/migrations/20260924120000_lesson_management_rpcs.sql
904a5edf6866e43cbce4a92a123057c751fd998213a9e60ba66535ed8f638f40  tests/migration-007-static.test.ts
8a458ef1b4d726fd7d1a7bc920aa58a54b249823db051bbc926b2be28390dc13  tests/s2c2-integration.sql
c0a148bb96df0948c3e89940094a646ab05f2b40a143f8398dbdd4a6a834337f  tests/S2C2_INTEGRATION_PLAN.md
349ed282d57d01c383695ea98e1ae9f736949990059a871e27bde5e3c14c5d7b  docs/S2C2_IMPLEMENTATION_RESULTS.md
513997f385269723b5e456674dba8a3ee0b9795e32a37b01a89ed6f6b9876a11  PROJECT_STATUS.md
8d1fed5af713862cc057aa40df4453f697bf02ef3f548f501fb921dcfa0fbb2c  DECISIONS.md
```

ZIP v2 file location: `/Users/macbook/Documents/AI/chi-lan-huong-web/s2c2-vong2.zip` — 85,381 byte.

## Mục 13 — Điều kiện xin Codex duyệt sang bước kế tiếp

Codex duyệt vòng 2 → thực hiện tuần tự:
1. Apply migration 007 vòng 2 lên `chi-lan-huong-web-dev` qua `SUPABASE_BETA_RUN_SQL_QUERY`.
2. Verify catalog: 5 helper + 8 RPC = 13 function; REVOKE/GRANT đúng; SECURITY DEFINER + search_path.
3. Chạy `tests/s2c2-integration.sql` qua `SUPABASE_BETA_RUN_SQL_QUERY`. Kỳ vọng TOTAL=50 PASS=50 FAIL=0 DEFERRED=0.
4. Rollback verify (bảng thật không tăng row nào).
5. Commit + push (chờ Codex duyệt riêng).
6. Bắt đầu S2C3 UI (chờ brief Codex).

## Mục 14 — Câu hỏi ngược cho Codex

1. Advisory lock — có cần smoke test concurrency thật (2 session gọi cùng lúc) không, hay đủ static + V2 spam window?
2. Meta audit `lesson.create` bỏ `title`/`source_url` — có cần giữ `title` cho debug UI (S2C3) hay hẳn xoá?
3. Helper H5 `_validate_lesson_source_url` — có cần thêm ràng buộc chặt hơn (chỉ whitelist domain cụ thể như `github.io`, `pages.dev`) hay giữ mở?
4. `X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR` chọn setup teacher_3 IS creator + admin grantor — có cần thêm biến thể "teacher IS creator + teacher khác grantor" để bao phủ chặt hơn?
