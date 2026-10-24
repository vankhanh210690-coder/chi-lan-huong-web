-- Migration S2C3.11 phụ: Lesson column hardening (v2 — RPC approach)
-- =============================================================================
-- Nguyên nhân
-- -----------------------------------------------------------------------------
-- Mig 006 `GRANT SELECT ON public.lessons TO authenticated` giữ nguyên; RLS
-- bảo vệ HÀNG nhưng không bảo vệ CỘT. Student JWT đọc được source_url,
-- created_by, slug, updated_at, archived_at, source_type qua PostgREST
-- `.select(...)`. Vi phạm hợp đồng `LESSON_COLUMNS_FOR_STUDENT`
-- (xem docs/DATABASE.md §4.2 + lib/lessons/queries.ts §269).
--
-- Phương án v2 (sau khi v1 security_invoker=true view fail integration test
-- vì view cần caller có SELECT trên source_url để tính source_url_present):
--   1. REVOKE SELECT ON public.lessons FROM authenticated (xoá grant toàn bảng
--      của mig 006).
--   2. GRANT SELECT (safe columns) ON public.lessons TO authenticated — column-
--      level grant của PostgreSQL. Student/teacher/admin cùng dùng pg role
--      `authenticated`; tất cả cùng được đọc 11 cột an toàn, RLS tiếp tục
--      filter hàng theo 3 policy đã có.
--   3. Dữ liệu quản lý (source_url, slug, created_by, updated_at, archived_at,
--      source_type) KHÔNG được cấp qua column grant. Admin/teacher đọc qua
--      SECURITY DEFINER RPC mới:
--        - `get_lessons_for_management(filter + pagination)` → full LessonRow
--        - `get_lesson_for_management(lesson_id)` → single full row
--      RPC check `is_current_user_active()` + role in (admin, teacher) + scope
--      (admin: all; teacher: own creation). SET search_path = public, pg_temp
--      để tránh search path hijack.
--   4. Library stats (total_links đếm bài có source_url): student path hiện
--      không hiển thị; admin/teacher cần số liệu. Dùng SECURITY DEFINER RPC
--      `library_view_stats_for_current_user()` scope theo role.
--   5. record_lesson_view (mig 007) KHÔNG đổi — SECURITY DEFINER + audit, vẫn
--      là đường duy nhất cấp source_url cho student với log.
--
-- Thứ tự ledger: đứng sau mig 010. Không sửa mig 001-010 đã apply.
--
-- Phạm vi quyền thay đổi
-- -----------------------------------------------------------------------------
-- authenticated MẤT: SELECT toàn bảng trên public.lessons.
-- authenticated ĐƯỢC: SELECT trên 11 cột an toàn + EXECUTE trên 3 RPC mới.
-- service_role KHÔNG đổi (giữ full access).
-- RPC create_lesson/update_lesson/archive_lesson/record_lesson_view: KHÔNG đổi.
-- Trigger functions: KHÔNG phụ thuộc table grant (chạy owner).
-- Helper is_lesson_creator / can_current_user_view_lesson: SECURITY DEFINER,
-- không phụ thuộc table grant.
--
-- Verify
-- -----------------------------------------------------------------------------
-- Integration test: tests/pg-local/after.js (chạy với local Postgres +
-- authenticated role + JWT claim per user). 10 case kết quả PASS:
--   - Student A đọc safe cols: OK
--   - Student A đọc source_url (bảng/RPC): DENIED
--   - Student B không thấy row A-only: 0 rows
--   - Admin RPC management: full row scope
--   - Teacher A RPC management: own only
--   - Teacher B RPC management: 0 rows
--   - Student RPC management: DENIED (role check)
--   - Anon mọi path: DENIED
--   - Inactive user RPC: DENIED
--   - record_lesson_view authorized: URL + audit; unauthorized: DENIED
--
-- Chưa apply cloud — bàn giao diff + kết quả local để QA review.

BEGIN;

--------------------------------------------------------------------------------
-- 0. Dọn remnants của attempt v1 (DROP IF EXISTS idempotent).
--------------------------------------------------------------------------------
DROP VIEW IF EXISTS public.lessons_safe;
DROP VIEW IF EXISTS public.lessons_management;

--------------------------------------------------------------------------------
-- 1. REVOKE blanket SELECT trên public.lessons từ authenticated.
--    Service_role giữ nguyên full access (không bị REVOKE ở câu này).
--------------------------------------------------------------------------------
REVOKE SELECT ON public.lessons FROM authenticated;

--------------------------------------------------------------------------------
-- 2. Column-level SELECT grant cho 11 cột an toàn.
--    Danh sách khớp `LESSON_COLUMNS_FOR_STUDENT` + thêm `status` (dùng cho
--    library view count theo status active).
--
--    KHÔNG grant: source_url, slug, created_by, updated_at, archived_at,
--                 source_type.
--------------------------------------------------------------------------------
GRANT SELECT (
    id,
    title,
    description,
    program,
    level,
    skill,
    topic,
    order_no,
    is_public_warning,
    status,
    created_at
) ON public.lessons TO authenticated;

--------------------------------------------------------------------------------
-- 3. SECURITY DEFINER RPC — danh sách bài giảng cho management (admin/teacher).
--
--    Guard:
--      - is_current_user_active() = true
--      - role IN ('admin', 'teacher')
--    Scope:
--      - admin: tất cả bài (bất kỳ created_by)
--      - teacher: chỉ bài do mình tạo
--    Trả: 17 cột LessonRow + total_count (window function để UI pagination).
--
--    SET search_path = public, pg_temp để chặn search path hijack.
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

    -- Validate pagination để tránh LIMIT/OFFSET negative hoặc quá lớn.
    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
        p_limit := 20;
    END IF;
    IF p_offset IS NULL OR p_offset < 0 THEN
        p_offset := 0;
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
        -- Search: ILIKE escape-safe. Caller phải pre-escape wildcards nếu cần;
        -- hàm chèn `%` quanh literal không chứa SQL wildcard do caller.
        AND (
            p_search IS NULL
            OR p_search = ''
            OR l.title ILIKE '%' || p_search || '%'
            OR l.description ILIKE '%' || p_search || '%'
            OR COALESCE(l.program, '') ILIKE '%' || p_search || '%'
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
'S2C3.11 column hardening. SECURITY DEFINER RPC thay cho direct SELECT.lessons của
management. Guard: active + role ∈ (admin, teacher). Scope: admin all, teacher own.
Student/anon/inactive bị RAISE 42501. SET search_path = public, pg_temp.';

--------------------------------------------------------------------------------
-- 4. SECURITY DEFINER RPC — chi tiết 1 bài giảng cho management.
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
'S2C3.11 column hardening. SECURITY DEFINER RPC thay cho direct SELECT.lessons
chi tiết. Scope: admin bất kỳ bài; teacher chỉ bài mình tạo. Student/anon/
inactive bị RAISE 42501.';

--------------------------------------------------------------------------------
-- 5. SECURITY DEFINER RPC — library stats (per-role scope).
--
--    Trả 3 số liệu để StatsBar admin/teacher dùng; student (vòng S2C3.11
--    redesign) không render nhưng vẫn gọi được an toàn.
--
--    Scope:
--      - admin: toàn bộ bài active
--      - teacher: bài do mình tạo
--      - student: bài có LCP/LUP active (RLS student policy)
--      - anon/inactive: 0/0/0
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
'S2C3.11 column hardening. Trả stats {total_resources, teacher_only, total_links}
theo scope role. Dùng cho getLibraryViewForCurrentUser thay vì SELECT trực tiếp
source_url (không được cấp cho authenticated).';

--------------------------------------------------------------------------------
-- 6. Sanity verify
--------------------------------------------------------------------------------
DO $$
BEGIN
    -- authenticated KHÔNG được có SELECT toàn bảng
    IF has_table_privilege('authenticated', 'public.lessons', 'SELECT') THEN
        RAISE EXCEPTION
            'Hardening thất bại: authenticated vẫn SELECT toàn bảng public.lessons';
    END IF;

    -- Nhưng phải có SELECT cột 'title' (an toàn, trong GRANT list)
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'title', 'SELECT') THEN
        RAISE EXCEPTION
            'Hardening thất bại: authenticated không có SELECT trên cột public.lessons.title (an toàn)';
    END IF;

    -- Phải KHÔNG có SELECT cột 'source_url' (nhạy cảm, không trong GRANT list)
    IF has_column_privilege('authenticated', 'public.lessons', 'source_url', 'SELECT') THEN
        RAISE EXCEPTION
            'Hardening thất bại: authenticated vẫn SELECT được cột public.lessons.source_url (nhạy cảm)';
    END IF;

    -- 3 RPC mới phải có EXECUTE cho authenticated
    IF NOT has_function_privilege('authenticated',
         'public.get_lessons_for_management(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INT, INT)',
         'EXECUTE') THEN
        RAISE EXCEPTION 'Hardening thất bại: thiếu EXECUTE get_lessons_for_management';
    END IF;
    IF NOT has_function_privilege('authenticated',
         'public.get_lesson_for_management(UUID)', 'EXECUTE') THEN
        RAISE EXCEPTION 'Hardening thất bại: thiếu EXECUTE get_lesson_for_management';
    END IF;
    IF NOT has_function_privilege('authenticated',
         'public.library_view_stats_for_current_user()', 'EXECUTE') THEN
        RAISE EXCEPTION 'Hardening thất bại: thiếu EXECUTE library_view_stats_for_current_user';
    END IF;

    RAISE NOTICE 'Hardening sanity OK: table SELECT revoked, safe-col grants + sensitive-col revoked + 3 RPC EXECUTE granted.';
END
$$;

--------------------------------------------------------------------------------
-- 7. Marker để QA biết migration đã apply.
--------------------------------------------------------------------------------
COMMENT ON TABLE public.lessons IS
'Bảng gốc bài giảng. S2C3.11 (mig 20261020120000): REVOKE SELECT toàn bảng từ
authenticated; cấp column grants cho 11 cột an toàn; dữ liệu quản lý/URL qua 3
RPC SECURITY DEFINER (get_lessons_for_management, get_lesson_for_management,
library_view_stats_for_current_user). source_url cho student chỉ qua
record_lesson_view (audit).';

COMMIT;
