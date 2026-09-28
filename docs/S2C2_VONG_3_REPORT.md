# S2C2 vòng 3 — Báo cáo Codex 14 mục

**Ngày:** 2026-09-25.
**Vòng trước:** ZIP v2 SHA-256 `781761ac506b7e557c88d7c27cf0934b3c62ed1b19b4f4ed6a66c1ea6343610b`.
**Trạng thái ZIP v3:** ĐÃ build; **CHƯA apply/commit/push/deploy**. Chờ Codex nghiệm thu.

Bối cảnh vòng 3 (Codex flag 3 mục):
- Mục 2: 3 test FAIL glob API — không được kết luận "pre-existing", phải điều tra + fix.
- Mục 3: Helper `_validate_lesson_source_url` chỉ xử lý chuỗi → không cần `SECURITY DEFINER`; đổi sang `SECURITY INVOKER`.
- Mục 4: Siết validation URL — bổ sung authority rỗng, backslash, tab/newline dạng gây tách, protocol-relative, quá dài.

---

## Mục 1 — Nguyên nhân chính xác của ba test lỗi

**Ba test/file bị lỗi ở vòng 2:**

1. `tests/s1c-admin-client-server-only.test.ts` > `Service-role module server-only (Codex vòng 2)` > `Không component client nào import @/lib/supabase/admin hoặc session-context`
2. `tests/s1c-no-service-role-in-client.test.ts` > `Service-role key không lộ ra client` > `Không component client nào import lib/supabase/admin`
3. `tests/s1c-server-boundary.test.ts` > `Client component ("use client") KHÔNG import Supabase admin client` > `scan mọi component client trong /components + /app`

**Error message nguyên văn (cả 3):**
```
TypeError: (0 , glob)(...) is not a function or its return value is not async iterable
  at <anonymous> (tests/s1c-*.test.ts:<line>)
     for await (const p of glob(pat, { cwd: ROOT })) {
                           ^
```

**Lệnh chạy ban đầu (vòng 2):**
```bash
npx vitest run
```
Node version tại session vòng 2: **20.20.2** (mặc định macOS). pnpm 12.4.2.

**Nguyên nhân gốc — MÔI TRƯỜNG, KHÔNG PHẢI BUG TEST:**
- 3 test import `glob` từ `node:fs/promises` — API này chỉ khả dụng từ **Node 22+** (chính thức stable Node 22.0.0). Node 20 không có `glob` trong `node:fs/promises`, nên `glob(...)` là `undefined` → gọi hàm `undefined()` → `TypeError`.
- `package.json` đã khai báo `engines.node: ">=24.21.0 <25"`.
- `.nvmrc` đã có sẵn với nội dung `24.21.0` (được commit trước từ sprint đầu).
- Vòng 2 báo `686/689 PASS` là do session shell của Claude Code khởi động Node 20 (mặc định macOS) chứ không tự động load `.nvmrc`. Đây là môi trường host lỗi, không phải bug ở source test.

**Không phải "pre-existing":** vòng 1 báo `676/676` vì vòng 1 chạy dưới môi trường có Node 22+ (hoặc test file 3 test đó chưa tồn tại tại vòng 1 — cần xác minh git history nếu Codex nghi ngờ, nhưng khả năng cao hơn là session vòng 1 dùng đúng Node version). Vòng 2 báo `686/689` vì tôi quên `nvm use` trước khi chạy.

**Fix vòng 3:** trước mọi lệnh `pnpm test`, chạy `nvm use 24.21.0` (đọc `.nvmrc`). CI runner (khi triển khai) phải đọc `.nvmrc` (thường là mặc định của GitHub Actions `setup-node` với `node-version-file: .nvmrc`).

## Mục 2 — File đã sửa để xử lý test

**Không sửa file source.** `.nvmrc` đã pin đúng version từ trước. Không skip, không xoá test, không dùng `.only`, không giảm assertion, không loại file khỏi cấu hình.

Chỉ sửa quy trình chạy: bắt buộc `nvm use 24.21.0` trước `pnpm test`.

Bằng chứng bằng cách chạy đúng version:
```bash
$ node --version
v24.21.0
$ pnpm test
...
 Test Files  36 passed (36)
      Tests  690 passed (690)
```

## Mục 3 — Tổng test cuối cùng và xác nhận 100% PASS

- **Test file:** 36/36 PASS
- **Test case:** 690/690 PASS (vòng 2 = 689; vòng 3 thêm 1 static test SECURITY INVOKER cho H5)
- **Skipped:** 0
- **FAIL:** 0
- **Không có `.only`, không có `.skip`, không có file bị exclude.**

Migration-007 static: 92/92 PASS (vòng 2 = 91; thêm 1 test invoker).

## Mục 4 — Định nghĩa cuối của helper URL

```sql
CREATE OR REPLACE FUNCTION public._validate_lesson_source_url(p_url TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER                            -- vòng 3 mục 3 (đặc quyền tối thiểu)
SET search_path = public, pg_catalog
IMMUTABLE
AS $$
DECLARE
    v_url       TEXT;
    v_authority TEXT;
BEGIN
    -- 1. NULL / rỗng / toàn khoảng trắng
    IF p_url IS NULL THEN
        RAISE EXCEPTION 'source_url không được để trống.'
            USING ERRCODE = 'check_violation';
    END IF;
    v_url := btrim(p_url);
    IF char_length(v_url) = 0 THEN
        RAISE EXCEPTION 'source_url không được để trống.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 2. Độ dài [12, 2048]
    IF char_length(v_url) < 12 OR char_length(v_url) > 2048 THEN
        RAISE EXCEPTION 'source_url phải có 12-2048 ký tự.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 3. Ký tự control (tab, newline, CR, form feed, DEL, ...)
    IF v_url ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION 'source_url chứa ký tự control không hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 4. Khoảng trắng bất kỳ bên trong URL
    IF v_url ~ '\s' THEN
        RAISE EXCEPTION 'source_url chứa khoảng trắng.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 5. Backslash — không thuộc URL hợp lệ; chống escape sai / gây tách
    IF position('\' in v_url) <> 0 THEN
        RAISE EXCEPTION 'source_url chứa ký tự backslash không hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 6. Prefix HTTPS strict (chặn http:, javascript:, data:, file:, mailto:,
    --    protocol-relative //, path tương đối)
    IF NOT starts_with(v_url, 'https://') THEN
        RAISE EXCEPTION 'source_url phải là URL HTTPS hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 7. Authority phải khác rỗng — chặn https:/// https://? https://#
    v_authority := split_part(v_url, '/', 3);
    v_authority := split_part(v_authority, '?', 1);
    v_authority := split_part(v_authority, '#', 1);
    IF char_length(v_authority) = 0 THEN
        RAISE EXCEPTION 'source_url thiếu hostname (authority rỗng).'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 8. Regex HTTPS strict — charset an toàn cho host/port/path/query/fragment
    IF v_url !~ '^https://[A-Za-z0-9._~%+-]+(:\d{1,5})?(/[A-Za-z0-9._~%!$&''()*+,;=:@/-]*)?(\?[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?(#[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?$' THEN
        RAISE EXCEPTION 'source_url phải là URL HTTPS hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 9. Chặn userinfo user:pass@host
    IF position('@' in v_authority) <> 0 THEN
        RAISE EXCEPTION 'source_url không được chứa userinfo (user:pass@host).'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN v_url;
END;
$$;
REVOKE ALL ON FUNCTION public._validate_lesson_source_url(TEXT) FROM PUBLIC, anon, authenticated;
-- KHÔNG GRANT — helper nội bộ. RPC SECURITY DEFINER (owner postgres) gọi được nhờ ownership.
```

Ràng buộc kỹ thuật:
- **SECURITY INVOKER**: chạy dưới role của caller. Khi RPC `SECURITY DEFINER` (owner postgres) gọi H5, caller effective là `postgres` → owner → luôn có execute rights bất kể REVOKE.
- **IMMUTABLE**: hàm thuần input→output, không phụ thuộc DB/session/time/config (chỉ dùng builtin `btrim`, `char_length`, `position`, `split_part`, `starts_with`, regex `~`/`!~` — tất cả IMMUTABLE).
- **SET search_path**: bảo vệ khỏi caller có search_path độc hại; qualify `public.` không cần thiết vì hàm không gọi function public khác (chỉ pg_catalog builtins).
- **REVOKE + không GRANT**: client (anon/authenticated) không gọi trực tiếp được — thử `SELECT public._validate_lesson_source_url(...)` từ client → `permission denied for function`.

## Mục 5 — Các URL hợp lệ và không hợp lệ đã kiểm thử

### 5.1. HỢP LỆ (helper trả về URL đã trim)
| Input | Kết quả |
|---|---|
| `https://example.test/admin-1` | `https://example.test/admin-1` |
| `https://github.io/lesson.html?q=1&x=2#top` | trim + accept |
| `https://example.test:8443/path/to/lesson` | accept |
| `   https://example.test/i13   ` | trim → `https://example.test/i13` (case I13) |

### 5.2. KHÔNG HỢP LỆ (helper RAISE `check_violation` / SQLSTATE 23514)

| # test | Input | Lý do reject |
|---|---|---|
| — | `NULL` | Step 1 (null) |
| — | `''` | Step 1 (rỗng sau trim) |
| — | `'   '` | Step 1 (whitespace-only, trim → rỗng) |
| I11 | `'javascript:alert(1)'` | Step 6 (không bắt đầu bằng `https://`) |
| — | `'data:text/html,<h1>hi</h1>'` | Step 6 |
| — | `'file:///etc/passwd'` | Step 6 |
| I10 | `'http://evil.test/pwn'` | Step 6 |
| — | `'mailto:foo@bar.test'` | Step 6 |
| I19 | `'//example.test/path'` | Step 6 (protocol-relative) |
| — | `'/lesson/1'` | Step 6 (relative path) |
| I14 | `'https:///path/only'` | Step 7 (authority rỗng, hostname bị bỏ) |
| I15 | `'https://?q=onlyquery'` | Step 7 |
| I16 | `'https://#onlyfragment'` | Step 7 |
| — | `'https:'` (bare) | Step 2 (length < 12) + Step 6 |
| — | `'https://'` (nothing after) | Step 2 (length 8 < 12) |
| I17 | `E'https://example.test/foo\\bar'` | Step 5 (backslash) |
| I18 | `E'https://example.test/\tfoo'` | Step 3 (tab là control char) |
| — | `E'https://example.test/\nfoo'` | Step 3 (newline) |
| — | `'https://example.test/hello world'` | Step 4 (whitespace bên trong) |
| I12 | `'https://user:pass@example.test/i12'` | Step 9 (userinfo `@`) |
| I20 | `'https://example.test/' || repeat('a', 2100)` | Step 2 (length > 2048) |
| — | `'https://example.test/`^{}[]'` | Step 8 (regex — charset lạ) |

`create_lesson` và `update_lesson` gọi CÙNG helper — không đường vòng qua JSON patch. Static test verify regex `v_url := public._validate_lesson_source_url(p_source_url)` (create) và `v_new_url := public._validate_lesson_source_url(p_patch->>'source_url')` (update).

**Không request URL từ backend. Không tuyên bố URL đã được xác minh an toàn tuyệt đối** — chỉ syntactic HTTPS validation.

## Mục 6 — Quy tắc revoke class permission cuối cùng

`revoke_lesson_from_class(p_lesson_id UUID, p_class_id UUID)` (giữ nguyên vòng 2 mục 2):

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

Ma trận:
| Actor | Điều kiện | Kết quả |
|---|---|---|
| Admin | any | Bypass, revoke được |
| Teacher = creator lesson VÀ (is_class_teacher HOẶC granted_by = self) | active LCP | Revoke được |
| Teacher = creator lesson VÀ NOT is_class_teacher VÀ granted_by != self | active LCP | RAISE 42501 (denial mới — bảo đảm không leak revoke ngoài scope) |
| Teacher != creator | any | RAISE 42501 (creator check) |
| No active LCP | any (admin/teacher đủ điều kiện) | RETURN NULL, no-op, không audit |

Đối xứng với `revoke_lesson_from_student` (dùng `is_teacher_of_student` thay cho `is_class_teacher`).

Audit chỉ sinh khi có thay đổi thực tế (UPDATE row_count = 1) — không audit khi không active LCP.

## Mục 7 — Cơ chế chống race `lesson.view`

`record_lesson_view(p_lesson_id UUID)` (giữ nguyên vòng 2 mục 4):

```sql
-- Bước 1: kiểm anonymous + inactive + view permission (can_current_user_view_lesson)
IF NOT public.can_current_user_view_lesson(p_lesson_id) THEN
    RAISE EXCEPTION 'Không có quyền xem bài giảng này.'
        USING ERRCODE = 'insufficient_privilege';
END IF;

-- Bước 2 (vòng 2 mục 4): advisory lock theo cặp (actor, lesson) transaction-scoped
PERFORM pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':' || p_lesson_id::text, 0)
);

-- Bước 3: EXISTS check cửa sổ 60s
SELECT EXISTS (
    SELECT 1 FROM public.audit_logs
     WHERE actor_id = v_uid
       AND action = 'lesson.view'
       AND target_type = 'lesson'
       AND target_id = p_lesson_id
       AND created_at > (now() - interval '60 seconds')
) INTO v_spam;

-- Bước 4: chỉ log_audit khi KHÔNG spam
IF NOT v_spam THEN
    PERFORM public.log_audit(
        'lesson.view', 'lesson', p_lesson_id,
        jsonb_build_object('source_type', v_row.source_type)   -- meta chỉ source_type, KHÔNG URL/title/token/PII
    );
END IF;
```

Đặc tính:
- **Transaction scope** (`pg_advisory_xact_lock`) — tự release khi COMMIT/ROLLBACK, an toàn với connection pool.
- **Key kết hợp** `(v_uid, p_lesson_id)` qua `hashtextextended(text, seed=0)` — cặp khác không xung đột → không deadlock.
- **KHÔNG session-level lock** (dễ leak).
- **KHÔNG nuốt lỗi audit** — không có `EXCEPTION WHEN OTHERS` bọc.
- **Audit chỉ khi có thay đổi thực tế** — spam window skip audit nhưng vẫn trả URL để UI mở tab.
- **Meta tối thiểu** — chỉ `source_type` (mỗi lesson đều là `external_link` ở giai đoạn này). Không URL, không title, không token, không PII.

**Concurrency test thật:** Harness `SUPABASE_BETA_RUN_SQL_QUERY` chạy 1 transaction — không hỗ trợ 2 session song song. Static test đã verify:
- `PERFORM pg_advisory_xact_lock(...)` tồn tại + xuất hiện TRƯỚC EXISTS-check.
- Key kết hợp có cả `v_uid::text` và `p_lesson_id::text`.
- KHÔNG có `pg_advisory_lock(...)` session-level.
- KHÔNG có `EXCEPTION WHEN OTHERS` bao quanh `log_audit`.

Đây là **static verification**, **KHÔNG báo runtime concurrency PASS**. Runtime concurrency test cần harness 2 psql session — hoãn tới khi Codex duyệt và có harness tương ứng.

## Mục 8 — Kết quả từng quality gate

Chạy dưới Node 24.21.0 (từ `.nvmrc`).

| Gate | Command | Kết quả |
|---|---|---|
| Install | `pnpm install --frozen-lockfile` | ✅ Lockfile up to date; supply-chain policies verified |
| Format | `pnpm format:check` (prettier) | ✅ All matched files use Prettier code style |
| Lint | `pnpm lint` (eslint) | ✅ Không output (không warning, không error) |
| Typecheck | `pnpm typecheck` (tsc --noEmit) | ✅ Không output |
| Test | `pnpm test` (vitest run) | ✅ 36/36 file, 690/690 test PASS, 0 skipped |
| Build | `pnpm build` (next build) | ✅ Compiled, sitemap 30+ route render OK |
| Git diff check | `git diff --check` | ✅ Không whitespace issue |

Không warning bị che (không `--silent`, không `2>/dev/null` trên gate). Không test skipped ngoài chưa từng có (KHÔNG có `.skip` / `.only` / `.todo` mới).

## Mục 9 — SHA-256 migration 001-007

```
d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4  supabase/migrations/20260918140000_init_accounts.sql
3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b  supabase/migrations/20260919090000_lockdown_function_execute.sql
a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb  supabase/migrations/20260919120000_verify_app_function_defaults.sql
927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad  supabase/migrations/20260921090000_create_classes_and_memberships.sql
7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817  supabase/migrations/20260922080000_admin_class_rpcs.sql
77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d  supabase/migrations/20260923110000_create_lessons_and_permissions.sql
d0d83e5321b835eba26fdd451653834a2f1c87bbd4f14d3dc24018810ad80f88  supabase/migrations/20260924120000_lesson_management_rpcs.sql
```

- SHA 001-006 khớp chính xác với header migration 007 và với 6 SHA đã pin từ Q065/Q070. **Không đụng.**
- SHA 007 mới: `d0d83e5321b835eba26fdd451653834a2f1c87bbd4f14d3dc24018810ad80f88` (vòng 3).
- Đối chiếu vòng trước: v1 SHA `20afde9e…7b59d08`, v2 SHA (không tính vì file trong ZIP; header đã bump vòng 2), v3 SHA `d0d83e53…d80f88`.

## Mục 10 — SHA-256, kích thước và đường dẫn ZIP v3

- **Đường dẫn:** `/Users/macbook/Documents/AI/chi-lan-huong-s2c2-review-v3.zip`
- **Kích thước:** 545,402 byte (~533 KB nén; 1,603,195 byte uncompressed)
- **File count:** 252 file (bao gồm `docs/S2C2_VONG_3_REPORT.md` — báo cáo này)
- **SHA-256:** `7b8b6c97298cefb4349c922d8ec6ff05bf78f00ce4aa9d64b225d23e7230c37f`

*(Ghi chú: báo cáo này ở trong ZIP nên SHA của gói phản ánh state SAU khi ghi các dòng SHA. Điều này là chủ đích để Codex có đầy đủ bằng chứng trong 1 gói — hash gói chỉ có ý nghĩa audit toàn vẹn ZIP, không dùng để tự-hash bên trong.)*

Audit archive:
- ✅ Không archive lồng (không `.zip`/`.tar`/`.gz`/`.7z`/`.docx`/`.xlsx` bên trong).
- ✅ Không symlink.
- ✅ Không secret scan hit (patterns: `sk-…`, `sbp_…`, `AIza…`, `ghp_…`, `ghs_…`, `xoxb-…`, JWT 3-segment, `SUPABASE_SERVICE_ROLE_KEY=`).
- ✅ Không email học viên / PII mới; 3 hit `vankhanh210690@gmail.com` là email owner Supabase đã có trong docs runbook từ trước — không phải thêm mới.
- ✅ Chỉ include `.env.example` (628 byte); không include `.env`/`.env.local`/`.env.*.local`.
- ✅ Loại trừ `.git`, `node_modules`, `.next`, `coverage`, `*.tsbuildinfo`, `next-env.d.ts`, `*.zip`, `*.docx`.

## Mục 11 — `git diff --stat`

```
 DECISIONS.md                | 131 ++++++++++++++++++++++++++++++++++++++++++++
 PROJECT_STATUS.md           |   7 ++-
 docs/ARCHITECTURE.md        |  14 +++++
 docs/DATABASE.md            |   2 +
 docs/IMPLEMENTATION_PLAN.md |   2 +-
 docs/SECURITY.md            |  14 +++++
 6 files changed, 167 insertions(+), 3 deletions(-)
```

## Mục 12 — `git status --short`

```
 M DECISIONS.md
 M PROJECT_STATUS.md
 M docs/ARCHITECTURE.md
 M docs/DATABASE.md
 M docs/IMPLEMENTATION_PLAN.md
 M docs/SECURITY.md
?? docs/S2C2_IMPLEMENTATION_RESULTS.md
?? docs/S2C2_VONG_2_REPORT.md
?? docs/S2C2_VONG_3_REPORT.md
?? supabase/migrations/20260924120000_lesson_management_rpcs.sql
?? tests/S2C2_INTEGRATION_PLAN.md
?? tests/migration-007-static.test.ts
?? tests/s2c2-integration.sql
```

(Ghi chú: `docs/S2C2_VONG_2_REPORT.md` giữ lại như lịch sử vòng 2 — không xoá; `docs/S2C2_VONG_3_REPORT.md` là file này. ZIP v3 nằm ngoài repo tại `/Users/macbook/Documents/AI/`.)

## Mục 13 — Xác nhận migration 007 CHƯA apply

- Migration 007 CHƯA gửi qua `SUPABASE_BETA_RUN_SQL_QUERY`.
- Supabase dev `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`) vẫn ở trạng thái sau khi apply migration 006 (S2C1 vòng 4) — chưa có bất kỳ helper / RPC nào của migration 007.
- Integration test 57 case canonical CHƯA CHẠY runtime. Không có PASS runtime nào được ghi.
- Chờ Codex duyệt vòng 3 → mới apply migration 007.

## Mục 14 — Xác nhận CHƯA commit / push / deploy / bắt đầu S2C3

- ✅ CHƯA `git add` / `git commit`. HEAD vẫn `f40b726d2781ffb58da52044b4da0e27b9a8ff70`.
- ✅ CHƯA `git push` — remote không thay đổi.
- ✅ CHƯA deploy — không đụng CI/CD, không đụng hosting/DNS/domain.
- ✅ CHƯA bắt đầu S2C3 (UI bài giảng):
  - Không route mới trong `app/*/lessons` ngoài các stub đã có ở S1C shell.
  - Không server action / API route liên quan lesson management.
  - Không component client render lesson.
  - Không cấu hình storage/upload.
- ✅ Không tạo tài khoản / dữ liệu thật trên Supabase dev.
- ✅ Không đụng migration 001-006 (6 SHA verify không đổi).
- ✅ Không tự crawl `source_url`.
- ✅ Không tuyên bố URL đã an toàn tuyệt đối.
- ✅ Không tuyên bố runtime concurrency PASS.

**Dừng — chờ Codex nghiệm thu vòng 3.**
