-- Migration S2C3.12 — Lesson metadata for URL-driven import
-- =============================================================================
-- MỤC TIÊU:
--   Mrs. Hương (teacher chủ lớp VSTEP CK1-51) có 3 pattern URL bài giảng trên
--   GitHub Pages của cô:
--     A. CEFR Unit:            `B2-Unit-1-fashion-matters-en`
--     B. VSTEP practice hub:   `vstep-writing-task1-practice`
--     C. VSTEP per-student result: `vstep-ck1-51-task1-result-A1-30.09.26`
--   Để UI/UX phân loại + filter đúng kiểu bài giảng, cần lưu metadata **tách
--   bạch** khỏi `title`/`description` (vốn là free text, không query được).
--
-- PHẠM VI MIG (chỉ schema, không touch RPC):
--   1. ADD 9 cột nullable vào `public.lessons` — tất cả là metadata trình bày
--      + lọc (KHÔNG chứa URL, không secret).
--   2. CHECK constraints — enum validation (nullable OR trong whitelist).
--   3. Partial index `(exam_type, kind, cefr_level) WHERE status='active'`
--      — tăng tốc lọc student UI.
--   4. GRANT SELECT 9 cột MỚI cho `authenticated` (Phase 2 S2C3.11 đã REVOKE
--      blanket SELECT → mọi cột mới phải cấp lại explicit).
--
-- NGOÀI PHẠM VI MIG (sẽ xử lý ở migration/RPC follow-up khi admin wizard dùng tới):
--   - KHÔNG thay đổi 3 SECURITY DEFINER RPC phase 1 (`get_lessons_for_management`,
--     `get_lesson_for_management`, `library_view_stats_for_current_user`) — chúng
--     return bộ cột cố định. Admin wizard (Day1-03) sẽ nhận metadata qua RPC
--     mới hoặc patch return type các RPC hiện có — tách migration cho dễ review.
--   - KHÔNG thay `LESSON_COLUMNS_FOR_STUDENT` constant — sẽ update ở Day3-01 khi
--     UI học viên thực sự dùng field mới (vẫn backwards-compatible vì existing
--     code không select những cột này).
--
-- TÍNH TƯƠNG THÍCH:
--   - Tất cả cột nullable → row cũ KHÔNG bị ảnh hưởng. Mọi RPC/query hiện có
--     tiếp tục chạy (chúng không đề cập cột mới nên không raise column-missing).
--   - Constraint CHECK với nullable value đều PASS khi cột = NULL (chuẩn SQL).
--   - Phase 2 REVOKE SELECT toàn bảng vẫn nguyên; column grants cho 11 cột cũ
--     giữ nguyên; mig này cấp THÊM 9 cột mới — không rò source_url.
--
-- NGUYÊN TẮC:
--   - Không break backward compatibility: cột mới nullable, không default giả.
--   - Không hardcode allowlist URL ở DB layer — việc parse slug + whitelist
--     domain thuộc application layer (Day1-02).
--   - Không mix business logic vào constraint: ví dụ KHÔNG ép `exam_type='vstep'
--     → task_number NOT NULL`, vì UI có thể để trống rồi admin điền sau.
--
-- KHÔNG SỬA mig 001-012 đã apply. Danh sách SHA Codex đã nghiệm thu nằm trong
-- `supabase/migrations/20260918140000_init_accounts.sql` + các mig sau.

BEGIN;

--------------------------------------------------------------------------------
-- 1. ADD COLUMN (tất cả nullable)
--
--    exam_type       — Loại kỳ thi mà bài giảng này phục vụ.
--    kind            — Vai trò bài giảng trong lộ trình học (lý thuyết / luyện / kết quả).
--    task_number     — Số thứ tự task (VSTEP writing task1/2, listening task1-4, …).
--    exam_date       — Ngày thi (áp dụng cho kind='result' — ngày chấm bài cụ thể).
--    exam_class_code — Mã lớp luyện thi (vd. 'CK1-51') — tách biệt classes.code.
--                      Hiện không FK sang classes.code vì mapping 1-nhiều: 1 bài
--                      giảng có thể dùng cho nhiều lớp qua LCP; exam_class_code
--                      chỉ là label hiển thị (vd. tiêu đề bài: "CK1-51 · Task 1").
--    cefr_level      — Bậc CEFR (A1..C2). Áp dụng cho CEFR Unit.
--    unit_number     — Số thứ tự unit trong giáo trình CEFR (Unit 1, 2, …).
--    student_code    — Mã slot học viên trong lớp (vd. 'A1' trong CK1-51).
--                      KHÁC `cefr_level` (A1) — đây là label slot (letter+number)
--                      do teacher đặt khi upload result; app KHÔNG parse ý nghĩa
--                      khác ngoài "khớp để trao quyền LUP".
--    language_code   — Ngôn ngữ nội dung ('en'|'vi') — hiện ngầm định 'en',
--                      dành chỗ nếu Mrs. Hương thêm bài tiếng Việt.
--------------------------------------------------------------------------------
ALTER TABLE public.lessons
    ADD COLUMN exam_type       TEXT,
    ADD COLUMN kind            TEXT,
    ADD COLUMN task_number     INT,
    ADD COLUMN exam_date       DATE,
    ADD COLUMN exam_class_code TEXT,
    ADD COLUMN cefr_level      TEXT,
    ADD COLUMN unit_number     INT,
    ADD COLUMN student_code    TEXT,
    ADD COLUMN language_code   TEXT;

--------------------------------------------------------------------------------
-- 2. CHECK constraints — enum whitelist cho các cột mới.
--    Pattern khớp constraint hiện có của `skill` / `status` / `source_type`.
--    Tất cả đều NULL-safe (nullable column + CHECK pass khi value NULL).
--------------------------------------------------------------------------------
ALTER TABLE public.lessons
    ADD CONSTRAINT lessons_exam_type_whitelist CHECK (
        exam_type IS NULL OR exam_type IN ('vstep', 'cefr', 'generic')
    ),
    ADD CONSTRAINT lessons_kind_whitelist CHECK (
        kind IS NULL OR kind IN ('practice', 'unit', 'result', 'generic')
    ),
    ADD CONSTRAINT lessons_task_number_range CHECK (
        task_number IS NULL OR (task_number BETWEEN 1 AND 8)
    ),
    ADD CONSTRAINT lessons_cefr_level_whitelist CHECK (
        cefr_level IS NULL OR cefr_level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')
    ),
    ADD CONSTRAINT lessons_unit_number_positive CHECK (
        unit_number IS NULL OR unit_number >= 1
    ),
    ADD CONSTRAINT lessons_language_code_whitelist CHECK (
        language_code IS NULL OR language_code IN ('en', 'vi')
    ),
    -- exam_class_code: mã lớp theo convention 'CK<digit>-<digits>' hoặc free text
    -- ngắn (tối đa 40 ký tự). Để lỏng hơn classes.code vì teacher có thể dùng
    -- label hiển thị khác với code chính thức (vd. 'B2-weekend' cho lớp luyện).
    ADD CONSTRAINT lessons_exam_class_code_len CHECK (
        exam_class_code IS NULL OR
        (char_length(btrim(exam_class_code)) BETWEEN 1 AND 40
         AND exam_class_code = btrim(exam_class_code))
    ),
    -- student_code: pattern [A-Z]\d+ dài tối đa 10 ký tự (vd. 'A1', 'B99').
    ADD CONSTRAINT lessons_student_code_pattern CHECK (
        student_code IS NULL OR student_code ~ '^[A-Z][0-9]{1,9}$'
    );

--------------------------------------------------------------------------------
-- 3. Partial index phục vụ filter học viên theo (exam_type, kind, cefr_level).
--    WHERE status='active' để index nhỏ + bỏ qua bài archived.
--    INCLUDE nothing — index chỉ cho predicate filter; sort/join vẫn qua
--    index chính (created_at desc).
--------------------------------------------------------------------------------
CREATE INDEX lessons_metadata_filter_idx
    ON public.lessons (exam_type, kind, cefr_level)
    WHERE status = 'active';

--------------------------------------------------------------------------------
-- 4. Column grants — 9 cột MỚI cho `authenticated`.
--
--    Phase 2 S2C3.11 (mig 20261020120000) REVOKE SELECT toàn bảng từ
--    authenticated + GRANT 11 cột an toàn. Mọi cột thêm sau phase 2 PHẢI cấp
--    lại explicit, nếu không authenticated sẽ bị `permission denied for column`.
--
--    Tất cả 9 cột đều là metadata trình bày + lọc — KHÔNG phải secret, KHÔNG
--    phải path/URL. An toàn cho student xem.
--------------------------------------------------------------------------------
GRANT SELECT (
    exam_type,
    kind,
    task_number,
    exam_date,
    exam_class_code,
    cefr_level,
    unit_number,
    student_code,
    language_code
) ON public.lessons TO authenticated;

--------------------------------------------------------------------------------
-- 5. Sanity verify — bảo đảm grants + check hiệu lực sau COMMIT.
--------------------------------------------------------------------------------
DO $$
BEGIN
    -- 5.1. Mỗi cột mới đều có SELECT cho authenticated.
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'exam_type', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT được cột exam_type';
    END IF;
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'kind', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT được cột kind';
    END IF;
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'task_number', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT được cột task_number';
    END IF;
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'exam_date', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT được cột exam_date';
    END IF;
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'exam_class_code', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT được cột exam_class_code';
    END IF;
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'cefr_level', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT được cột cefr_level';
    END IF;
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'unit_number', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT được cột unit_number';
    END IF;
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'student_code', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT được cột student_code';
    END IF;
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'language_code', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT được cột language_code';
    END IF;

    -- 5.2. KHÔNG chạm quyền cũ — source_url vẫn không SELECT được.
    IF has_column_privilege('authenticated', 'public.lessons', 'source_url', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: mig này vô tình mở lại source_url';
    END IF;
    IF has_table_privilege('authenticated', 'public.lessons', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: mig này vô tình mở lại blanket SELECT';
    END IF;

    -- 5.3. Constraints được attach (check qua pg_constraint — relname + conname).
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'lessons_exam_type_whitelist'
           AND conrelid = 'public.lessons'::regclass
    ) THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: constraint lessons_exam_type_whitelist chưa attach';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'lessons_cefr_level_whitelist'
           AND conrelid = 'public.lessons'::regclass
    ) THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: constraint lessons_cefr_level_whitelist chưa attach';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'lessons_student_code_pattern'
           AND conrelid = 'public.lessons'::regclass
    ) THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: constraint lessons_student_code_pattern chưa attach';
    END IF;

    -- 5.4. Partial index tồn tại.
    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes
         WHERE schemaname = 'public'
           AND tablename  = 'lessons'
           AND indexname  = 'lessons_metadata_filter_idx'
    ) THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: index lessons_metadata_filter_idx chưa tạo';
    END IF;

    RAISE NOTICE 'S2C3.12 sanity OK: 9 cột metadata cấp SELECT, 3 constraint + index attach, source_url & blanket vẫn đóng.';
END
$$;

--------------------------------------------------------------------------------
-- 6. Comment cập nhật trên bảng — đánh dấu mig đã apply.
--------------------------------------------------------------------------------
COMMENT ON COLUMN public.lessons.exam_type IS
    'Loại kỳ thi phục vụ: vstep|cefr|generic (nullable, S2C3.12).';
COMMENT ON COLUMN public.lessons.kind IS
    'Vai trò bài giảng trong lộ trình: practice|unit|result|generic (nullable, S2C3.12).';
COMMENT ON COLUMN public.lessons.task_number IS
    'Số task (VSTEP 1-4 writing; listening 1-4; …). 1-8 inclusive (S2C3.12).';
COMMENT ON COLUMN public.lessons.exam_date IS
    'Ngày thi/chấm bài (dùng cho kind=result). Null khi không áp dụng (S2C3.12).';
COMMENT ON COLUMN public.lessons.exam_class_code IS
    'Mã lớp luyện thi hiển thị (CK1-51…). Label free text, KHÔNG FK classes.code (S2C3.12).';
COMMENT ON COLUMN public.lessons.cefr_level IS
    'Bậc CEFR A1-C2 (nullable, cho CEFR Unit, S2C3.12).';
COMMENT ON COLUMN public.lessons.unit_number IS
    'Số unit trong CEFR course (nullable, S2C3.12).';
COMMENT ON COLUMN public.lessons.student_code IS
    'Mã slot học viên trong lớp (letter + digits, vd A1). Dùng ghép LUP (S2C3.12).';
COMMENT ON COLUMN public.lessons.language_code IS
    'Ngôn ngữ nội dung: en|vi (nullable, ngầm định en, S2C3.12).';

COMMIT;

-- =============================================================================
-- RECOVERY
-- =============================================================================
--
-- (A) Rollback mig này trước khi có row dùng cột mới:
--     DROP CONSTRAINT 7 constraint + DROP INDEX + DROP COLUMN 9 cột.
--     An toàn tuyệt đối — không mất data nào vì mọi cột đều mới + nullable.
--
--     ```sql
--     BEGIN;
--     ALTER TABLE public.lessons
--         DROP CONSTRAINT lessons_exam_type_whitelist,
--         DROP CONSTRAINT lessons_kind_whitelist,
--         DROP CONSTRAINT lessons_task_number_range,
--         DROP CONSTRAINT lessons_cefr_level_whitelist,
--         DROP CONSTRAINT lessons_unit_number_positive,
--         DROP CONSTRAINT lessons_language_code_whitelist,
--         DROP CONSTRAINT lessons_exam_class_code_len,
--         DROP CONSTRAINT lessons_student_code_pattern;
--     DROP INDEX lessons_metadata_filter_idx;
--     ALTER TABLE public.lessons
--         DROP COLUMN exam_type,
--         DROP COLUMN kind,
--         DROP COLUMN task_number,
--         DROP COLUMN exam_date,
--         DROP COLUMN exam_class_code,
--         DROP COLUMN cefr_level,
--         DROP COLUMN unit_number,
--         DROP COLUMN student_code,
--         DROP COLUMN language_code;
--     COMMIT;
--     ```
--
-- (B) Rollback sau khi đã có row dùng cột mới:
--     DROP COLUMN sẽ xoá data. Nếu muốn giữ để restore:
--       1. Dump trước: `COPY (SELECT id, exam_type, kind, …) TO '/tmp/metadata.csv'`.
--       2. Rồi chạy block ở (A).
--       3. Khi cần restore: apply lại mig này + `COPY lessons(id, exam_type, …) FROM '/tmp/metadata.csv'` (chỉ update, không insert).
--
-- (C) Không rollback — đổi hướng design:
--     Nếu sau này muốn `exam_type` enum thật (ENUM type) thay vì TEXT+CHECK,
--     mig mới dùng `ALTER TABLE … ALTER COLUMN exam_type TYPE lesson_exam_type
--     USING exam_type::lesson_exam_type` sau khi `CREATE TYPE`.
--
-- =============================================================================
