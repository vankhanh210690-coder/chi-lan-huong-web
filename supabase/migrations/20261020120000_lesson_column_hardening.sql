-- Migration S2C3.11 — Lesson column hardening PHASE 2 (restrictive)
-- =============================================================================
-- Thuộc chuỗi hardening 2 phase (phương án A — additive-first):
--   • Phase 1 (20261020110000_lesson_hardening_phase1_rpcs.sql — đã apply trước):
--     Bổ sung 3 SECURITY DEFINER RPC để management/library stats đọc qua
--     RPC thay vì SELECT trực tiếp.
--   • Phase 2 (file này): REVOKE SELECT toàn bảng public.lessons khỏi
--     authenticated + GRANT SELECT (11 cột an toàn). ĐÂY là bước đóng
--     source_url exposure.
--
-- Precondition BẮT BUỘC:
--   1. Phase 1 đã apply thành công.
--   2. Toàn bộ deployment production/preview đã chuyển sang code mới dùng:
--        - `.rpc("get_lessons_for_management")` cho admin/teacher list
--        - `.rpc("get_lesson_for_management")` cho admin/teacher detail
--        - `.rpc("library_view_stats_for_current_user")` cho library stats
--        - `.from("lessons").select(LESSON_COLUMNS_FOR_STUDENT)` cho student list
--   3. Không còn phiên bản code cũ nào gọi `.from("lessons").select(FULL)` hay
--      `.select("source_url")` trực tiếp.
--
-- Nếu apply phase 2 TRƯỚC khi deploy code mới → admin/teacher UI sẽ broken
-- (permission denied for column source_url). Rollback KHÔNG được dùng
-- `GRANT SELECT ON public.lessons TO authenticated` toàn bảng (regrant
-- source_url cho student). Xem RECOVERY ở cuối file.
--
-- Thứ tự ledger: đứng sau phase 1 (20261020110000). KHÔNG sửa mig 001–010 đã apply.

BEGIN;

--------------------------------------------------------------------------------
-- 1. REVOKE blanket SELECT trên public.lessons từ authenticated.
--    Service_role giữ nguyên full access (không bị REVOKE ở câu này).
--------------------------------------------------------------------------------
REVOKE SELECT ON public.lessons FROM authenticated;

--------------------------------------------------------------------------------
-- 2. Column-level SELECT grant cho 11 cột an toàn.
--    Danh sách khớp `LESSON_COLUMNS_FOR_STUDENT` (xem lib/lessons/queries.ts)
--    + thêm `status` (dùng cho library view count theo status active).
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
-- 3. Sanity verify phase 2 — kiểm tra quyền hiệu lực sau REVOKE + GRANT.
--------------------------------------------------------------------------------
DO $$
BEGIN
    -- authenticated KHÔNG được có SELECT toàn bảng.
    IF has_table_privilege('authenticated', 'public.lessons', 'SELECT') THEN
        RAISE EXCEPTION
            'Phase 2 sanity fail: authenticated vẫn SELECT toàn bảng public.lessons';
    END IF;

    -- Có SELECT cột 'title' (safe, trong GRANT list).
    IF NOT has_column_privilege('authenticated', 'public.lessons', 'title', 'SELECT') THEN
        RAISE EXCEPTION
            'Phase 2 sanity fail: authenticated không SELECT được cột public.lessons.title (an toàn)';
    END IF;

    -- KHÔNG có SELECT cột 'source_url' (nhạy cảm, không trong GRANT list).
    IF has_column_privilege('authenticated', 'public.lessons', 'source_url', 'SELECT') THEN
        RAISE EXCEPTION
            'Phase 2 sanity fail: authenticated vẫn SELECT được cột public.lessons.source_url (nhạy cảm)';
    END IF;

    -- Và tương tự cho các cột nhạy cảm khác.
    IF has_column_privilege('authenticated', 'public.lessons', 'slug', 'SELECT') THEN
        RAISE EXCEPTION 'Phase 2 sanity fail: cột slug vẫn SELECT được';
    END IF;
    IF has_column_privilege('authenticated', 'public.lessons', 'created_by', 'SELECT') THEN
        RAISE EXCEPTION 'Phase 2 sanity fail: cột created_by vẫn SELECT được';
    END IF;
    IF has_column_privilege('authenticated', 'public.lessons', 'updated_at', 'SELECT') THEN
        RAISE EXCEPTION 'Phase 2 sanity fail: cột updated_at vẫn SELECT được';
    END IF;
    IF has_column_privilege('authenticated', 'public.lessons', 'archived_at', 'SELECT') THEN
        RAISE EXCEPTION 'Phase 2 sanity fail: cột archived_at vẫn SELECT được';
    END IF;
    IF has_column_privilege('authenticated', 'public.lessons', 'source_type', 'SELECT') THEN
        RAISE EXCEPTION 'Phase 2 sanity fail: cột source_type vẫn SELECT được';
    END IF;

    -- 3 RPC từ phase 1 vẫn còn EXECUTE (phase 2 không chạm RPC).
    IF NOT has_function_privilege('authenticated',
         'public.get_lessons_for_management(TEXT, TEXT, TEXT, BOOLEAN, TEXT, INT, INT)',
         'EXECUTE') THEN
        RAISE EXCEPTION 'Phase 2 sanity fail: EXECUTE get_lessons_for_management mất sau phase 2';
    END IF;
    IF NOT has_function_privilege('authenticated',
         'public.get_lesson_for_management(UUID)', 'EXECUTE') THEN
        RAISE EXCEPTION 'Phase 2 sanity fail: EXECUTE get_lesson_for_management mất sau phase 2';
    END IF;
    IF NOT has_function_privilege('authenticated',
         'public.library_view_stats_for_current_user()', 'EXECUTE') THEN
        RAISE EXCEPTION 'Phase 2 sanity fail: EXECUTE library_view_stats mất sau phase 2';
    END IF;

    RAISE NOTICE 'Phase 2 sanity OK: table SELECT revoked + 11 safe-col grants hiệu lực + 6 sensitive-col không SELECT được + 3 RPC EXECUTE giữ nguyên.';
END
$$;

--------------------------------------------------------------------------------
-- 4. Marker để QA biết migration đã apply.
--------------------------------------------------------------------------------
COMMENT ON TABLE public.lessons IS
'Bảng gốc bài giảng. S2C3.11 phase 2 (mig 20261020120000): REVOKE SELECT toàn
bảng từ authenticated; cấp column grants cho 11 cột an toàn. Dữ liệu quản lý/
URL qua 3 RPC SECURITY DEFINER (phase 1 — mig 20261020110000):
get_lessons_for_management, get_lesson_for_management,
library_view_stats_for_current_user. source_url cho student chỉ qua
record_lesson_view (audit).';

COMMIT;

-- =============================================================================
-- RECOVERY
-- =============================================================================
--
-- (A) Trước phase 2 (chỉ phase 1 đã apply):
--     Nếu cần rollback → có thể quay lại code cũ (từ main) vì phase 1 chỉ
--     thêm RPC, không revoke table grant. 3 RPC được tạo nhưng không được
--     caller nào dùng → vô hại. Nếu muốn dọn: `DROP FUNCTION` 3 RPC.
--     NHƯNG: không drop RPC trong khi deployment vẫn gọi — tạm giữ RPC để
--     code mới (nếu đã deploy một phần) còn chạy được.
--
-- (B) Sau phase 2 (đã REVOKE):
--     Deployment PHẢI dùng code mới. Nếu một hotfix cần rollback code →
--     code cũ gọi `.select(LESSON_COLUMNS_FULL)` sẽ fail. Giải pháp:
--       1. Giữ code mới. Fix tiến (fix lỗi UI khác, không touch quyền).
--       2. KHÔNG `GRANT SELECT ON public.lessons TO authenticated` toàn
--          bảng → vi phạm hợp đồng hardening (lộ lại source_url).
--       3. Nếu bắt buộc phục hồi vì incident: `REVOKE` cũng khỏi
--          authenticated, nhưng `GRANT SELECT (<safe_cols>, source_url,
--          slug, created_by, updated_at, archived_at, source_type) ON
--          public.lessons TO authenticated` — restore blanket column mục
--          cho management nhưng vẫn giữ dạng column grants (coarse match
--          với hành vi trước phase 2). Chỉ áp khi incident critical;
--          ghi incident log + lịch re-apply phase 2 nghiêm ngặt sau.
--
-- (C) Prevent user gặp bản code cũ không tương thích:
--     - Vercel: Khi phát hiện incident, nếu production rollback → chọn
--       deployment "Promote to Production" cho SHA là commit trước PR #7.
--       Trước khi promote, verify commit đó chưa gọi RPC mới. Nếu đã merge
--       chuỗi commit mix → cần revert PR trước, sau đó deploy, trước khi
--       rollback phase 2.
--     - Preview branch: khi merge revert, các Preview đang mở sẽ ở
--       state trung gian 1-5 phút → chấp nhận.
--
-- =============================================================================
