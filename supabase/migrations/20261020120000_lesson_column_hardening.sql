-- Migration S2C3.11 phụ: Lesson column hardening
-- =============================================================================
-- Mục đích
-- -----------------------------------------------------------------------------
-- Mig 006 (`20260923110000_create_lessons_and_permissions.sql`) đã `GRANT
-- SELECT ON public.lessons TO authenticated` trên toàn bảng. RLS bảo vệ HÀNG
-- nhưng KHÔNG bảo vệ CỘT, nên 1 phiên student hợp lệ gọi thẳng PostgREST:
--
--     GET /rest/v1/lessons?select=source_url,created_by,slug
--
-- vẫn trả về giá trị thật trên các hàng RLS cho phép xem. Vi phạm hợp đồng
-- `LESSON_COLUMNS_FOR_STUDENT` (xem `lib/lessons/queries.ts` §269 +
-- `docs/DATABASE.md` §4.2) — các cột `source_url`, `slug`, `created_by`,
-- `updated_at`, `archived_at`, `source_type` chỉ dành cho management hoặc
-- RPC `record_lesson_view` (có audit).
--
-- Giải pháp "nhỏ nhất" không đụng migration đã apply:
--   1. REVOKE SELECT ON public.lessons FROM authenticated (toàn bảng).
--   2. Tạo 2 VIEW `security_invoker` để chia 2 kênh đọc:
--      - `public.lessons_safe`      — chỉ 11 cột "an toàn" + 1 boolean
--        `source_url_present` để UI library đếm `total_links` KHÔNG lộ URL.
--      - `public.lessons_management` — đủ 17 cột (có `source_url`, `slug`,
--        `created_by`, …) + WHERE `is_current_user_admin() OR
--        is_lesson_creator(id)` nên student (dù RLS cho phép xem row) vẫn
--        thấy 0 row khi hỏi view này.
--   3. Vì `security_invoker=true`, RLS policies của bảng gốc flow qua
--      view — admin thấy mọi hàng, teacher thấy hàng mình tạo, student
--      không bao giờ chạm `lessons_management`.
--   4. GRANT SELECT ON 2 view TO authenticated.
--   5. RPC `record_lesson_view` (SECURITY DEFINER) vẫn chạy như cũ — nó
--      đọc `public.lessons` qua owner, không phụ thuộc grant của role gọi.
--      Đây tiếp tục là **đường duy nhất** cấp `source_url` cho student,
--      kèm audit `log_audit('lesson.view', ...)`.
--   6. Service_role giữ full access (`GRANT SELECT ON lessons TO
--      service_role` mặc định của Supabase không bị `REVOKE … FROM
--      authenticated` ảnh hưởng).
--
-- Thứ tự ledger: file này đứng sau mig 010
-- (`20261016090000_catalog_grants_hardening`). KHÔNG sửa file đã apply.
--
-- Preserve
-- -----------------------------------------------------------------------------
-- - RLS policies trên `public.lessons` giữ nguyên (3 policy SELECT đã có).
-- - INSERT/UPDATE/DELETE không bị đụng (các RPC SECURITY DEFINER
--   `create_lesson`/`update_lesson`/`archive_lesson` không phụ thuộc
--   SELECT grant trực tiếp).
-- - RPC `record_lesson_view` giữ nguyên hành vi: audit + anti-spam +
--   trả `source_url`.
--
-- Code callsite phải chuyển
-- -----------------------------------------------------------------------------
--   lib/lessons/queries.ts:
--     - getLessonListForStudent         → .from("lessons_safe")
--     - getLessonListForManagement      → .from("lessons_management")
--     - getLessonDetailForManagement    → .from("lessons_management")
--   lib/library/queries.ts:
--     - getLibraryViewForCurrentUser    → .from("lessons_safe") + đếm
--                                         `source_url_present` thay cho
--                                         `source_url` để stats không rò URL.
--
-- Kế hoạch kiểm thử (QA)
-- -----------------------------------------------------------------------------
-- 1. Apply mig trên staging (dev project `uumqymwawytbfmiryqeo`).
-- 2. Chạy REST probe như `/Desktop/levienlanhuong-qa/s2c3-11-runtime/`:
--    - student-A `GET /rest/v1/lessons?select=source_url` → 401/403
--      (`permission denied for table lessons`).
--    - student-A `GET /rest/v1/lessons_safe?select=source_url` → 400
--      (`column "source_url" does not exist`).
--    - student-A `GET /rest/v1/lessons_safe?select=source_url_present` →
--      200, boolean per row.
--    - student-A `GET /rest/v1/lessons_management?select=source_url` →
--      200, rows=0 (RLS + view WHERE deny).
-- 3. UI check: `/student/lessons` list vẫn hiển thị bài; mở bài giảng
--    (`record_lesson_view`) vẫn redirect source_url; admin/teacher list
--    vẫn thấy `source_url` + `slug` + `created_by`.
-- 4. CHƯA apply production (chưa có migration cho prod ở sprint này).

BEGIN;

--------------------------------------------------------------------------------
-- 1. REVOKE blanket SELECT trên public.lessons từ role `authenticated`.
--    Giữ nguyên quyền của `service_role` (admin backend) và các RPC
--    `SECURITY DEFINER` (chạy bằng owner).
--------------------------------------------------------------------------------
REVOKE SELECT ON public.lessons FROM authenticated;

--------------------------------------------------------------------------------
-- 2. VIEW public.lessons_safe — projection an toàn cho mọi role đọc list.
--    Khớp chính xác `LESSON_COLUMNS_FOR_STUDENT` + cột boolean
--    `source_url_present` để stats library đếm số bài có link mà không
--    lộ URL.
--
--    `security_invoker = true` → RLS policies trên `public.lessons` áp
--    dụng đúng theo caller:
--      - admin: thấy mọi row
--      - teacher: thấy row mình tạo
--      - student: thấy row có LCP/LUP active
--------------------------------------------------------------------------------
DROP VIEW IF EXISTS public.lessons_safe;
CREATE VIEW public.lessons_safe
    WITH (security_invoker = true, security_barrier = true)
    AS
SELECT
    l.id,
    l.title,
    l.description,
    l.program,
    l.level,
    l.skill,
    l.topic,
    l.order_no,
    l.is_public_warning,
    l.status,
    l.created_at,
    (l.source_url IS NOT NULL) AS source_url_present
FROM public.lessons AS l;

COMMENT ON VIEW public.lessons_safe IS
'S2C3.11 column hardening. Projection an toàn cho mọi role đọc list/detail
không-management. KHÔNG expose source_url, slug, created_by, updated_at,
archived_at, source_type. RLS gốc áp dụng qua security_invoker=true.
source_url_present là boolean phục vụ stats đếm total_links.';

GRANT SELECT ON public.lessons_safe TO authenticated;

--------------------------------------------------------------------------------
-- 3. VIEW public.lessons_management — projection đầy đủ cho admin/teacher.
--
--    WHERE là lớp bảo vệ phụ (defense in depth): student dù qua RLS vẫn
--    thấy 0 row vì không phải admin cũng không phải creator. Teacher thấy
--    row mình tạo; admin thấy mọi row.
--
--    `security_invoker = true` để RLS gốc vẫn chạy (lớp chính). Nếu RLS
--    gốc đổi, view WHERE không được coi là single source of truth —
--    nhưng cũng không cho phép bypass thêm.
--------------------------------------------------------------------------------
DROP VIEW IF EXISTS public.lessons_management;
CREATE VIEW public.lessons_management
    WITH (security_invoker = true, security_barrier = true)
    AS
SELECT
    l.id,
    l.title,
    l.slug,
    l.description,
    l.program,
    l.level,
    l.skill,
    l.topic,
    l.order_no,
    l.source_type,
    l.source_url,
    l.is_public_warning,
    l.status,
    l.archived_at,
    l.created_by,
    l.created_at,
    l.updated_at
FROM public.lessons AS l
WHERE public.is_current_user_admin()
   OR public.is_lesson_creator(l.id);

COMMENT ON VIEW public.lessons_management IS
'S2C3.11 column hardening. Projection đầy đủ cho admin + teacher quản lý
bài giảng. WHERE filter là lớp bảo vệ phụ (student không bao giờ qua
dù RLS gốc có cho phép). Caller app vẫn phải requireManagerSession()
trước khi gọi view này.';

GRANT SELECT ON public.lessons_management TO authenticated;

--------------------------------------------------------------------------------
-- 4. Sanity verify ngay trong migration — nếu `authenticated` còn
--    SELECT trực tiếp trên `public.lessons` thì migration FAIL.
--------------------------------------------------------------------------------
DO $$
DECLARE
    v_has_select BOOLEAN;
BEGIN
    SELECT has_table_privilege('authenticated', 'public.lessons', 'SELECT')
      INTO v_has_select;
    IF v_has_select THEN
        RAISE EXCEPTION
            'Hardening thất bại: role authenticated vẫn SELECT trực tiếp được public.lessons';
    END IF;
END
$$;

--------------------------------------------------------------------------------
-- 5. Marker để QA/log biết migration này đã apply.
--------------------------------------------------------------------------------
COMMENT ON TABLE public.lessons IS
'Bảng gốc bài giảng. SELECT direct bị REVOKE khỏi authenticated (S2C3.11
mig 20261020120000). Đọc qua public.lessons_safe hoặc
public.lessons_management. source_url cấp cho student chỉ qua RPC
record_lesson_view (có audit).';

COMMIT;
