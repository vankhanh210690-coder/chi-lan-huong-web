# Kế hoạch integration test — S2C2 (RPC bài giảng + phân quyền + record_lesson_view)

**Trạng thái vòng 3 (2026-09-25):** **CHƯA CHẠY.** Vòng 3 bổ sung 7 case URL (I14-I20 — authority rỗng slash/query/fragment, backslash, tab inside, protocol-relative, length>2048) → **57 canonical case**. Xem "Delta vòng 3" cuối tài liệu.

**Trạng thái vòng 2 (2026-09-22):** **CHƯA CHẠY.** Vòng 2 bổ sung 6 case (T7, X7, I10-I13) → **50 canonical case** (thay 44 vòng 1). `H_FUNCTION_COUNT` cập nhật 4→5 helper. Chi tiết case vòng 2 xem section "Delta vòng 2" cuối tài liệu.

**Trạng thái vòng 1 (2026-09-24):** **CHƯA CHẠY.** Migration 007 chưa apply lên Supabase dev; integration SQL được **chuẩn bị**, chưa chứng minh runtime. Không được ghi PASS cho case nào. Sẽ chạy sau khi Codex nghiệm thu migration 007 + cho phép apply.

**Runner dự kiến:** `SUPABASE_BETA_RUN_SQL_QUERY` trên `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`). Toàn bộ trong 1 transaction `BEGIN…ROLLBACK`. Fail-closed 3-way (PASS/FAIL/DEFERRED) + canonical case check + DEFERRED cấm.

**Mốc thời gian:** `_test_epoch.started_at = transaction_timestamp()`.

**pg_temp permissions:** helper `pg_temp.pass/fail/defer` SECURITY DEFINER + GRANT USAGE pg_temp + EXECUTE cho anon/authenticated (transaction-scoped).

## Fixtures

| Alias | UUID | Role | is_active | Membership |
|---|---|---|---|---|
| Admin A | `11111111-…1` | admin | true | — |
| Teacher 1 | `22222222-…2` | teacher | true | class_1 (teacher) |
| Teacher 2 | `33333333-…3` | teacher | true | class_2 (teacher) |
| Teacher 3 | `77777777-…7` | teacher | true | (không phụ trách lớp nào — out-of-scope) |
| Student A | `44444444-…4` | student | true | class_1 (student) |
| Student B | `55555555-…5` | student | true | class_2 (student) |
| Student Locked | `66666666-…6` | student | **false** | — |
| Class 1 | `a1111111-…` | active | — | Teacher 1 + Student A |
| Class 2 | `a2222222-…` | active | — | Teacher 2 + Student B |

## 44 case canonical

### A (Admin) — 7

| # | Case | Kỳ vọng |
|---|---|---|
| A1 | `create_lesson` bởi admin | UUID trả về, `created_by = admin` |
| A2 | `update_lesson` với expected_updated_at hợp lệ | trả TIMESTAMPTZ mới ≥ cũ |
| A3 | `grant_lesson_to_class` | LCP tạo được |
| A4 | `grant_lesson_to_student` (student_b) | LUP tạo được |
| A5 | `record_lesson_view` | trả URL + is_public_warning=TRUE |
| A6 | `revoke_lesson_from_class` + `revoke_lesson_from_student` | active permission mất |
| A7 | `archive_lesson` × 2 (idempotent) | status=archived, không audit lặp |

### T (Teacher trong phạm vi) — 6

| # | Case | Kỳ vọng |
|---|---|---|
| T1 | teacher_1 `create_lesson` → verify `created_by = teacher_1` | PASS |
| T2 | teacher_1 sửa lesson mình | PASS |
| T3 | teacher_1 grant lesson mình cho class mình | LCP granted_by=teacher_1 |
| T4 | teacher_1 grant lesson mình cho student trong lớp | LUP granted_by=teacher_1 |
| T5 | audit actor đúng teacher_1 | có bản ghi `lesson.permission.user.grant` với actor_id=teacher_1 |
| T6 | teacher_1 revoke LUP mình cấp sau khi student rời lớp (granted_by=self) | PASS |

### X (Teacher NGOÀI phạm vi) — 6

| # | Case | Kỳ vọng |
|---|---|---|
| X1 | teacher_3 sửa lesson teacher_1 | RAISE 42501 |
| X2 | teacher_3 archive lesson teacher_1 | RAISE 42501 |
| X3 | teacher_3 grant lesson teacher_1 cho class_1 | RAISE 42501 |
| X4 | teacher_3 grant lesson MÌNH cho class không phụ trách (class_1) | RAISE 42501 |
| X5 | teacher_3 grant lesson mình cho student ngoài lớp | RAISE 42501 |
| X6 | teacher_3 revoke LUP không phải mình cấp và không thuộc scope | RAISE 42501 |

### S (Student) — 6

| # | Case | Kỳ vọng |
|---|---|---|
| S1 | student `create_lesson` | RAISE 42501 |
| S2 | student `archive_lesson` | RAISE 42501 |
| S3 | student `grant_lesson_to_class` | RAISE 42501 |
| S4 | student `record_lesson_view` với lesson có quyền | trả URL |
| S5 | sau khi revoke cả LCP + LUP, student view | RAISE 42501 |
| S6 | lesson archived, student view | RAISE 42501 |

### AN (Anonymous/inactive) — 3

| # | Case | Kỳ vọng |
|---|---|---|
| AN1 | anonymous `create_lesson` | RAISE |
| AN2 | anonymous `record_lesson_view` | RAISE |
| AN3 | student inactive `record_lesson_view` | RAISE 42501 |

### I (Integrity/race/idempotence) — 9

| # | Case | Kỳ vọng |
|---|---|---|
| I1 | duplicate `grant_lesson_to_class` → trả cùng ID | 1 active permission |
| I2 | regrant sau revoke tạo bản ghi active mới | 2 total, 1 active |
| I3 | revoke lần 2 (no-op) không audit lặp | audit count không tăng |
| I4 | `update_lesson` với stale `expected_updated_at` | RAISE 55P03 (lock_not_available) |
| I5 | `update_lesson` với patch rỗng `{}` | RAISE 23514 |
| I6 | `create_lesson` với `http://` URL | RAISE 23514 (constraint HTTPS) |
| I7 | verify `created_by` = auth.uid() (server-set) | PASS |
| I8 | verify `granted_by` = auth.uid() (server-set) | PASS |
| I9 | Fault injection: trigger RAISE trên INSERT `audit_logs` → `create_lesson` rollback lesson | PASS (marker `S2C2_I9_AUDIT_FAULT_INJECTED` + SQLSTATE P0001) |

### V (record_lesson_view) — 4

| # | Case | Kỳ vọng |
|---|---|---|
| V1 | Audit `lesson.view` có actor đúng student | PASS |
| V2 | Chống spam 60s: gọi 2 lần liên tiếp → chỉ 1 audit | audit count = 1 |
| V3 | Meta audit CHỈ `{source_type}`, không URL/token | `{"source_type": "external_link"}` |
| V4 | teacher_3 out-of-scope không mở được | RAISE 42501 |

### H (Helper grants + count) — 3

| # | Case | Kỳ vọng (vòng 2) |
|---|---|---|
| H_FUNCTION_COUNT | Đếm chính xác **5 helper + 8 RPC = 13** (vòng 2 thêm `_validate_lesson_source_url`) | PASS |
| H_HELPER_NO_CLIENT_GRANT | **5 helper** KHÔNG grant PUBLIC/anon/authenticated | PASS |
| H_RPC_AUTH_EXEC | 8 RPC CÓ grant authenticated | PASS |

## Delta vòng 2 (6 case bổ sung — tổng thành 50)

| # | Case | Kỳ vọng |
|---|---|---|
| T7 | `T7_TEACHER_REVOKE_CLASS_AS_GRANTOR_AFTER_REMOVED` — admin `end_membership(teacher_1, class_1)`; teacher_1 revoke LCP `(v_lesson_2, v_class_1)` (granted_by=self ở T3) | PASS (`revoked_by = teacher_1`) |
| X7 | `X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR` — admin grant `(v_lesson_3, v_class_1)`; teacher_3 (creator v_lesson_3, không phụ trách class_1, không grantor) revoke | RAISE 42501 |
| I10 | `I10_UPDATE_URL_HTTP_BLOCKED` — `update_lesson` patch `source_url='http://…'` | RAISE 23514 (helper `_validate_lesson_source_url`) |
| I11 | `I11_UPDATE_URL_JAVASCRIPT_BLOCKED` — patch `source_url='javascript:alert(1)'` | RAISE 23514 |
| I12 | `I12_URL_USERINFO_BLOCKED` — `create_lesson` với `https://user:pass@host/…` | RAISE 23514 |
| I13 | `I13_URL_TRIMMED_BEFORE_STORE` — `create_lesson` với `'   https://…   '` | `source_url` lưu vào bảng bằng đúng phiên bản đã trim, không có khoảng trắng đầu/cuối |

**Chống race view (vòng 2 mục 4):** V2 giữ nguyên (spam window 60s). Advisory lock kiểm gián tiếp qua static test (regex xác nhận `PERFORM pg_advisory_xact_lock` TRƯỚC EXISTS-check + key kết hợp actor + lesson). Test concurrency thật cần 2 session — hoãn tới runtime hoặc smoke test riêng nếu Codex yêu cầu.

## Delta vòng 3 (7 case bổ sung — tổng thành 57)

| # | Case | Kỳ vọng |
|---|---|---|
| I14 | `I14_URL_EMPTY_AUTHORITY_SLASH` — `create_lesson` với `https:///path` | RAISE 23514 (authority rỗng) |
| I15 | `I15_URL_EMPTY_AUTHORITY_QUERY` — `create_lesson` với `https://?q=x` | RAISE 23514 (authority rỗng) |
| I16 | `I16_URL_EMPTY_AUTHORITY_FRAGMENT` — `create_lesson` với `https://#frag` | RAISE 23514 (authority rỗng) |
| I17 | `I17_URL_BACKSLASH` — `create_lesson` với `E'https://example.test/foo\\bar'` | RAISE 23514 (backslash) |
| I18 | `I18_URL_TAB_INSIDE` — `create_lesson` với `E'https://example.test/\tfoo'` | RAISE 23514 (control chars) |
| I19 | `I19_URL_PROTOCOL_RELATIVE` — `create_lesson` với `//example.test/path` | RAISE 23514 (không bắt đầu bằng https://) |
| I20 | `I20_URL_TOO_LONG` — `create_lesson` với URL > 2048 ký tự | RAISE 23514 (length rule) |

## Điều kiện chuyển sang S2C3

- Migration 007 vòng 3 (SHA-256 cập nhật khi ZIP v3 build) được Codex nghiệm thu file.
- Migration được apply lên Supabase dev.
- Toàn bộ **57 case canonical** chạy PASS runtime.
- Rollback sạch tuyệt đối.
- Không có DEFERRED.
- Docs cập nhật.

**Trước khi runtime chạy, KHÔNG được ghi PASS.** Trạng thái integration hiện tại: `CHƯA CHẠY`.
