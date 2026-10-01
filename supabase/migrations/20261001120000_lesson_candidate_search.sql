--------------------------------------------------------------------------------
-- Migration 008 — Lesson candidate search RPC
-- (Codex S2C3.5 Platform — Picker Foundation vòng 1 → vòng 2)
--
-- Mục tiêu: cho phép giao diện cấp bài giảng thay thế việc dán UUID bằng
-- picker tìm kiếm học viên theo tên. Lớp picker tái sử dụng RLS `classes`
-- hiện có (listClasses + wrapper mỏng ở lib/lessons/candidates.ts), KHÔNG
-- cần RPC mới cho class. Student picker CẦN RPC riêng vì RLS `profiles`
-- chỉ cho admin + own → teacher không trực tiếp SELECT được profile của
-- student trong class mình phụ trách.
--
-- 1 RPC:
--
--   search_lesson_student_candidates(p_search, p_class_id, p_limit)
--
--     Admin + p_class_id IS NULL:
--       Tìm MỌI student active (role='student', is_active=TRUE),
--       KỂ CẢ student chưa thuộc bất kỳ class nào. Với student chưa
--       có membership active trong class active, class_ids=[] và
--       class_codes=[]. (Codex vòng 2 mục 3 — fix admin behavior.)
--
--     Admin + p_class_id có giá trị:
--       Chỉ student thuộc membership active trong class đó
--       (class phải active).
--
--     Teacher (có hoặc không có p_class_id):
--       Chỉ student membership active trong class active mà teacher
--       đang teach active. Nếu p_class_id, teacher phải pass
--       is_class_teacher(). Teacher KHÔNG thấy student chưa có
--       membership.
--
-- Vòng 2 sửa lỗi (Codex PASS WITH CHANGES REQUIRED):
--   - BYTE NUL (0x00) đã bị loại khỏi source: dùng `[[:cntrl:]]`
--     POSIX class thay vì bracket có byte control thật. PostgreSQL/
--     protocol tự reject NUL trước khi vào function (TEXT không chứa
--     NUL được); function chỉ cần chặn các control chars PostgreSQL
--     thực sự có thể nhận: tab, newline, CR, vertical tab, form feed,
--     DEL.
--   - Hard cap đầu vào dùng octet_length (byte) chứ không phải
--     char_length (ký tự). Sau btrim, giới hạn 100 CHARACTER (dùng
--     char_length + substring, hỗ trợ unicode tiếng Việt).
--   - Admin không bị INNER JOIN loại student chưa có class.
--
-- Bảo mật (Codex vòng 1):
--   - SECURITY DEFINER (cần bypass RLS profiles cho teacher scope).
--   - SET search_path = public, pg_catalog.
--   - STABLE (read-only).
--   - REVOKE ALL FROM PUBLIC, anon.
--   - GRANT EXECUTE TO authenticated (chỉ RPC — không grant helper).
--   - Guard: auth.uid() + is_current_user_active() + role ∈ {admin,teacher}.
--   - Validate input: btrim, octet_length ≤ 200, control char reject,
--     escape %/_/\ trước ILIKE, clamp limit [1, 50].
--   - Loại học viên trùng khi thuộc nhiều lớp (DISTINCT student_id).
--   - Sắp xếp ổn định.
--   - KHÔNG dynamic SQL.
--   - KHÔNG audit log (read-only search).
--   - KHÔNG trả email, phone, consent, role khác, user khác role.
--   - KHÔNG thay đổi migration 001-007.
--------------------------------------------------------------------------------

--------------------------------------------------------------------------------
-- 1. Helper nội bộ: _escape_ilike_literal(text) → text
--
--    Escape ký tự wildcard SQL ILIKE (%, _, \) để search string người dùng
--    gõ KHÔNG mở rộng wildcard ngoài ý muốn. Backslash escape FIRST (vì
--    nó là ký tự escape chính), sau đó % và _.
--
--    IMMUTABLE + INVOKER (pure string manipulation, không I/O).
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._escape_ilike_literal(p_value TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY INVOKER
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
    SELECT replace(replace(replace(
        COALESCE(p_value, ''),
        E'\\', E'\\\\'),
        '%', E'\\%'),
        '_', E'\\_');
$$;

REVOKE ALL ON FUNCTION public._escape_ilike_literal(TEXT) FROM PUBLIC, anon, authenticated;
-- Helper nội bộ — không grant cho client. RPC owner-postgres gọi được qua
-- ownership chain mặc định.

COMMENT ON FUNCTION public._escape_ilike_literal(TEXT)
    IS 'Helper escape wildcard ILIKE. INVOKER + IMMUTABLE. Không grant client.';

--------------------------------------------------------------------------------
-- 2. RPC: search_lesson_student_candidates(p_search, p_class_id, p_limit)
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_lesson_student_candidates(
    p_search   TEXT DEFAULT '',
    p_class_id UUID DEFAULT NULL,
    p_limit    INT  DEFAULT 20
)
RETURNS TABLE (
    student_id   UUID,
    display_name TEXT,
    class_ids    UUID[],
    class_codes  TEXT[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
DECLARE
    v_uid        UUID := auth.uid();
    v_role       TEXT;
    v_is_admin   BOOLEAN;
    v_search     TEXT;
    v_escaped    TEXT;
    v_pattern    TEXT;
    v_limit      INT;
    v_has_search BOOLEAN;
BEGIN
    /* ---- Guard: auth + active ---- */
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Chưa đăng nhập.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT role INTO v_role FROM public.profiles
     WHERE id = v_uid AND is_active = TRUE;

    IF v_role IS NULL THEN
        RAISE EXCEPTION 'Tài khoản không active.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_role NOT IN ('admin', 'teacher') THEN
        RAISE EXCEPTION 'Chỉ admin hoặc giáo viên mới tìm được học viên.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    v_is_admin := (v_role = 'admin');

    /* ---- Validate + normalize input ---- */

    /* Codex vòng 2 mục 2:
       - Hard cap ĐẦU VÀO đo bằng BYTE (octet_length) chống DoS từ chuỗi
         multi-byte dài. Reject nếu > 200 byte.
       - Sau btrim, giới hạn 100 CHARACTER (char_length + substring) để
         hỗ trợ tiếng Việt (1 ký tự Unicode có thể 2-3 byte).

       Codex vòng 2 mục 1:
       - Dùng POSIX character class `[[:cntrl:]]` để chặn control chars
         (tab, newline, CR, DEL…). KHÔNG dùng bracket chứa byte control
         thật trong source — PostgreSQL/protocol từ chối NUL (0x00)
         trước khi string đến function, nên không cần (và không được)
         có byte 0x00 trong migration source. */

    v_search := COALESCE(p_search, '');

    IF octet_length(v_search) > 200 THEN
        RAISE EXCEPTION 'Từ khóa tìm kiếm quá dài.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    IF v_search ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION 'Từ khóa tìm kiếm chứa ký tự không hợp lệ.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    v_search := btrim(v_search);
    IF char_length(v_search) > 100 THEN
        v_search := substring(v_search FROM 1 FOR 100);
    END IF;

    v_has_search := char_length(v_search) > 0;

    /* Limit: clamp [1, 50]. default 20. */
    v_limit := COALESCE(p_limit, 20);
    IF v_limit < 1 THEN
        v_limit := 1;
    ELSIF v_limit > 50 THEN
        v_limit := 50;
    END IF;

    /* Nếu teacher pass p_class_id, verify is_class_teacher().
       Admin với p_class_id → không bắt buộc teaching, nhưng vẫn giới hạn
       student thuộc class đó. */
    IF p_class_id IS NOT NULL AND NOT v_is_admin THEN
        IF NOT public.is_class_teacher(p_class_id) THEN
            RAISE EXCEPTION 'Giáo viên không phụ trách lớp này.'
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;

    /* ---- Build ILIKE pattern (nếu có search) ---- */
    IF v_has_search THEN
        v_escaped := public._escape_ilike_literal(v_search);
        v_pattern := '%' || v_escaped || '%';
    END IF;

    /* ---- Scope CTE (Codex vòng 2 mục 3 — admin behavior fix) ----

       Admin + p_class_id NULL:
         SELECT từ profiles only, KHÔNG require membership.
         LEFT JOIN để aggregate class list sau.

       Admin + p_class_id:
         INNER JOIN với membership active + class active + p_class_id.

       Teacher:
         INNER JOIN với membership active + class active + EXISTS teacher
         teaching cùng class. Teacher KHÔNG thấy student chưa thuộc lớp
         nào mình teach. */

    RETURN QUERY
    WITH candidate_students AS (
        SELECT p.id, p.full_name
          FROM public.profiles p
         WHERE p.role = 'student'
           AND p.is_active = TRUE
           AND (NOT v_has_search OR p.full_name ILIKE v_pattern ESCAPE E'\\')
    ),
    scoped AS (
        -- Admin + no class filter: profile-only, kể cả student chưa có class.
        SELECT cs.id AS sid, cs.full_name
          FROM candidate_students cs
         WHERE v_is_admin AND p_class_id IS NULL

        UNION

        -- Admin + class filter: student thuộc class đó active.
        SELECT DISTINCT cs.id AS sid, cs.full_name
          FROM candidate_students cs
          JOIN public.class_memberships sm
            ON sm.user_id = cs.id
           AND sm.membership_role = 'student'
           AND sm.status = 'active'
          JOIN public.classes c
            ON c.id = sm.class_id
           AND c.status = 'active'
         WHERE v_is_admin
           AND p_class_id IS NOT NULL
           AND sm.class_id = p_class_id

        UNION

        -- Teacher: student thuộc class active trong scope teacher.
        SELECT DISTINCT cs.id AS sid, cs.full_name
          FROM candidate_students cs
          JOIN public.class_memberships sm
            ON sm.user_id = cs.id
           AND sm.membership_role = 'student'
           AND sm.status = 'active'
          JOIN public.classes c
            ON c.id = sm.class_id
           AND c.status = 'active'
         WHERE NOT v_is_admin
           AND (p_class_id IS NULL OR sm.class_id = p_class_id)
           AND EXISTS (
                SELECT 1
                  FROM public.class_memberships tm
                  JOIN public.classes tc ON tc.id = tm.class_id
                 WHERE tm.user_id = v_uid
                   AND tm.membership_role = 'teacher'
                   AND tm.status = 'active'
                   AND tc.status = 'active'
                   AND tm.class_id = sm.class_id
           )
    ),
    /* Aggregate class info CHỈ trong scope — teacher không thấy class mình
       không phụ trách. Admin + p_class_id NULL thấy mọi class active student
       thuộc (nếu có). Admin + p_class_id: subquery giới hạn trong class đó. */
    aggregated AS (
        SELECT
            s.sid,
            COALESCE(NULLIF(btrim(s.full_name), ''), '(Chưa đặt tên)') AS display_name,
            COALESCE((
                SELECT array_agg(c2.id ORDER BY c2.code)
                  FROM public.class_memberships sm2
                  JOIN public.classes c2 ON c2.id = sm2.class_id
                 WHERE sm2.user_id = s.sid
                   AND sm2.membership_role = 'student'
                   AND sm2.status = 'active'
                   AND c2.status = 'active'
                   AND (p_class_id IS NULL OR sm2.class_id = p_class_id)
                   AND (
                        v_is_admin
                        OR EXISTS (
                            SELECT 1
                              FROM public.class_memberships tm2
                              JOIN public.classes tc2 ON tc2.id = tm2.class_id
                             WHERE tm2.user_id = v_uid
                               AND tm2.membership_role = 'teacher'
                               AND tm2.status = 'active'
                               AND tc2.status = 'active'
                               AND tm2.class_id = sm2.class_id
                        )
                   )
            ), ARRAY[]::UUID[]) AS class_ids_arr,
            COALESCE((
                SELECT array_agg(c3.code ORDER BY c3.code)
                  FROM public.class_memberships sm3
                  JOIN public.classes c3 ON c3.id = sm3.class_id
                 WHERE sm3.user_id = s.sid
                   AND sm3.membership_role = 'student'
                   AND sm3.status = 'active'
                   AND c3.status = 'active'
                   AND (p_class_id IS NULL OR sm3.class_id = p_class_id)
                   AND (
                        v_is_admin
                        OR EXISTS (
                            SELECT 1
                              FROM public.class_memberships tm3
                              JOIN public.classes tc3 ON tc3.id = tm3.class_id
                             WHERE tm3.user_id = v_uid
                               AND tm3.membership_role = 'teacher'
                               AND tm3.status = 'active'
                               AND tc3.status = 'active'
                               AND tm3.class_id = sm3.class_id
                        )
                   )
            ), ARRAY[]::TEXT[]) AS class_codes_arr
          FROM scoped s
    )
    SELECT
        a.sid,
        a.display_name,
        a.class_ids_arr,
        a.class_codes_arr
      FROM aggregated a
     ORDER BY a.display_name ASC, a.sid ASC
     LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.search_lesson_student_candidates(TEXT, UUID, INT)
    FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.search_lesson_student_candidates(TEXT, UUID, INT)
    TO authenticated;

COMMENT ON FUNCTION public.search_lesson_student_candidates(TEXT, UUID, INT)
    IS 'Picker student candidates cho cấp lesson. Admin + no class_id: mọi student active (kể cả chưa vào lớp). Admin + class_id: student thuộc class đó. Teacher: chỉ student thuộc class active mình phụ trách. search ILIKE escape wildcard, octet_length cap 200 + char_length cap 100, limit cap 50. Read-only, không audit.';
