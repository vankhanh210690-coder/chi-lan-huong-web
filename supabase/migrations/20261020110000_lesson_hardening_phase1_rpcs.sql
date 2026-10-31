-- Migration S2C3.11 — Lesson column hardening PHASE 1 (additive)
-- =============================================================================
-- Thuộc chuỗi hardening 2 phase (phương án A — additive-first):
--   • Phase 1 (file này, 20261020110000): bổ sung 3 SECURITY DEFINER RPC
--     + 1 DROP VIEW idempotent dọn tàn dư v1. KHÔNG thu hồi quyền SELECT
--     toàn bảng → code main đang chạy (dùng `.from("lessons").select(FULL)`
--     cho admin/teacher + `.select("program, source_url")` cho library)
--     TIẾP TỤC hoạt động.
--   • Phase 2 (20261020120000): REVOKE SELECT toàn bảng + GRANT 11 cột an toàn
--     + sanity DO. CHỈ apply sau khi code mới (dùng RPC) đã triển khai.
--
-- Phase 1 này **CHƯA đóng source_url exposure** (vẫn còn hở qua PostgREST
-- raw SELECT trên bảng `public.lessons`). Chỉ sau khi apply phase 2 + verify
-- runtime quyền (xem `tests/pg-local/after.js` matrix C) mới coi là đóng.
--
-- Phase 1 cũng **không mở thêm đường lộ source_url**: 3 RPC đều SECURITY
-- DEFINER + guard identity/active/role/scope + SET search_path = public,
-- pg_temp + REVOKE ALL FROM PUBLIC + GRANT EXECUTE TO authenticated. Student
-- gọi `get_lessons_for_management` → RAISE 42501.
--
-- Thứ tự ledger: đứng sau mig 010 (`20261016090000_catalog_grants_hardening`)
-- và trước phase 2 (20261020120000). KHÔNG sửa mig 001–010 đã apply.

BEGIN;

--------------------------------------------------------------------------------
-- 0. Dọn tàn dư attempt v1 (view security_invoker, bị fail integration test).
--    Idempotent: nếu view không tồn tại, DROP IF EXISTS không raise.
--------------------------------------------------------------------------------
DROP VIEW IF EXISTS public.lessons_safe;
DROP VIEW IF EXISTS public.lessons_management;

--------------------------------------------------------------------------------
-- 1. SECURITY DEFINER RPC — danh sách bài giảng cho management (admin/teacher).
--
--    Guard:
--      - auth.uid() IS NOT NULL + is_current_user_active() = true
--      - profiles.role ∈ ('admin', 'teacher')
--    Scope:
--      - admin: tất cả bài (bất kỳ created_by)
--      - teacher: chỉ bài do mình tạo
--    Trả: 17 cột LessonRow + total_count (window function để UI pagination).
--
--    SET search_path = public, pg_temp để chặn search path hijack.
--    REVOKE ALL FROM PUBLIC → anon KHÔNG được execute.
--    GRANT EXECUTE TO authenticated → chỉ user đã signin.
--
--    Student JWT gọi RPC này → trả về 42501 ở guard role (không rò lesson row
--    nào ra ngoài, kể cả SELECT trước khi raise vì raise chạy trước RETURN QUERY).
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_lessons_for_management(
    p_status           TEXT    DEFAULT 'all',
    p_skill            TEXT    DEFAULT 'all',
    p_search           TEXT    DEFAULT NULL,
    p_category_null    BOOLEAN DEFAULT FALSE,
    p_category_program TEXT    DEFAULT NULL,
    p_limit            INT     DEFAULT 20,
    p_offset           INT     DEFAULT 0
)
RETURNS TABLE (
    id                 UUID,
    title              TEXT,
    slug               TEXT,
    description        TEXT,
    program            TEXT,
    level              TEXT,
    skill              TEXT,
    topic              TEXT,
    order_no           INT,
    source_type        TEXT,
    source_url         TEXT,
    is_public_warning  BOOLEAN,
    status             TEXT,
    archived_at        TIMESTAMPTZ,
    created_by         UUID,
    created_at         TIMESTAMPTZ,
    updated_at         TIMESTAMPTZ,
    total_count        BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_role           TEXT;
    v_uid            UUID;
    v_search_escaped TEXT;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL OR NOT public.is_current_user_active() THEN
        RAISE EXCEPTION 'denied: inactive or missing profile'
            USING ERRCODE = '42501';
    END IF;

    SELECT p.role INTO v_role
      FROM public.profiles p
     WHERE p.id = v_uid;

    IF v_role NOT IN ('admin', 'teacher') THEN
        RAISE EXCEPTION 'denied: management requires admin or teacher role'
            USING ERRCODE = '42501';
    END IF;

    -- Validate pagination để tránh LIMIT/OFFSET negative hoặc quá lớn.
    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
        p_limit := 20;
    END IF;
    IF p_offset IS NULL OR p_offset < 0 THEN
        p_offset := 0;
    END IF;

    -- Finding F1 — escape ILIKE wildcards (\, %, _) ngay trong RPC để treat
    -- user input như literal. TS caller gửi `p_search` thô (không pre-escape),
    -- RPC single-escape ở đây → không có double-escape path.
    --
    -- Thuật toán khớp `lib/lessons/queries.ts::escapeIlike`:
    --   \  → \\     (replace trước nhất vì % / _ ở sau được escape bằng \)
    --   %  → \%
    --   _  → \_
    --
    -- PostgreSQL ILIKE mặc định dùng `\` làm escape char — không cần ESCAPE
    -- clause riêng. User search literal `%` / `_` / `\` sẽ match đúng.
    IF p_search IS NOT NULL AND p_search <> '' THEN
        v_search_escaped := replace(
            replace(
                replace(p_search, '\', '\\'),
                '%', '\%'
            ),
            '_', '\_'
        );
    ELSE
        v_search_escaped := NULL;
    END IF;

    RETURN QUERY
    SELECT
        l.id, l.title, l.slug, l.description, l.program, l.level, l.skill, l.topic,
        l.order_no, l.source_type, l.source_url, l.is_public_warning, l.status,
        l.archived_at, l.created_by, l.created_at, l.updated_at,
        COUNT(*) OVER()::BIGINT AS total_count
    FROM public.lessons AS l
    WHERE
        -- Status filter
        (p_status = 'all' OR l.status = p_status)
        -- Skill filter
        AND (p_skill = 'all' OR l.skill = p_skill)
        -- Category filter (discriminated: null program OR exact program match)
        AND (
            p_category_null = FALSE
            OR l.program IS NULL
        )
        AND (
            p_category_program IS NULL
            OR l.program = p_category_program
        )
        -- Search dùng v_search_escaped (literal-safe); NULL/'' skip filter.
        AND (
            v_search_escaped IS NULL
            OR l.title ILIKE '%' || v_search_escaped || '%'
            OR l.description ILIKE '%' || v_search_escaped || '%'
            OR COALESCE(l.program, '') ILIKE '%' || v_search_escaped || '%'
        )
        -- Role scope: admin all, teacher own
        AND (
            v_role = 'admin'
            OR l.created_by = v_uid
        )
    ORDER BY l.created_at DESC, l.id DESC
    LIMIT p_limit OFFSET p_offset;
END
$$;

REVOKE ALL ON FUNCTION public.get_lessons_for_management(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INT, INT)
    FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_lessons_for_management(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INT, INT)
    TO authenticated;

COMMENT ON FUNCTION public.get_lessons_for_management(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INT, INT) IS
'S2C3.11 column hardening phase 1. SECURITY DEFINER RPC thay cho direct SELECT
.lessons của management. Guard: active + role ∈ (admin, teacher). Scope: admin
all, teacher own. Student/anon/inactive bị RAISE 42501. SET search_path.';

--------------------------------------------------------------------------------
-- 2. SECURITY DEFINER RPC — chi tiết 1 bài giảng cho management.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_lesson_for_management(
    p_lesson_id UUID
)
RETURNS TABLE (
    id                 UUID,
    title              TEXT,
    slug               TEXT,
    description        TEXT,
    program            TEXT,
    level              TEXT,
    skill              TEXT,
    topic              TEXT,
    order_no           INT,
    source_type        TEXT,
    source_url         TEXT,
    is_public_warning  BOOLEAN,
    status             TEXT,
    archived_at        TIMESTAMPTZ,
    created_by         UUID,
    created_at         TIMESTAMPTZ,
    updated_at         TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_role TEXT;
    v_uid  UUID;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL OR NOT public.is_current_user_active() THEN
        RAISE EXCEPTION 'denied: inactive or missing profile'
            USING ERRCODE = '42501';
    END IF;

    SELECT p.role INTO v_role
      FROM public.profiles p
     WHERE p.id = v_uid;

    IF v_role NOT IN ('admin', 'teacher') THEN
        RAISE EXCEPTION 'denied: management requires admin or teacher role'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        l.id, l.title, l.slug, l.description, l.program, l.level, l.skill, l.topic,
        l.order_no, l.source_type, l.source_url, l.is_public_warning, l.status,
        l.archived_at, l.created_by, l.created_at, l.updated_at
    FROM public.lessons AS l
    WHERE l.id = p_lesson_id
      AND (v_role = 'admin' OR l.created_by = v_uid);
END
$$;

REVOKE ALL ON FUNCTION public.get_lesson_for_management(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_lesson_for_management(UUID) TO authenticated;

COMMENT ON FUNCTION public.get_lesson_for_management(UUID) IS
'S2C3.11 column hardening phase 1. SECURITY DEFINER RPC thay cho direct SELECT
.lessons chi tiết. Scope: admin bất kỳ bài; teacher chỉ bài mình tạo. Student/
anon/inactive bị RAISE 42501. SET search_path.';

--------------------------------------------------------------------------------
-- 3. SECURITY DEFINER RPC — library stats (per-role scope).
--
--    Trả 3 số liệu để StatsBar admin/teacher dùng; student (vòng S2C3.11
--    redesign) không render nhưng vẫn gọi được an toàn (trả scoped count).
--
--    Scope:
--      - admin: toàn bộ bài active
--      - teacher: bài do mình tạo
--      - student: bài có LCP/LUP active (RLS student policy)
--      - anon/inactive: 0/0/0 (không raise, trả safe default)
--
--    Lưu ý: RPC đọc `l.source_url IS NOT NULL` để count total_links; vì chạy
--    SECURITY DEFINER (owner = postgres), không phụ thuộc caller's column
--    grant. Chỉ trả BIGINT count, KHÔNG trả giá trị URL thật.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.library_view_stats_for_current_user()
RETURNS TABLE (
    total_resources BIGINT,
    teacher_only    BIGINT,
    total_links     BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_role TEXT;
    v_uid  UUID;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL OR NOT public.is_current_user_active() THEN
        RETURN QUERY SELECT 0::BIGINT, 0::BIGINT, 0::BIGINT;
        RETURN;
    END IF;

    SELECT p.role INTO v_role
      FROM public.profiles p
     WHERE p.id = v_uid;

    IF v_role = 'admin' THEN
        RETURN QUERY
        SELECT
            COUNT(*)::BIGINT                                        AS total_resources,
            0::BIGINT                                               AS teacher_only,
            COUNT(*) FILTER (WHERE l.source_url IS NOT NULL)::BIGINT AS total_links
        FROM public.lessons AS l
        WHERE l.status = 'active';
    ELSIF v_role = 'teacher' THEN
        RETURN QUERY
        SELECT
            COUNT(*)::BIGINT                                        AS total_resources,
            0::BIGINT                                               AS teacher_only,
            COUNT(*) FILTER (WHERE l.source_url IS NOT NULL)::BIGINT AS total_links
        FROM public.lessons AS l
        WHERE l.status = 'active'
          AND l.created_by = v_uid;
    ELSIF v_role = 'student' THEN
        RETURN QUERY
        SELECT
            COUNT(*)::BIGINT                                        AS total_resources,
            0::BIGINT                                               AS teacher_only,
            COUNT(*) FILTER (WHERE l.source_url IS NOT NULL)::BIGINT AS total_links
        FROM public.lessons AS l
        WHERE l.status = 'active'
          AND public.can_current_user_view_lesson(l.id);
    ELSE
        RETURN QUERY SELECT 0::BIGINT, 0::BIGINT, 0::BIGINT;
    END IF;
END
$$;

REVOKE ALL ON FUNCTION public.library_view_stats_for_current_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.library_view_stats_for_current_user() TO authenticated;

COMMENT ON FUNCTION public.library_view_stats_for_current_user() IS
'S2C3.11 column hardening phase 1. Trả stats {total_resources, teacher_only,
total_links} scoped theo role. CHỈ trả count BIGINT, không trả URL thật.
Dùng cho getLibraryViewForCurrentUser thay vì SELECT trực tiếp source_url.';

--------------------------------------------------------------------------------
-- 4. Sanity verify phase 1 — chỉ check 3 RPC được tạo + có EXECUTE cho
--    authenticated + KHÔNG có EXECUTE cho anon. KHÔNG kiểm has_table_privilege
--    vì phase 1 chưa thu hồi quyền SELECT toàn bảng.
--------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT has_function_privilege('authenticated',
         'public.get_lessons_for_management(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INT, INT)',
         'EXECUTE') THEN
        RAISE EXCEPTION 'Phase 1 sanity fail: thiếu EXECUTE get_lessons_for_management cho authenticated';
    END IF;
    IF NOT has_function_privilege('authenticated',
         'public.get_lesson_for_management(UUID)', 'EXECUTE') THEN
        RAISE EXCEPTION 'Phase 1 sanity fail: thiếu EXECUTE get_lesson_for_management cho authenticated';
    END IF;
    IF NOT has_function_privilege('authenticated',
         'public.library_view_stats_for_current_user()', 'EXECUTE') THEN
        RAISE EXCEPTION 'Phase 1 sanity fail: thiếu EXECUTE library_view_stats_for_current_user cho authenticated';
    END IF;

    -- anon KHÔNG được EXECUTE (REVOKE ALL FROM PUBLIC phải chặn)
    IF has_function_privilege('anon',
         'public.get_lessons_for_management(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INT, INT)',
         'EXECUTE') THEN
        RAISE EXCEPTION 'Phase 1 sanity fail: anon KHÔNG được execute get_lessons_for_management';
    END IF;
    IF has_function_privilege('anon',
         'public.library_view_stats_for_current_user()', 'EXECUTE') THEN
        RAISE EXCEPTION 'Phase 1 sanity fail: anon KHÔNG được execute library_view_stats';
    END IF;

    RAISE NOTICE 'Phase 1 sanity OK: 3 RPC tạo + EXECUTE cho authenticated (chỉ) + chưa thu hồi quyền table SELECT (chờ phase 2).';
END
$$;

COMMIT;
