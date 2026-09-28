--------------------------------------------------------------------------------
-- Migration 007 — RPC quản lý bài giảng + phân quyền + record_lesson_view
-- (Codex S2C2 vòng 1 → vòng 2 → vòng 3)
--
-- 8 RPC + 5 helper nội bộ:
--   Helpers (internal, không grant client):
--     _require_active_lesson_manager()             — admin OR teacher active
--     _require_lesson_owner_or_admin(uuid)         — admin OR lesson creator
--     _require_teacher_class_scope(uuid)           — admin bypass; teacher phải
--                                                    có membership teacher active
--                                                    trong class active
--     _require_teacher_student_scope(uuid)         — admin bypass; teacher phải
--                                                    có ≥ 1 class active chung
--                                                    với student active
--     _validate_lesson_source_url(text)            — (vòng 2 mục 3 → vòng 3
--                                                    mục 3-4) SECURITY INVOKER
--                                                    + IMMUTABLE. Validate
--                                                    strict HTTPS, chặn
--                                                    userinfo/control chars/
--                                                    whitespace/backslash/
--                                                    authority rỗng
--                                                    (`https:///`, `https://?`,
--                                                    `https://#`), length
--                                                    12..2048, trim.
--   RPCs (GRANT authenticated):
--     1. create_lesson(...)                        → UUID
--     2. update_lesson(id, expected_ts, patch)     → TIMESTAMPTZ (new updated_at)
--     3. archive_lesson(id)                        → UUID (idempotent)
--     4. grant_lesson_to_class(lesson_id, class_id)   → UUID (LCP.id)
--     5. revoke_lesson_from_class(lesson_id, class_id) → UUID (LCP.id)
--     6. grant_lesson_to_student(lesson_id, student_id) → UUID (LUP.id)
--     7. revoke_lesson_from_student(lesson_id, student_id) → UUID (LUP.id)
--     8. record_lesson_view(id)                    → TABLE(lesson_id UUID,
--                                                          title TEXT,
--                                                          source_url TEXT,
--                                                          is_public_warning BOOL)
--
-- NGUYÊN TẮC (Codex S2B1 vòng 1 → S2C2):
--   - SECURITY DEFINER + SET search_path = public, pg_catalog.
--   - Actor luôn lấy từ `auth.uid()`; không nhận `actor_id`/`created_by`/
--     `granted_by`/`revoked_by`/timestamps từ client.
--   - Nghiệp vụ + log_audit() cùng transaction. Lỗi audit → rollback.
--   - `REVOKE ALL FROM PUBLIC, anon, authenticated` cho mọi function.
--   - RPC public GRANT EXECUTE cho authenticated. Helper nội bộ KHÔNG grant.
--   - Không dynamic SQL. Không service-role trong đường ghi.
--   - Không hard delete. Không tự sao chép nội dung GitHub Pages.
--   - Không sửa migration 001-006:
--     001: d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4
--     002: 3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b
--     003: a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb
--     004: 927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad
--     005: 7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817
--     006: 77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d
--
-- QUY TẮC TEACHER REVOKE (Codex S2C2 mục 3.8 → vòng 2 mục 2):
--   Teacher được revoke LUP hoặc LCP của lesson mình tạo nếu:
--     (a) vẫn còn scope (student/class trong phạm vi teacher), HOẶC
--     (b) chính teacher là `granted_by` (kể cả sau khi bị gỡ khỏi lớp /
--         student rời lớp).
--   Vòng 2: `revoke_lesson_from_class` được refactor đối xứng với
--   `revoke_lesson_from_student` — giữ khả năng thu hồi permission mình cấp
--   ngay cả khi bản thân teacher không còn là teacher của class. Admin bypass.
--
-- ANTI-SPAM VIEW (Codex S2C2 mục 3.9 → vòng 2 mục 4):
--   Cửa sổ 60 giây / user / lesson. Trước cửa sổ kiểm tra, dùng
--   `pg_advisory_xact_lock(hashtextextended(uid || ':' || lesson_id, 0))` để
--   chống race: hai request đồng thời của cùng (actor, lesson) sẽ serial hoá
--   qua lock; các cặp khác vẫn chạy song song không deadlock. Lock giải phóng
--   khi COMMIT/ROLLBACK. Nếu đã có audit trong cửa sổ → SKIP audit, vẫn trả URL.
--
-- SOURCE URL VALIDATION (Codex S2C2 vòng 2 mục 3 → vòng 3 mục 3-4):
--   Cả `create_lesson` và `update_lesson` gọi helper `_validate_lesson_source_url`
--   — cùng một tuyến kiểm. URL bắt buộc HTTPS tuyệt đối, chặn `javascript:`,
--   `data:`, `file:`, `http:`, relative, userinfo `user:pass@`, control chars,
--   whitespace, backslash, authority rỗng (`https:///`, `https://?`, `https://#`,
--   `https:` bare), length ngoài [12, 2048]. Trim trước lưu. Không audit URL.
--   Vòng 3 chuyển helper sang SECURITY INVOKER (đặc quyền tối thiểu — hàm chỉ
--   xử lý chuỗi, không đọc/ghi DB); RPC SECURITY DEFINER vẫn gọi được nhờ
--   ownership. KHÔNG tự HTTP crawl. KHÔNG tuyên bố URL "đã an toàn tuyệt đối".
--
-- LOST UPDATE (Codex S2C2 mục 3.3):
--   update_lesson yêu cầu `p_expected_updated_at`. Nếu không khớp
--   `lessons.updated_at` hiện tại → conflict (`lock_not_available`).
--------------------------------------------------------------------------------

--------------------------------------------------------------------------------
-- H1. _require_active_lesson_manager
--     admin active OR teacher active. Dùng ở create_lesson (bất kỳ ai có
--     quyền tạo bài giảng).
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._require_active_lesson_manager()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
DECLARE
    v_uid    UUID := auth.uid();
    v_role   TEXT;
    v_active BOOLEAN;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Chưa đăng nhập.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    SELECT role, is_active INTO v_role, v_active
      FROM public.profiles WHERE id = v_uid;
    IF NOT FOUND OR v_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Tài khoản không active.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_role NOT IN ('admin', 'teacher') THEN
        RAISE EXCEPTION 'Chỉ admin hoặc giáo viên đang hoạt động được thực hiện thao tác này.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._require_active_lesson_manager() FROM PUBLIC, anon, authenticated;

--------------------------------------------------------------------------------
-- H2. _require_lesson_owner_or_admin(uuid)
--     Admin active hoặc caller = creator lesson. Dùng ở update/archive lesson.
--     Không kiểm lesson.status ở đây — RPC caller quyết.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._require_lesson_owner_or_admin(p_lesson_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
DECLARE
    v_uid     UUID := auth.uid();
    v_creator UUID;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Chưa đăng nhập.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_lesson_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu lesson_id.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF public.is_current_user_admin() THEN
        RETURN; -- admin bypass
    END IF;
    -- Non-admin: phải là teacher active + creator lesson.
    IF NOT EXISTS (
        SELECT 1 FROM public.profiles
         WHERE id = v_uid AND role = 'teacher' AND is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Chỉ admin hoặc giáo viên đang hoạt động được sửa bài giảng.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    SELECT created_by INTO v_creator
      FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy bài giảng.'
            USING ERRCODE = 'no_data_found';
    END IF;
    IF v_creator IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'Chỉ người tạo bài giảng hoặc admin mới được sửa.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._require_lesson_owner_or_admin(UUID) FROM PUBLIC, anon, authenticated;

--------------------------------------------------------------------------------
-- H3. _require_teacher_class_scope(uuid)
--     Admin active bypass. Teacher active phải có membership teacher active
--     trong class ACTIVE. Dùng ở grant/revoke class permission.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._require_teacher_class_scope(p_class_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Chưa đăng nhập.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_class_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu class_id.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF public.is_current_user_admin() THEN
        RETURN; -- admin bypass
    END IF;
    IF NOT public.is_current_user_active() THEN
        RAISE EXCEPTION 'Tài khoản không active.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT public.is_class_teacher(p_class_id) THEN
        RAISE EXCEPTION 'Giáo viên không phụ trách lớp này.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.classes
         WHERE id = p_class_id AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'Lớp không active.'
            USING ERRCODE = 'check_violation';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._require_teacher_class_scope(UUID) FROM PUBLIC, anon, authenticated;

--------------------------------------------------------------------------------
-- H4. _require_teacher_student_scope(uuid)
--     Admin active bypass. Teacher active phải có ≥ 1 class active chung
--     với student active (dùng is_teacher_of_student). Dùng ở grant student.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._require_teacher_student_scope(p_student_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Chưa đăng nhập.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_student_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu student_id.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF public.is_current_user_admin() THEN
        RETURN;
    END IF;
    IF NOT public.is_current_user_active() THEN
        RAISE EXCEPTION 'Tài khoản không active.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT public.is_teacher_of_student(p_student_id) THEN
        RAISE EXCEPTION 'Giáo viên không cùng lớp với học viên này.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._require_teacher_student_scope(UUID) FROM PUBLIC, anon, authenticated;

--------------------------------------------------------------------------------
-- H5. _validate_lesson_source_url(text) — Codex vòng 2 mục 3 → vòng 3 mục 3+4
--
-- Chính sách validation URL nguồn bài giảng, áp dụng cho CẢ create_lesson VÀ
-- update_lesson (không đường vòng qua p_patch).
--
-- Đặc quyền (Codex vòng 3 mục 3): SECURITY INVOKER + IMMUTABLE, chỉ xử lý
-- chuỗi, không đọc/ghi DB, không cần bypass RLS. REVOKE ALL FROM PUBLIC/anon/
-- authenticated + KHÔNG GRANT — client không gọi trực tiếp; các RPC
-- SECURITY DEFINER (owner postgres) gọi hàm này qua quyền owner. Không
-- schema-qualify caller-facing functions từ ngoài (helper là utility nội bộ).
--
-- RAISE (check_violation) nếu URL vi phạm bất kỳ điều nào (siết theo vòng 3):
--   1. NULL / rỗng / toàn khoảng trắng.
--   2. Độ dài (sau btrim) ngoài [12, 2048].
--   3. Có ký tự control (< U+0020, DEL) — chặn tab/newline/CR/form feed.
--   4. Có khoảng trắng bất kỳ (không cho phép space bên trong URL).
--   5. Có backslash `\` (giúp chặn URL bị escape sai/gây tách).
--   6. Không bắt đầu bằng 'https://' (chặn http:/javascript:/data:/file:/
--      mailto:/protocol-relative `//`/relative path).
--   7. Authority rỗng: `https:///…`, `https://?…`, `https://#…`, `https:` bare.
--   8. Regex HTTPS strict `^https://[A-Za-z0-9._~%+-]+(:\d{1,5})?...$` không
--      match — chống mọi ký tự lạ khác regex chưa liệt kê (unicode, dấu
--      backtick, ngoặc nhọn, v.v.).
--   9. Chứa userinfo `user:pass@host` — kiểm phần authority (split '/' idx 3)
--      không được có `@`.
--
-- KHÔNG tự HTTP request/crawl URL. KHÔNG tuyên bố URL "đã an toàn tuyệt đối";
-- chỉ xác nhận vượt qua chính sách định dạng HTTPS (syntactic).
--
-- Trả TEXT (URL sau btrim) để caller INSERT/UPDATE giá trị chuẩn hoá.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._validate_lesson_source_url(p_url TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER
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

    -- 2. Độ dài
    IF char_length(v_url) < 12 OR char_length(v_url) > 2048 THEN
        RAISE EXCEPTION 'source_url phải có 12-2048 ký tự.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 3. Ký tự control (bao gồm tab, newline, form feed, CR, DEL)
    IF v_url ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION 'source_url chứa ký tự control không hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 4. Khoảng trắng bất kỳ bên trong URL
    IF v_url ~ '\s' THEN
        RAISE EXCEPTION 'source_url chứa khoảng trắng.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 5. Backslash — không thuộc URL hợp lệ, dùng để gây tách/escape sai
    IF position('\' in v_url) <> 0 THEN
        RAISE EXCEPTION 'source_url chứa ký tự backslash không hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 6. Prefix HTTPS strict (chặn http:, javascript:, data:, file:, mailto:,
    --    protocol-relative //, path tương đối). starts_with rẻ hơn regex.
    IF NOT starts_with(v_url, 'https://') THEN
        RAISE EXCEPTION 'source_url phải là URL HTTPS hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 7. Authority phải khác rỗng (chặn https:/// https://? https://#).
    --    split_part('https://host/x', '/', 3) = 'host'; sau '://' cắt tại
    --    dấu '/', '?', '#' đầu tiên — nếu authority trống → vi phạm.
    v_authority := split_part(v_url, '/', 3);
    v_authority := split_part(v_authority, '?', 1);
    v_authority := split_part(v_authority, '#', 1);
    IF char_length(v_authority) = 0 THEN
        RAISE EXCEPTION 'source_url thiếu hostname (authority rỗng).'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 8. Regex HTTPS strict — chống ký tự lạ ngoài charset an toàn.
    IF v_url !~ '^https://[A-Za-z0-9._~%+-]+(:\d{1,5})?(/[A-Za-z0-9._~%!$&''()*+,;=:@/-]*)?(\?[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?(#[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?$' THEN
        RAISE EXCEPTION 'source_url phải là URL HTTPS hợp lệ.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- 9. Credential user:pass@host — sau split '/' idx 3 là authority.
    IF position('@' in v_authority) <> 0 THEN
        RAISE EXCEPTION 'source_url không được chứa userinfo (user:pass@host).'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN v_url;
END;
$$;
REVOKE ALL ON FUNCTION public._validate_lesson_source_url(TEXT) FROM PUBLIC, anon, authenticated;

--------------------------------------------------------------------------------
-- 1. create_lesson
--     Admin OR teacher active tạo lesson. created_by = auth.uid().
--     source_type luôn = 'external_link'. Status ban đầu luôn 'active'.
--     Trigger tg_validate_lesson_creator (migration 006) verify creator role.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_lesson(
    p_title             TEXT,
    p_slug              TEXT,
    p_description       TEXT DEFAULT NULL,
    p_program           TEXT DEFAULT NULL,
    p_level             TEXT DEFAULT NULL,
    p_skill             TEXT DEFAULT NULL,
    p_topic             TEXT DEFAULT NULL,
    p_order_no          INT DEFAULT NULL,
    p_source_url        TEXT DEFAULT NULL,
    p_is_public_warning BOOLEAN DEFAULT TRUE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_title   TEXT := btrim(coalesce(p_title, ''));
    v_slug    TEXT := lower(btrim(coalesce(p_slug, '')));
    v_desc    TEXT := CASE WHEN p_description IS NULL THEN NULL ELSE btrim(p_description) END;
    v_program TEXT := CASE WHEN p_program     IS NULL THEN NULL ELSE btrim(p_program) END;
    v_level   TEXT := CASE WHEN p_level       IS NULL THEN NULL ELSE btrim(p_level) END;
    v_topic   TEXT := CASE WHEN p_topic       IS NULL THEN NULL ELSE btrim(p_topic) END;
    v_url     TEXT;
    v_id      UUID;
BEGIN
    PERFORM public._require_active_lesson_manager();

    -- Codex vòng 2 mục 3: validation URL qua helper thống nhất, không rẽ nhánh.
    v_url := public._validate_lesson_source_url(p_source_url);

    IF p_skill IS NULL OR char_length(btrim(p_skill)) = 0 THEN
        RAISE EXCEPTION 'Thiếu skill.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    BEGIN
        INSERT INTO public.lessons
            (title, slug, description, program, level, skill, topic, order_no,
             source_type, source_url, is_public_warning, created_by, status)
        VALUES
            (v_title, v_slug, v_desc, v_program, v_level, btrim(p_skill), v_topic, p_order_no,
             'external_link', v_url, COALESCE(p_is_public_warning, TRUE), auth.uid(), 'active')
        RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'Slug đã tồn tại (không phân biệt hoa/thường).'
            USING ERRCODE = 'unique_violation';
    END;

    -- Meta audit KHÔNG chứa URL/title (chống PII/token leak vào audit_logs).
    -- Chỉ slug (server-normalized) + skill.
    PERFORM public.log_audit(
        'lesson.create',
        'lesson',
        v_id,
        jsonb_build_object('slug', v_slug, 'skill', btrim(p_skill))
    );
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_lesson(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.create_lesson(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN) TO authenticated;

--------------------------------------------------------------------------------
-- 2. update_lesson(p_lesson_id, p_expected_updated_at, p_patch JSONB)
--     Optimistic lock: chỉ update khi updated_at khớp expected.
--     JSONB patch whitelist: title, description, program, level, skill, topic,
--     order_no, source_url, is_public_warning. Payload rỗng → RAISE.
--     Lesson archived → RAISE (không sửa).
--     Trả TIMESTAMPTZ mới cho client dùng lần update kế tiếp.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_lesson(
    p_lesson_id           UUID,
    p_expected_updated_at TIMESTAMPTZ,
    p_patch               JSONB
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_allowed TEXT[] := ARRAY['title','description','program','level','skill','topic',
                              'order_no','source_url','is_public_warning'];
    v_key     TEXT;
    v_keys    TEXT[] := ARRAY[]::TEXT[];
    v_status  TEXT;
    v_old_ts  TIMESTAMPTZ;
    v_new_ts  TIMESTAMPTZ;
    v_rowcnt  INT;
    v_cur     public.lessons%ROWTYPE;
    v_new_title TEXT;
    v_new_desc  TEXT;
    v_new_prog  TEXT;
    v_new_level TEXT;
    v_new_skill TEXT;
    v_new_topic TEXT;
    v_new_order INT;
    v_new_url   TEXT;
    v_new_warn  BOOLEAN;
BEGIN
    IF p_lesson_id IS NULL OR p_expected_updated_at IS NULL THEN
        RAISE EXCEPTION 'Thiếu lesson_id hoặc expected_updated_at.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
        RAISE EXCEPTION 'Patch phải là JSON object.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    PERFORM public._require_lesson_owner_or_admin(p_lesson_id);

    -- Validate whitelist key
    FOR v_key IN SELECT jsonb_object_keys(p_patch) LOOP
        IF NOT (v_key = ANY(v_allowed)) THEN
            RAISE EXCEPTION 'Không được cập nhật trường: %', v_key
                USING ERRCODE = 'check_violation';
        END IF;
        v_keys := array_append(v_keys, v_key);
    END LOOP;
    IF array_length(v_keys, 1) IS NULL THEN
        RAISE EXCEPTION 'Patch rỗng — không có trường nào để cập nhật.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- Đọc snapshot hiện tại (đã qua policy admin/owner nên có quyền)
    SELECT * INTO v_cur FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy bài giảng.'
            USING ERRCODE = 'no_data_found';
    END IF;
    IF v_cur.status <> 'active' THEN
        RAISE EXCEPTION 'Bài giảng đã lưu trữ — không sửa được.'
            USING ERRCODE = 'check_violation';
    END IF;

    -- Optimistic lock check TRƯỚC khi UPDATE
    IF v_cur.updated_at IS DISTINCT FROM p_expected_updated_at THEN
        RAISE EXCEPTION 'Xung đột phiên bản — bài giảng đã được sửa ở phiên khác.'
            USING ERRCODE = 'lock_not_available';
    END IF;

    -- Chuẩn bị giá trị mới (giữ nguyên nếu key không có trong patch)
    v_new_title := v_cur.title;
    v_new_desc  := v_cur.description;
    v_new_prog  := v_cur.program;
    v_new_level := v_cur.level;
    v_new_skill := v_cur.skill;
    v_new_topic := v_cur.topic;
    v_new_order := v_cur.order_no;
    v_new_url   := v_cur.source_url;
    v_new_warn  := v_cur.is_public_warning;

    IF p_patch ? 'title' THEN
        IF jsonb_typeof(p_patch->'title') = 'null' THEN
            RAISE EXCEPTION 'Tiêu đề bài giảng không được để trống.' USING ERRCODE = 'check_violation';
        END IF;
        v_new_title := btrim(p_patch->>'title');
    END IF;
    IF p_patch ? 'description' THEN
        IF jsonb_typeof(p_patch->'description') = 'null' THEN v_new_desc := NULL;
        ELSE v_new_desc := btrim(p_patch->>'description'); END IF;
    END IF;
    IF p_patch ? 'program' THEN
        IF jsonb_typeof(p_patch->'program') = 'null' THEN v_new_prog := NULL;
        ELSE v_new_prog := btrim(p_patch->>'program'); END IF;
    END IF;
    IF p_patch ? 'level' THEN
        IF jsonb_typeof(p_patch->'level') = 'null' THEN v_new_level := NULL;
        ELSE v_new_level := btrim(p_patch->>'level'); END IF;
    END IF;
    IF p_patch ? 'skill' THEN
        IF jsonb_typeof(p_patch->'skill') = 'null' THEN
            RAISE EXCEPTION 'Skill không được để trống.' USING ERRCODE = 'check_violation';
        END IF;
        v_new_skill := btrim(p_patch->>'skill');
    END IF;
    IF p_patch ? 'topic' THEN
        IF jsonb_typeof(p_patch->'topic') = 'null' THEN v_new_topic := NULL;
        ELSE v_new_topic := btrim(p_patch->>'topic'); END IF;
    END IF;
    IF p_patch ? 'order_no' THEN
        IF jsonb_typeof(p_patch->'order_no') = 'null' THEN v_new_order := NULL;
        ELSE v_new_order := (p_patch->>'order_no')::INT; END IF;
    END IF;
    IF p_patch ? 'source_url' THEN
        IF jsonb_typeof(p_patch->'source_url') = 'null' THEN
            RAISE EXCEPTION 'source_url không được để trống.' USING ERRCODE = 'check_violation';
        END IF;
        v_new_url := public._validate_lesson_source_url(p_patch->>'source_url');
    END IF;
    IF p_patch ? 'is_public_warning' THEN
        IF jsonb_typeof(p_patch->'is_public_warning') = 'null' THEN
            RAISE EXCEPTION 'is_public_warning không được để trống.' USING ERRCODE = 'check_violation';
        END IF;
        v_new_warn := (p_patch->>'is_public_warning')::BOOLEAN;
    END IF;

    -- UPDATE với optimistic lock (double-check ở WHERE để chống race)
    UPDATE public.lessons
       SET title = v_new_title, description = v_new_desc, program = v_new_prog,
           level = v_new_level, skill = v_new_skill, topic = v_new_topic,
           order_no = v_new_order, source_url = v_new_url,
           is_public_warning = v_new_warn
     WHERE id = p_lesson_id
       AND updated_at = p_expected_updated_at
       AND status = 'active'
    RETURNING updated_at INTO v_new_ts;
    GET DIAGNOSTICS v_rowcnt = ROW_COUNT;
    IF v_rowcnt <> 1 THEN
        -- Có thể do lost update xảy ra sau optimistic check ở trên
        RAISE EXCEPTION 'Xung đột phiên bản — bài giảng đã được sửa ở phiên khác.'
            USING ERRCODE = 'lock_not_available';
    END IF;

    PERFORM public.log_audit(
        'lesson.update',
        'lesson',
        p_lesson_id,
        jsonb_build_object('keys_updated', to_jsonb(v_keys))
    );
    RETURN v_new_ts;
END;
$$;
REVOKE ALL ON FUNCTION public.update_lesson(UUID, TIMESTAMPTZ, JSONB) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.update_lesson(UUID, TIMESTAMPTZ, JSONB) TO authenticated;

--------------------------------------------------------------------------------
-- 3. archive_lesson(uuid)
--     Idempotent — nếu đã archived, RETURN mà không audit.
--     Trigger tg_validate_lesson_creator (migration 006) tự set archived_at.
--     Lesson không tồn tại → RAISE.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_lesson(p_lesson_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_status TEXT;
    v_rowcnt INT;
BEGIN
    IF p_lesson_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu lesson_id.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    PERFORM public._require_lesson_owner_or_admin(p_lesson_id);

    SELECT status INTO v_status FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy bài giảng.'
            USING ERRCODE = 'no_data_found';
    END IF;
    IF v_status = 'archived' THEN
        RETURN p_lesson_id; -- idempotent no-op, KHÔNG audit lặp
    END IF;

    UPDATE public.lessons SET status = 'archived'
     WHERE id = p_lesson_id AND status = 'active';
    GET DIAGNOSTICS v_rowcnt = ROW_COUNT;
    IF v_rowcnt <> 1 THEN
        RAISE EXCEPTION 'Không archive được bài giảng.'
            USING ERRCODE = 'no_data_found';
    END IF;

    PERFORM public.log_audit('lesson.archive', 'lesson', p_lesson_id, '{}'::jsonb);
    RETURN p_lesson_id;
END;
$$;
REVOKE ALL ON FUNCTION public.archive_lesson(UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.archive_lesson(UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 4. grant_lesson_to_class(p_lesson_id, p_class_id)
--     - Admin OR teacher active phụ trách class active (H3).
--     - Non-admin: lesson phải do caller tạo (H2 partial: check ownership).
--     - Duplicate active permission → RETURN existing id (idempotent, KHÔNG audit lặp).
--     - `granted_by = auth.uid()`. `granted_at` DEFAULT now().
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_lesson_to_class(
    p_lesson_id UUID,
    p_class_id  UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_creator UUID;
    v_uid     UUID := auth.uid();
    v_lcp_id  UUID;
BEGIN
    IF p_lesson_id IS NULL OR p_class_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu lesson_id hoặc class_id.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    PERFORM public._require_active_lesson_manager();
    PERFORM public._require_teacher_class_scope(p_class_id);

    -- Non-admin: phải là creator lesson
    SELECT created_by INTO v_creator FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy bài giảng.'
            USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.is_current_user_admin() AND v_creator IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'Chỉ người tạo bài giảng hoặc admin mới được cấp quyền.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Idempotent: nếu đã có active permission thì trả id đó
    SELECT id INTO v_lcp_id FROM public.lesson_class_permissions
     WHERE lesson_id = p_lesson_id AND class_id = p_class_id AND revoked_at IS NULL
     LIMIT 1;
    IF FOUND THEN
        RETURN v_lcp_id;
    END IF;

    -- INSERT — trigger tg_validate_lcp (migration 006) kiểm lesson/class active
    BEGIN
        INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
        VALUES (p_lesson_id, p_class_id, v_uid)
        RETURNING id INTO v_lcp_id;
    EXCEPTION WHEN unique_violation THEN
        -- Race: một transaction song song đã INSERT active. Lấy id đó, không audit lặp.
        SELECT id INTO v_lcp_id FROM public.lesson_class_permissions
         WHERE lesson_id = p_lesson_id AND class_id = p_class_id AND revoked_at IS NULL
         LIMIT 1;
        RETURN v_lcp_id;
    END;

    PERFORM public.log_audit(
        'lesson.permission.class.grant',
        'lesson_class_permission',
        v_lcp_id,
        jsonb_build_object('lesson_id', p_lesson_id, 'class_id', p_class_id)
    );
    RETURN v_lcp_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_lesson_to_class(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.grant_lesson_to_class(UUID, UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 5. revoke_lesson_from_class(p_lesson_id, p_class_id)
--     Codex vòng 2 mục 2 chỉnh quy tắc đối xứng với revoke_lesson_from_student:
--       - Admin bypass;
--       - Teacher: lesson mình tạo VÀ (class còn trong scope HOẶC
--         `granted_by = auth.uid()`). Đảm bảo teacher vẫn thu hồi được LCP
--         mình cấp sau khi bị gỡ khỏi lớp.
--     - Chỉ revoke active. Nếu không có active → no-op (không audit lặp).
--     - `revoked_by = auth.uid()`. `revoked_at` DEFAULT now().
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.revoke_lesson_from_class(
    p_lesson_id UUID,
    p_class_id  UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_lcp_id      UUID;
    v_creator     UUID;
    v_uid         UUID := auth.uid();
    v_grantor     UUID;
    v_still_scope BOOLEAN;
BEGIN
    IF p_lesson_id IS NULL OR p_class_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu lesson_id hoặc class_id.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    PERFORM public._require_active_lesson_manager();

    IF NOT public.is_current_user_admin() THEN
        SELECT created_by INTO v_creator FROM public.lessons WHERE id = p_lesson_id;
        IF NOT FOUND OR v_creator IS DISTINCT FROM v_uid THEN
            RAISE EXCEPTION 'Chỉ người tạo bài giảng hoặc admin mới được thu hồi.'
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        -- Cho phép nếu (class còn trong scope) HOẶC (chính teacher đã cấp).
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

    SELECT id INTO v_lcp_id FROM public.lesson_class_permissions
     WHERE lesson_id = p_lesson_id AND class_id = p_class_id AND revoked_at IS NULL
     LIMIT 1;
    IF NOT FOUND THEN
        -- Không có active permission → no-op, KHÔNG audit
        RETURN NULL;
    END IF;

    UPDATE public.lesson_class_permissions
       SET revoked_at = now(), revoked_by = v_uid
     WHERE id = v_lcp_id AND revoked_at IS NULL;

    PERFORM public.log_audit(
        'lesson.permission.class.revoke',
        'lesson_class_permission',
        v_lcp_id,
        jsonb_build_object('lesson_id', p_lesson_id, 'class_id', p_class_id)
    );
    RETURN v_lcp_id;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_lesson_from_class(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.revoke_lesson_from_class(UUID, UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 6. grant_lesson_to_student(p_lesson_id, p_student_id)
--     - Admin OR teacher active (H1).
--     - Non-admin: lesson do mình tạo VÀ student trong scope (H4).
--     - Idempotent duplicate active.
--     - Trigger tg_validate_lup (migration 006) verify student active.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_lesson_to_student(
    p_lesson_id  UUID,
    p_student_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_creator UUID;
    v_uid     UUID := auth.uid();
    v_lup_id  UUID;
BEGIN
    IF p_lesson_id IS NULL OR p_student_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu lesson_id hoặc student_id.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    PERFORM public._require_active_lesson_manager();
    PERFORM public._require_teacher_student_scope(p_student_id);

    -- Non-admin phải là creator
    SELECT created_by INTO v_creator FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy bài giảng.'
            USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.is_current_user_admin() AND v_creator IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'Chỉ người tạo bài giảng hoặc admin mới được cấp quyền.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT id INTO v_lup_id FROM public.lesson_user_permissions
     WHERE lesson_id = p_lesson_id AND user_id = p_student_id AND revoked_at IS NULL
     LIMIT 1;
    IF FOUND THEN
        RETURN v_lup_id;
    END IF;

    BEGIN
        INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
        VALUES (p_lesson_id, p_student_id, v_uid)
        RETURNING id INTO v_lup_id;
    EXCEPTION WHEN unique_violation THEN
        SELECT id INTO v_lup_id FROM public.lesson_user_permissions
         WHERE lesson_id = p_lesson_id AND user_id = p_student_id AND revoked_at IS NULL
         LIMIT 1;
        RETURN v_lup_id;
    END;

    PERFORM public.log_audit(
        'lesson.permission.user.grant',
        'lesson_user_permission',
        v_lup_id,
        jsonb_build_object('lesson_id', p_lesson_id, 'user_id', p_student_id)
    );
    RETURN v_lup_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_lesson_to_student(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.grant_lesson_to_student(UUID, UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 7. revoke_lesson_from_student(p_lesson_id, p_student_id)
--     Codex vòng 1 mục 3.8 chọn quy tắc:
--       - Admin bypass;
--       - Teacher: lesson mình tạo VÀ (student còn trong scope H4 HOẶC
--         `granted_by = auth.uid()`). Đảm bảo teacher vẫn thu hồi được LUP
--         mình cấp khi student đã rời lớp.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.revoke_lesson_from_student(
    p_lesson_id  UUID,
    p_student_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_lup_id      UUID;
    v_creator     UUID;
    v_uid         UUID := auth.uid();
    v_grantor     UUID;
    v_still_scope BOOLEAN;
BEGIN
    IF p_lesson_id IS NULL OR p_student_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu lesson_id hoặc student_id.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    PERFORM public._require_active_lesson_manager();

    IF NOT public.is_current_user_admin() THEN
        SELECT created_by INTO v_creator FROM public.lessons WHERE id = p_lesson_id;
        IF NOT FOUND OR v_creator IS DISTINCT FROM v_uid THEN
            RAISE EXCEPTION 'Chỉ người tạo bài giảng hoặc admin mới được thu hồi.'
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        -- Cho phép nếu (student còn trong scope) HOẶC (chính teacher đã cấp).
        v_still_scope := public.is_teacher_of_student(p_student_id);
        SELECT granted_by INTO v_grantor
          FROM public.lesson_user_permissions
         WHERE lesson_id = p_lesson_id AND user_id = p_student_id AND revoked_at IS NULL
         LIMIT 1;
        IF NOT v_still_scope AND (v_grantor IS DISTINCT FROM v_uid) THEN
            RAISE EXCEPTION 'Không có quyền thu hồi permission ngoài phạm vi.'
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;

    SELECT id INTO v_lup_id FROM public.lesson_user_permissions
     WHERE lesson_id = p_lesson_id AND user_id = p_student_id AND revoked_at IS NULL
     LIMIT 1;
    IF NOT FOUND THEN
        RETURN NULL; -- no-op, không audit
    END IF;

    UPDATE public.lesson_user_permissions
       SET revoked_at = now(), revoked_by = v_uid
     WHERE id = v_lup_id AND revoked_at IS NULL;

    PERFORM public.log_audit(
        'lesson.permission.user.revoke',
        'lesson_user_permission',
        v_lup_id,
        jsonb_build_object('lesson_id', p_lesson_id, 'user_id', p_student_id)
    );
    RETURN v_lup_id;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_lesson_from_student(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.revoke_lesson_from_student(UUID, UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 8. record_lesson_view(p_lesson_id)
--     Ghi audit `lesson.view` cùng transaction TRƯỚC khi trả URL.
--     Anti-spam 60s: nếu cùng actor + target đã có audit trong 60s qua → SKIP
--     audit (không ghi lặp), vẫn trả URL để UI mở tab.
--     Quyền:
--       - Anonymous → RAISE.
--       - Profile inactive → RAISE.
--       - can_current_user_view_lesson() phải TRUE. Helper này đã bao hàm:
--         admin bypass, teacher creator, student active + LUP/LCP active +
--         lesson active. Nếu FALSE → RAISE.
--     Metadata: chỉ lesson_id + source_type. KHÔNG log URL/token nhạy cảm.
--     Trả TABLE: lesson_id, title, source_url, is_public_warning.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_lesson_view(p_lesson_id UUID)
RETURNS TABLE (
    lesson_id         UUID,
    title             TEXT,
    source_url        TEXT,
    is_public_warning BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_uid       UUID := auth.uid();
    v_spam      BOOLEAN;
    v_row       public.lessons%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Chưa đăng nhập.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_lesson_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu lesson_id.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF NOT public.is_current_user_active() THEN
        RAISE EXCEPTION 'Tài khoản không active.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Đọc lesson (function SECURITY DEFINER bypass RLS)
    SELECT * INTO v_row FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy bài giảng.'
            USING ERRCODE = 'no_data_found';
    END IF;
    -- Kiểm quyền xem qua helper migration 006 (bao trọn admin/teacher/student).
    IF NOT public.can_current_user_view_lesson(p_lesson_id) THEN
        RAISE EXCEPTION 'Không có quyền xem bài giảng này.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Codex vòng 2 mục 4: chống race cùng (actor, lesson) tạo 2 audit song song.
    -- Advisory lock ở transaction scope — auto giải phóng khi COMMIT/ROLLBACK.
    -- Chỉ chặn cặp (actor, lesson) trùng; các cặp khác vẫn chạy song song.
    PERFORM pg_advisory_xact_lock(
        hashtextextended(v_uid::text || ':' || p_lesson_id::text, 0)
    );

    -- Anti-spam window 60s (cùng user + lesson).
    SELECT EXISTS (
        SELECT 1 FROM public.audit_logs
         WHERE actor_id = v_uid
           AND action = 'lesson.view'
           AND target_type = 'lesson'
           AND target_id = p_lesson_id
           AND created_at > (now() - interval '60 seconds')
    ) INTO v_spam;

    IF NOT v_spam THEN
        PERFORM public.log_audit(
            'lesson.view',
            'lesson',
            p_lesson_id,
            jsonb_build_object('source_type', v_row.source_type)
        );
    END IF;

    RETURN QUERY SELECT v_row.id, v_row.title, v_row.source_url, v_row.is_public_warning;
END;
$$;
REVOKE ALL ON FUNCTION public.record_lesson_view(UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.record_lesson_view(UUID) TO authenticated;

--------------------------------------------------------------------------------
-- COMMENT tổng kết
--------------------------------------------------------------------------------
COMMENT ON FUNCTION public.create_lesson(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN)
    IS 'RPC tạo lesson. Admin/teacher active. created_by=auth.uid(). Audit lesson.create.';
COMMENT ON FUNCTION public.update_lesson(UUID, TIMESTAMPTZ, JSONB)
    IS 'RPC sửa lesson với optimistic lock (expected_updated_at) + JSONB patch whitelist. Audit lesson.update.';
COMMENT ON FUNCTION public.archive_lesson(UUID)
    IS 'RPC archive lesson. Idempotent. Audit lesson.archive.';
COMMENT ON FUNCTION public.grant_lesson_to_class(UUID, UUID)
    IS 'RPC cấp lesson cho class active. Idempotent. Audit lesson.permission.class.grant.';
COMMENT ON FUNCTION public.revoke_lesson_from_class(UUID, UUID)
    IS 'RPC thu hồi permission class. Idempotent. Audit lesson.permission.class.revoke.';
COMMENT ON FUNCTION public.grant_lesson_to_student(UUID, UUID)
    IS 'RPC cấp lesson cho student active. Idempotent. Audit lesson.permission.user.grant.';
COMMENT ON FUNCTION public.revoke_lesson_from_student(UUID, UUID)
    IS 'RPC thu hồi LUP. Teacher revoke được nếu là creator + (còn scope OR granted_by=self). Audit lesson.permission.user.revoke.';
COMMENT ON FUNCTION public.record_lesson_view(UUID)
    IS 'RPC ghi lesson.view (anti-spam 60s) + trả URL. Không log URL/token nhạy cảm.';
