# Kế hoạch integration test — S2C1 (Bài giảng + phân quyền)

**Trạng thái vòng 4 (2026-09-24):** ✅ **ĐÃ CHẠY** trên Supabase dev `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`) sau khi Codex duyệt apply. Kết quả runtime: **TOTAL=74, PASS=74, FAIL=0, DEFERRED=0** trong 1 transaction BEGIN/ROLLBACK. Rollback sạch tuyệt đối. Chi tiết chính thức tại `docs/S2C1_INTEGRATION_RESULTS.md`. File này giữ nguyên kế hoạch để so đối chiếu; canonical count là 74 sau bổ sung `H1_FUNCTION_COUNT` vòng 4.

**Runner dự kiến:** `SUPABASE_BETA_RUN_SQL_QUERY` — 1 transaction `BEGIN ... ROLLBACK`. Fixtures UUID cố định + email `@test.local`. Không tạo tài khoản Auth thật ngoài fixture trong transaction.

**Fail-closed:** `_test_results.status TEXT CHECK IN ('PASS','FAIL','DEFERRED')`. Cuối script `RAISE EXCEPTION` nếu có FAIL. Áp dụng cùng pattern S2A vòng 4 và S2B1 vòng 4.

**Mốc thời gian:** `_test_epoch.started_at = transaction_timestamp()` (Codex S2B1 vòng 4 — KHÔNG dùng `clock_timestamp()`).

## Fixtures

| Alias | UUID | Role | is_active |
|---|---|---|---|
| Admin A | `11111111-1111-1111-1111-111111111111` | admin | true |
| Teacher 1 | `22222222-2222-2222-2222-222222222222` | teacher | true |
| Teacher 2 | `33333333-3333-3333-3333-333333333333` | teacher | true |
| Student A | `44444444-4444-4444-4444-444444444444` | student | true |
| Student B | `55555555-5555-5555-5555-555555555555` | student | true |
| Student Locked | `66666666-6666-6666-6666-666666666666` | student | **false** |
| Class 1 | `a1111111-...` | active |  |
| Class 2 | `a2222222-...` | active |  |
| Class Archived | `a3333333-...` | archived |  |
| Lesson 1 | `b1111111-...` | active — creator Teacher 1 | |
| Lesson 2 | `b2222222-...` | active — creator Teacher 2 | |
| Lesson Archived | `b3333333-...` | archived — creator Teacher 1 | |

**Memberships:** Teacher 1 phụ trách Class 1 (teacher active); Student A trong Class 1; Student B trong Class 2.

**Permissions ban đầu:** LCP: Lesson 1 ↔ Class 1 (grantor Teacher 1). LUP: Lesson 2 ↔ Student A (grantor Teacher 2).

## Ma trận case

### H — Schema + toàn vẹn cơ sở (không phụ thuộc role)

| # | Case | Kỳ vọng |
|---|---|---|
| H1_TABLES | 3 bảng public tồn tại | 3/3 |
| H1_RLS_ENABLE_FORCE | RLS enable + force cho 3 bảng | 3/3 |
| H1_UNIQUE_INDEXES | `lcp_unique_active_pair`, `lup_unique_active_pair`, `lessons_slug_lower_key` | 3/3 |
| H1_TRIGGERS | 4 trigger validate | 4/4 |
| H1_HELPER_PUBLIC_LEAK | 2 helper KHÔNG cấp EXECUTE cho PUBLIC (kiểm bằng `aclexplode` — `grantee=0`) | PASS |
| H1_SECDEF_SEARCH_PATH | 6 function security definer + search_path cứng | PASS |

### H2/H3 — Anonymous và authenticated không ghi/không đọc trực tiếp

| # | Case | Kỳ vọng |
|---|---|---|
| H2_ANON_LESSONS | anon SELECT lessons → 0 rows hoặc RLS cấm | PASS |
| H2_ANON_LCP | anon SELECT LCP → 0 rows | PASS |
| H2_ANON_LUP | anon SELECT LUP → 0 rows | PASS |
| H3_ANON_INSERT_LESSON | anon INSERT lessons → RAISE | PASS |
| H3_AUTH_INSERT_LESSON | authenticated (admin) INSERT lessons trực tiếp → RAISE (chưa có RPC S2C2) | PASS |
| H3_AUTH_INSERT_LCP | authenticated INSERT LCP trực tiếp → RAISE | PASS |
| H3_AUTH_INSERT_LUP | authenticated INSERT LUP trực tiếp → RAISE | PASS |

### A — Admin đọc tất cả

| # | Case | Kỳ vọng |
|---|---|---|
| A_ADMIN_LESSONS | Admin SELECT lessons ≥ 3 | PASS |
| A_ADMIN_LCP | Admin SELECT LCP ≥ 1 | PASS |
| A_ADMIN_LUP | Admin SELECT LUP ≥ 1 | PASS |
| A_ADMIN_SEE_ARCHIVED | Admin thấy lesson archived | 1 |

### T — Teacher đọc đúng scope

| # | Case | Kỳ vọng |
|---|---|---|
| T_TEACHER_OWN_LESSONS | Teacher 1 thấy Lesson 1 + Lesson Archived (mình tạo) | 2 |
| T_TEACHER_NOT_SEE_OTHER | Teacher 1 KHÔNG thấy Lesson 2 (của Teacher 2) | 0 |
| T_TEACHER_LCP_OWN_CLASS | Teacher 1 thấy LCP class mình phụ trách + lesson mình tạo | 1 |
| T_TEACHER2_NOT_SEE_OTHER_LCP | Teacher 2 KHÔNG thấy LCP của class_1 | 0 |
| T_TEACHER2_LUP_OWN | Teacher 2 thấy LUP mình tạo | 1 |

### S — Student đọc đúng

| # | Case | Kỳ vọng |
|---|---|---|
| S_STUDENT_A_SEE_BOTH_PATHS | Student A thấy Lesson 1 (qua LCP class_1) + Lesson 2 (qua LUP) | 2 |
| S_STUDENT_NOT_SEE_ARCHIVED | Student KHÔNG thấy lesson archived | 0 |
| S_STUDENT_A_LUP_OWN | Student A chỉ thấy LUP của chính mình | 1 |
| S_STUDENT_A_LUP_NOT_OTHER | Student A KHÔNG thấy LUP của student khác | 0 |
| S_STUDENT_B_NO_LESSON | Student B (class_2, không LCP) → 0 lesson | 0 |
| S_STUDENT_LOCKED_NO_LESSON | Student inactive → 0 lesson | 0 |
| S_STUDENT_LOCKED_NO_LUP | Student inactive → 0 LUP (dù có row) | 0 |

### OV — Quyền chồng lấp

| # | Case | Kỳ vọng |
|---|---|---|
| OV_REVOKE_LCP_STILL_LUP | Cấp LUP Lesson 1 cho Student A; revoke LCP → vẫn thấy | 1 |
| OV_REVOKE_BOTH_LOST | Revoke luôn LUP → mất Lesson 1 | 0 |
| OV_REGRANT_LCP_OK | Cấp lại LCP sau revoke → OK, thấy lại | 1 |

### I — Toàn vẹn dữ liệu

| # | Case | Kỳ vọng |
|---|---|---|
| I1_HTTP_URL | INSERT `http://...` | RAISE check_violation |
| I2_JS_URL | INSERT `javascript:...` | RAISE |
| I3_DATA_URL | INSERT `data:...` | RAISE |
| I4_FILE_URL | INSERT `file:///...` | RAISE |
| I5_PROTOCOL_REL | INSERT `//...` | RAISE |
| I6_URL_CREDENTIAL | INSERT `https://user:pass@...` | RAISE |
| I7_SPEAKING | INSERT skill=speaking | RAISE |
| I8_TITLE_SPACE | INSERT title có leading/trailing space | RAISE |
| I9_SLUG_CHARSET | INSERT slug có space/hoa | RAISE |
| I10_CREATED_BY_IMMUTABLE | UPDATE created_by | RAISE |
| I11_LUP_ADMIN | INSERT LUP target admin | RAISE |
| I11B_LUP_TEACHER | INSERT LUP target teacher | RAISE |
| I12_LUP_INACTIVE | INSERT LUP target student inactive | RAISE |
| I13_LCP_LESSON_ARCHIVED | INSERT LCP cho lesson archived | RAISE |
| I14_LCP_CLASS_ARCHIVED | INSERT LCP cho class archived | RAISE |
| I15_LCP_GRANTED_BY_IMMUTABLE | UPDATE granted_by | RAISE |
| I16_UNSET_REVOKED | UPDATE unset revoked_at | RAISE |
| I17_DUP_ACTIVE_LCP | INSERT duplicate active LCP | RAISE unique_violation |
| I18_UNARCHIVE_LESSON | UPDATE status archived → active | RAISE |

## Post-rollback (kiểm sau khi chạy)

Sau `ROLLBACK`, verify trên Supabase dev bằng query đọc:

```sql
SELECT (SELECT COUNT(*) FROM public.lessons)                    AS lessons,
       (SELECT COUNT(*) FROM public.lesson_class_permissions)   AS lcp,
       (SELECT COUNT(*) FROM public.lesson_user_permissions)    AS lup,
       (SELECT COUNT(*) FROM public.classes WHERE code LIKE 'S2C1-%')   AS test_classes,
       (SELECT COUNT(*) FROM public.class_memberships WHERE created_by='11111111-1111-1111-1111-111111111111') AS test_mems,
       (SELECT COUNT(*) FROM public.audit_logs WHERE actor_id='11111111-1111-1111-1111-111111111111') AS test_audit;
```

Kỳ vọng: tất cả `0`.

Verify 3 bảng production + 6 function + 4 trigger + 10 policy vẫn tồn tại nguyên vẹn:

```sql
SELECT COUNT(*) FROM pg_class WHERE relnamespace='public'::regnamespace
  AND relname IN ('lessons','lesson_class_permissions','lesson_user_permissions');
-- kỳ vọng: 3
SELECT COUNT(*) FROM pg_proc WHERE pronamespace='public'::regnamespace
  AND proname IN ('is_lesson_creator','can_current_user_view_lesson',
                  'tg_validate_lesson_creator','tg_validate_lcp','tg_validate_lup',
                  'tg_lessons_touch_updated_at');
-- kỳ vọng: 6
```

## Bổ sung vòng 2 (Codex vòng 2 mục III/IV/V)

- **R (Revoke immutable)** — 9 case: R1-R4 LCP, R5-R7 LUP, R8 regrant hợp lệ, R9 set revoked_at không đồng bộ revoked_by.
- **ARC (Archive server-set)** — 3 case: ARC1 client truyền timestamp giả bị overwrite, ARC2 server đặt trong khoảng lời gọi UPDATE, ARC3 archived_at đã ghi là immutable.
- **TS (Teacher-of-student)** — 7 case (vòng 2): TS1 teacher_1 thấy LUP student_a qua đường lớp (lesson do teacher_2 tạo), TS2 teacher_1 không thấy LUP student_b (Class 2), TS3 **(vòng 2 bị Codex flag — PASS giả)**, TS4 teacher membership inactive → không thấy, TS5 student membership inactive → không thấy, TS6 class archived → không thấy, TS7 helper security properties.

## Bổ sung vòng 3 (Codex vòng 3 mục II/III/IV/V)

- **TS3 rewrite** (`TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP`) — Codex mục II: fixture `teacher_3` KHÔNG phụ trách lớp nào + KHÔNG là creator. Cấp LUP student_a trên lesson_2 (grantor teacher_2). Chuyển session sang teacher_3, SELECT LUP theo `id`. PASS chỉ khi `COUNT=0`.
- **TS8** (`TS8_TARGET_PROFILE_INACTIVE`) — Codex mục III: student_a có membership active nhưng profile.is_active chuyển FALSE. Teacher_1 (phụ trách Class 1) KHÔNG được thấy LUP qua đường teacher-of-student. Sau test khôi phục fixture.
- **H1_HELPER_AUTH_EXEC** — Codex mục IV: verify `authenticated` có EXECUTE trên đủ **3 helper** (`is_lesson_creator`, `can_current_user_view_lesson`, `is_teacher_of_student`); trigger function KHÔNG cấp EXECUTE cho PUBLIC/anon/authenticated.
- **H1_HELPER_PUBLIC_LEAK** cập nhật: sweep 3 helper (không còn 2), kiểm PUBLIC + anon.
- **H1_SECDEF_SEARCH_PATH** cập nhật: sweep 7 function = 3 helper + 4 trigger (không còn 6).
- **H_SETUP_ARCHIVE_LIFECYCLE** — Codex mục V: case thật thay `SETUP_ARCHIVE_LIFECYCLE` fail-only, PASS khi lesson được tạo qua active → archived + `archived_at` do trigger đặt.
- **H2_ANON_ALL** fake PASS bị xoá — mỗi H2_ANON_LESSONS/LCP/LUP tự có PASS/FAIL branch với note nếu RLS cấm SELECT.
- **Canonical case check** cuối script — kiểm `_test_results` chứa đúng 73 test_id trong danh sách canonical, không missing, không extra, không trùng.

**Tổng vòng 3: 73 case canonical.**

## Điều kiện chuyển sang S2C2

- Migration 006 SHA vòng 3 (`77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d`) được Codex nghiệm thu file.
- Migration được apply lên Supabase dev.
- Toàn bộ **74 case canonical** (vòng 4 thêm `H1_FUNCTION_COUNT`) chạy PASS runtime — **đã đạt 2026-09-24**. Rollback sạch tuyệt đối.
- Rollback sạch tuyệt đối.
- Docs: `docs/S2C1_IMPLEMENTATION_RESULTS.md` cập nhật kết quả thực tế; `PROJECT_STATUS.md` chuyển S2C1 sang "Hoàn tất, Codex nghiệm thu".

**Nguyên tắc (giữ làm lịch sử):** Trước khi runtime chạy, KHÔNG được ghi PASS. Trạng thái integration hiện tại: **ĐÃ CHẠY 2026-09-24 — 74/74 PASS, 0 FAIL, 0 DEFERRED; rollback sạch tuyệt đối.** Chi tiết kết quả tại `docs/S2C1_INTEGRATION_RESULTS.md`.
