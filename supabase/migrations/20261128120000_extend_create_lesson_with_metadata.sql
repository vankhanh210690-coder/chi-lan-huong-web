-- Migration S2C3.12 — Extend `create_lesson` RPC with URL-import metadata
-- =============================================================================
-- MỤC TIÊU:
--   Gắn 9 cột metadata (vừa thêm ở mig 20261126120000) vào đường ghi
--   SECURITY DEFINER RPC `create_lesson`. Nếu không, admin wizard URL-import
--   không có cách nào persist exam_type/cefr_level/… vào DB.
--
-- CHIẾN LƯỢC:
--   - Postgres KHÔNG cho CREATE OR REPLACE FUNCTION khi signature khác.
--     → DROP old signature + CREATE new signature 19 param.
--   - New params BẮT BUỘC default NULL → caller cũ (10 param gọi theo tên) tiếp
--     tục chạy mà không crash. Zero-impact cho code hiện tại.
--   - Preserve audit meta: giữ nguyên slug + skill trong jsonb_build_object,
--     thêm exam_type + kind để audit trail phân biệt lesson VSTEP/CEFR.
--   - KHÔNG touch update_lesson — update flow chưa cần metadata (V1 chỉ tạo mới).
--   - KHÔNG touch 3 RPC Phase 1 — chúng chỉ đọc (SELECT), không ghi; các cột
--     mới sẽ null trong management view V1, UI đủ render không nhờ các cột này.
--
-- NGUYÊN TẮC:
--   - btrim + validate text field mới (exam_class_code, student_code,
--     cefr_level, language_code) tương đồng field cũ.
--   - Enum field bỏ qua giá trị rỗng → coerce NULL (khớp lessons.<col> CHECK
--     allow NULL).
--   - Range/pattern check đã có sẵn ở CHECK constraint DB — RPC chỉ rely vào
--     constraint raise (không duplicate logic).
--
-- PRECONDITION: mig 20261126120000 đã apply (9 cột metadata + CHECK đã tồn tại).
-- =============================================================================

BEGIN;

--------------------------------------------------------------------------------
-- 1. Drop old create_lesson signature (10 param).
--    Phải DROP vì thêm param mới = signature mới. Nếu CREATE OR REPLACE sẽ
--    raise "cannot change return type"-like error.
--------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_lesson(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN
);

--------------------------------------------------------------------------------
-- 2. Create new create_lesson với 19 param (10 cũ + 9 mới).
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
    p_is_public_warning BOOLEAN DEFAULT TRUE,
    -- Metadata mới (S2C3.12). Tất cả nullable + default NULL.
    p_exam_type         TEXT DEFAULT NULL,
    p_kind              TEXT DEFAULT NULL,
    p_task_number       INT  DEFAULT NULL,
    p_exam_date         DATE DEFAULT NULL,
    p_exam_class_code   TEXT DEFAULT NULL,
    p_cefr_level        TEXT DEFAULT NULL,
    p_unit_number       INT  DEFAULT NULL,
    p_student_code      TEXT DEFAULT NULL,
    p_language_code     TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_title              TEXT := btrim(coalesce(p_title, ''));
    v_slug               TEXT := lower(btrim(coalesce(p_slug, '')));
    v_desc               TEXT := CASE WHEN p_description IS NULL THEN NULL ELSE btrim(p_description) END;
    v_program            TEXT := CASE WHEN p_program     IS NULL THEN NULL ELSE btrim(p_program) END;
    v_level              TEXT := CASE WHEN p_level       IS NULL THEN NULL ELSE btrim(p_level) END;
    v_topic              TEXT := CASE WHEN p_topic       IS NULL THEN NULL ELSE btrim(p_topic) END;
    v_exam_class_code    TEXT;
    v_student_code       TEXT;
    v_url                TEXT;
    v_id                 UUID;
BEGIN
    PERFORM public._require_active_lesson_manager();

    v_url := public._validate_lesson_source_url(p_source_url);

    IF p_skill IS NULL OR char_length(btrim(p_skill)) = 0 THEN
        RAISE EXCEPTION 'Thiếu skill.'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    -- Normalize metadata text fields (btrim + coerce empty → NULL).
    v_exam_class_code := CASE
        WHEN p_exam_class_code IS NULL THEN NULL
        WHEN char_length(btrim(p_exam_class_code)) = 0 THEN NULL
        ELSE btrim(p_exam_class_code)
    END;
    v_student_code := CASE
        WHEN p_student_code IS NULL THEN NULL
        WHEN char_length(btrim(p_student_code)) = 0 THEN NULL
        ELSE upper(btrim(p_student_code))
    END;

    BEGIN
        INSERT INTO public.lessons
            (title, slug, description, program, level, skill, topic, order_no,
             source_type, source_url, is_public_warning, created_by, status,
             exam_type, kind, task_number, exam_date, exam_class_code,
             cefr_level, unit_number, student_code, language_code)
        VALUES
            (v_title, v_slug, v_desc, v_program, v_level, btrim(p_skill), v_topic, p_order_no,
             'external_link', v_url, COALESCE(p_is_public_warning, TRUE), auth.uid(), 'active',
             p_exam_type, p_kind, p_task_number, p_exam_date, v_exam_class_code,
             p_cefr_level, p_unit_number, v_student_code, p_language_code)
        RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'Slug đã tồn tại (không phân biệt hoa/thường).'
            USING ERRCODE = 'unique_violation';
    END;

    -- Audit meta mở rộng — kèm exam_type + kind cho phân loại. KHÔNG log title/URL.
    PERFORM public.log_audit(
        'lesson.create',
        'lesson',
        v_id,
        jsonb_build_object(
            'slug',      v_slug,
            'skill',     btrim(p_skill),
            'exam_type', p_exam_type,
            'kind',      p_kind
        )
    );
    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_lesson(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN,
    TEXT, TEXT, INT, DATE, TEXT, TEXT, INT, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_lesson(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN,
    TEXT, TEXT, INT, DATE, TEXT, TEXT, INT, TEXT, TEXT
) TO authenticated;

COMMENT ON FUNCTION public.create_lesson(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN,
    TEXT, TEXT, INT, DATE, TEXT, TEXT, INT, TEXT, TEXT
) IS
'S2C3.12 — Tạo bài giảng cho admin/teacher active. 19 param (10 gốc + 9 metadata
URL-import nullable). Metadata persisted vào các cột mới migration 20261126120000.
Audit meta chỉ slug/skill/exam_type/kind (KHÔNG URL/title). Trả UUID bài giảng.';

--------------------------------------------------------------------------------
-- 3. Sanity: hàm mới có EXECUTE cho authenticated.
--------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT has_function_privilege('authenticated',
        'public.create_lesson(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN, TEXT, TEXT, INT, DATE, TEXT, TEXT, INT, TEXT, TEXT)',
        'EXECUTE')
    THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không EXECUTE được create_lesson signature mới';
    END IF;
    RAISE NOTICE 'S2C3.12 sanity OK: create_lesson 19-param signature đã thay thế 10-param, EXECUTE cấp đúng.';
END
$$;

COMMIT;

-- =============================================================================
-- RECOVERY
-- =============================================================================
--
-- Rollback = DROP new signature + restore old signature. Thực hiện bằng
-- migration mới (không edit file này sau khi apply). Pseudo-code:
--
--   DROP FUNCTION IF EXISTS public.create_lesson(
--       TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN,
--       TEXT, TEXT, INT, DATE, TEXT, TEXT, INT, TEXT, TEXT
--   );
--   -- Rồi paste lại create_lesson 10-param gốc từ mig 20260924120000.
--
-- Chú ý: mọi row đã INSERT với metadata vẫn OK (các cột là nullable, không
-- ràng buộc RPC). Rollback chỉ ảnh hưởng ĐƯỜNG GHI tiếp theo (không được
-- metadata).
-- =============================================================================
