# DATABASE — Lược đồ cơ sở dữ liệu

**Phiên bản:** 0.1 (Bước 2 — chờ Codex duyệt)
**Cập nhật:** 2026-09-17
**Hệ quản trị:** PostgreSQL (Supabase). Row Level Security bật cho **mọi** bảng.

## 1. Quy ước chung

- Tên bảng: số nhiều, snake_case (`classes`, `submissions`).
- Khóa chính: `id UUID DEFAULT gen_random_uuid()`.
- Mọi bảng có: `created_at TIMESTAMPTZ DEFAULT now()`, `updated_at TIMESTAMPTZ` (trigger auto-update).
- Không dùng `DELETE` cứng cho bảng nghiệp vụ — dùng `deleted_at TIMESTAMPTZ` (soft delete). Ngoại lệ: bảng log kỹ thuật.
- Immutable table (không cho UPDATE/DELETE): `ai_evaluations`, `audit_logs`, `ai_usage_logs`, `consent_records`, `prompt_version_history`. Enforce bằng RLS + trigger.
- Timestamp ở UTC; UI đổi sang Asia/Ho_Chi_Minh.

## 2. Bản đồ bảng

```
Auth & Người dùng
├── auth.users               (Supabase quản lý)
├── profiles                 (thông tin bổ sung + role — Codex A3 khoá quyền)
├── consent_records          (NĐ 13/2023, immutable)
├── data_deletion_requests   (Codex A14 — MVP)
└── audit_logs               (mọi thao tác nhạy cảm, immutable)

Lớp & Quyền
├── classes                  (Migration 004 — S2A)
├── class_memberships        (nhiều-nhiều student/teacher ↔ class — Migration 004 S2A, thay `class_members` cũ)
├── lesson_class_permissions (bài giảng ↔ class — Migration 006 S2C1, tách bảng theo Codex A6)
└── lesson_user_permissions  (bài giảng ↔ user cá nhân — Migration 006 S2C1, tách bảng theo Codex A6)

Bài giảng & Lỗi
├── lessons                  (link GitHub Pages + metadata)
├── error_categories         (loại lỗi — dùng trong MVP)
└── lesson_error_links       (Post-MVP, Q043 — MVP không tạo bảng này)

Đề bài & Giao bài
├── exam_prompts             (ngân hàng đề)
├── assignments              (giao bài cho lớp/cá nhân)
├── assignment_class_targets (Codex A6 tách bảng)
└── assignment_user_targets  (Codex A6 tách bảng)

Nộp bài & Chấm
├── criteria_sets            (định nghĩa bộ tiêu chí + trỏ prompt hiện dùng)
├── prompt_versions          (versioning prompt)
├── prompt_test_cases        (test case bắt buộc pass trước approve)
├── submissions              (bài học viên nộp)
├── ai_evaluations           (kết quả AI, immutable)
├── teacher_reviews          (bản teacher đã sửa)
└── job_queue                (hàng đợi chấm async)

Kiểm soát chi phí
├── quotas                   (quota theo user)
├── cost_limits              (trần chi phí toàn hệ thống)
└── ai_usage_logs            (mọi lần gọi AI, immutable)
```

## 3. Chi tiết bảng chính

### 3.1 `profiles`

```sql
-- S1A vòng 3: ON DELETE RESTRICT (không cascade — xem "Mô hình khoá ngoại" bên dưới).
CREATE TABLE profiles (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
  phone         TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_enrolled  BOOLEAN NOT NULL DEFAULT FALSE,
  metadata      JSONB DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

**Khoá EXECUTE function (Codex S1B vòng 2 + vòng 3 — migration 002 + 003):**

- **Nguyên nhân:** Supabase project có `ALTER DEFAULT PRIVILEGES` cấp EXECUTE ON FUNCTIONS cho anon/authenticated/service_role trên schema `public`. `REVOKE ALL … FROM PUBLIC` trong migration 001 **không** thu hồi grants riêng cho anon/authenticated.
- **Migration 002** (`20260919090000_lockdown_function_execute.sql`):
  - `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated`.
  - `GRANT EXECUTE` lại cho `authenticated` đúng 7 function allowlist (không `log_audit`, không 3 trigger fn).
- **Migration 003** (`20260919120000_verify_app_function_defaults.sql`) — Codex S1B vòng 3:
  - Xác minh 11 function ứng dụng cùng một owner (đọc `pg_proc.proowner`, không dùng text).
  - Guard: nếu owner = `supabase_admin` → RAISE (role hệ thống nằm ngoài phạm vi migration ứng dụng — không tự chiếm quyền).
  - `ALTER DEFAULT PRIVILEGES FOR ROLE <verified_app_owner> IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated`. Nếu runner không đủ quyền → `insufficient_privilege` bung ra, transaction rollback (không WARNING nuốt lỗi).
  - Kiểm hậu kỳ bằng `aclexplode(defaclacl)` + OID của anon/authenticated/PUBLIC (grantee = 0). Còn grant thừa → RAISE.
- **Giới hạn Postgres:** hardcode PUBLIC EXECUTE cho function mới không REVOKE được qua default privileges. Convention: mọi migration tạo function phải kết thúc `REVOKE ALL ON FUNCTION … FROM PUBLIC` explicit (đã áp dụng trong migration 001, verify bởi static test).

**Thực thi `is_active` ở tầng DB (Codex S1A vòng 4):**

- `is_active = false` **được enforce ở tầng database**, không chỉ giao diện hay Next.js route.
- Helper `public.is_current_user_active()` (SECURITY DEFINER, không nhận UUID, chỉ kiểm caller) được **inline vào cả 3 policy own** (`profiles_select_own`, `consent_select_own`, `deletion_select_own`) → tài khoản khoá SELECT thấy 0 rows.
- 3 RPC user-facing (`update_own_profile`, `record_consent`, `request_data_deletion`) kiểm `is_current_user_active()` sau `auth.uid() IS NULL` — RAISE `Tài khoản đã bị khóa.` (ERRCODE 42501) nếu bị khoá.
- `is_current_user_admin()` yêu cầu `role='admin' AND is_active=TRUE` → admin bị khoá không còn quyền admin.
- **JWT còn hạn cũng không vượt qua**: Supabase REST/RPC gọi trực tiếp vẫn bị chặn ở RLS/RPC.
- **Service role** là kênh máy chủ tin cậy để mở khoá tài khoản (bypass RLS mặc định).
- **Khoá tài khoản KHÔNG đồng nghĩa xoá dữ liệu** — profile/consent/audit/deletion_request vẫn tồn tại; chỉ chặn quyền sử dụng.

**Mô hình khoá ngoại (Codex S1A vòng 3):**

- `profiles.id → auth.users(id)` dùng **`ON DELETE RESTRICT`**. Không cascade — tránh trigger immutable của `consent_records`/`audit_logs` từ chối cascade và rollback dở dang.
- `consent_records.user_id → profiles(id)` **`ON DELETE RESTRICT`** (bảng immutable, phải bảo toàn bằng chứng consent).
- `audit_logs.actor_id → profiles(id)` **`ON DELETE RESTRICT`** (bảng immutable — SET NULL sẽ trigger UPDATE trên hàng cũ, bị trigger `tg_forbid_modification` chặn).
- `data_deletion_requests.user_id → profiles(id)` **`ON DELETE RESTRICT`** (giữ bằng chứng NĐ 13/2023).
- `data_deletion_requests.handled_by → profiles(id)` **`ON DELETE SET NULL`** — bảng không immutable; đây là dự phòng, thực tế RESTRICT ngoài kịch bản khiến case này khó xảy ra.
- **Khoá tài khoản** dùng `is_active = false` qua RPC `admin_update_profile_sensitive`, **không** dùng hard-delete.
- **Xoá/ẩn danh thực tế** chờ SOP pháp lý phê duyệt trong đợt sau. Status `completed` trong `data_deletion_requests` **KHÔNG** đồng nghĩa với "database đã tự động xoá dữ liệu" — chỉ ghi nhận quy trình hoàn tất theo SOP thủ công.

**Mô hình quyền (Codex A3 + S1A vòng 2):**

- `authenticated` **KHÔNG có UPDATE/INSERT/DELETE** trực tiếp trên `profiles` (đã `REVOKE ALL` + không có policy UPDATE).
- Đổi `full_name` chỉ qua RPC `update_own_profile(p_full_name)` — SECURITY DEFINER, tự lấy `auth.uid()`, kiểm ROW_COUNT, giới hạn 150 ký tự.
- Đổi `role`, `is_active`, `mfa_enrolled` chỉ qua RPC `admin_update_profile_sensitive(...)` — kiểm caller là admin bằng `is_current_user_admin()`, ghi audit sau UPDATE thành công.
- `service_role` giữ mặc định (kênh máy chủ tin cậy).
- Không dùng trigger guard theo JWT/GUC (client không thể giả lập).

```sql
-- RLS policies mẫu (viết đầy đủ ở migration)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_select_self       ON profiles FOR SELECT USING (id = auth.uid());
-- Ghi chú S2A vòng 1: bảng `class_members` bản đặc tả gốc đã đổi thành
-- `class_memberships` (Migration 004) với `membership_role` thay `role_in_class`.
CREATE POLICY profiles_select_teacher    ON profiles FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM class_memberships cm_student
    JOIN   class_memberships cm_teacher ON cm_teacher.class_id = cm_student.class_id
    WHERE  cm_student.user_id = profiles.id AND cm_student.membership_role = 'student'
      AND  cm_teacher.user_id = auth.uid() AND cm_teacher.membership_role = 'teacher'
      AND  cm_student.status = 'active' AND cm_teacher.status = 'active'
  )
);
CREATE POLICY profiles_select_admin      ON profiles FOR SELECT USING (
  (SELECT role FROM profiles WHERE id = auth.uid()) = 'admin'
);

-- KHÔNG có policy UPDATE/INSERT/DELETE cho student/teacher/admin trên profiles.
-- Mọi thay đổi đi qua RPC (SECURITY DEFINER, function owner có UPDATE).

CREATE OR REPLACE FUNCTION public.update_own_profile(p_full_name TEXT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_trimmed TEXT;
  v_rows INT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Chưa xác thực.' USING ERRCODE='28000'; END IF;
  v_trimmed := btrim(COALESCE(p_full_name, ''));
  IF char_length(v_trimmed) = 0 OR char_length(v_trimmed) > 150 THEN
    RAISE EXCEPTION 'full_name không hợp lệ.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.profiles SET full_name = v_trimmed, updated_at = now() WHERE id = v_uid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RAISE EXCEPTION 'Không tìm thấy profile.' USING ERRCODE='P0002'; END IF;
END;
$$;
```

**Test bắt buộc (Codex A3, S1A vòng 2):**
- Học viên gọi trực tiếp `UPDATE profiles SET role='admin' WHERE id=auth.uid()` → **permission denied** ngay ở tầng GRANT (không có UPDATE grant), không cần trigger guard.
- Học viên gọi RPC `update_own_profile('New Name')` → SUCCESS chỉ đổi `full_name` + `updated_at`.
- Học viên gọi RPC `admin_update_profile_sensitive(...)` → `Chỉ admin.` (helper `is_current_user_admin()`).
- `SUPABASE_SERVICE_ROLE_KEY` **chỉ** được import trong `lib/supabase/admin.ts` (server-only module); kiểm bundle client không chứa string này.

### 3.2 `classes` + `class_memberships` (Migration 004 — Codex S2A vòng 1)

**Ghi chú lịch sử:** bản DATABASE.md vòng 3 (S0) từng đặc tả tên bảng `class_members` với `role_in_class` + FK cascade + soft-delete qua `removed_at`. Codex chốt lại ở S2A (2026-09-21): dùng tên `class_memberships`, phân biệt trạng thái bằng `status` + `ended_at`, FK `ON DELETE RESTRICT` (không cascade — bảo toàn lịch sử). Đoạn dưới là spec chính thức của migration 004.

```sql
CREATE TABLE public.classes (
  id            UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  code          TEXT NOT NULL CHECK (char_length(btrim(code)) BETWEEN 1 AND 32),
  name          TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),
  description   TEXT CHECK (description IS NULL OR char_length(description) <= 2000),
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  start_date    DATE,
  end_date      DATE,
  created_by    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT classes_dates_ordered
    CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);
CREATE UNIQUE INDEX classes_code_ci_key ON public.classes (LOWER(code));
CREATE INDEX classes_status_idx ON public.classes (status);

CREATE TABLE public.class_memberships (
  id                UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  class_id          UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  user_id           UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  membership_role   TEXT NOT NULL CHECK (membership_role IN ('teacher','student')),
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  joined_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at          TIMESTAMPTZ,
  created_by        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT class_memberships_ended_after_joined
    CHECK (ended_at IS NULL OR ended_at >= joined_at)
);

-- Mỗi user chỉ có 1 membership `active` cho 1 lớp (giữ N inactive lịch sử).
CREATE UNIQUE INDEX class_memberships_unique_active_per_pair
  ON public.class_memberships (class_id, user_id) WHERE status = 'active';
CREATE INDEX class_memberships_class_idx      ON public.class_memberships (class_id, status);
CREATE INDEX class_memberships_user_idx       ON public.class_memberships (user_id, status);
CREATE INDEX class_memberships_class_role_idx ON public.class_memberships (class_id, membership_role, status);
```

**Trigger validate** `tg_class_memberships_validate` (BEFORE INSERT OR UPDATE, SECURITY DEFINER + SET search_path):
- `membership_role` phải khớp `profile.role`.
- Chặn `status='active'` khi `profile.is_active=false`.
- Bắt buộc `ended_at` khi `status='inactive'`.

**Helper SECURITY DEFINER (chống recursion RLS):**
- `is_class_teacher(uuid) → boolean`, `is_class_student(uuid) → boolean`, `is_class_member(uuid) → boolean`.
- STABLE, SET search_path, chỉ trả BOOLEAN — không lộ dữ liệu.
- REVOKE PUBLIC + GRANT authenticated (không anon).

**RLS:** ENABLE + FORCE. Chỉ `GRANT SELECT TO authenticated`; không INSERT/UPDATE/DELETE. Policy SELECT theo vai trò:
- `classes_select_admin`, `classes_select_teacher` (qua `is_class_teacher`), `classes_select_student` (qua `is_class_student`).
- `memberships_select_admin`, `memberships_select_own`, `memberships_select_teacher_of_class`.
- Không policy INSERT/UPDATE/DELETE cho authenticated. **Đường ghi chính thức là 6 RPC admin của S2B1 (migration 005, đã apply 2026-09-22)** — server gọi trong session admin để `auth.uid()` phản ánh đúng người thực hiện; service role chỉ dùng cho tác vụ hệ thống có kiểm soát, không dùng làm đường ghi thường xuyên (xem `docs/SECURITY.md` §3.1g và §3.1h).

**Cập nhật vòng 2 (Codex S2A vòng 2):**

- `classes.code = btrim(code)` và `classes.name = btrim(name)` — cấm khoảng trắng đầu/cuối. Unique case-insensitive `LOWER(code)` áp dụng trên giá trị chuẩn hoá.
- `class_memberships` có CHECK constraint lifecycle 2 chiều: `status='active' ⇒ ended_at IS NULL`; `status='inactive' ⇒ ended_at IS NOT NULL`. Kích hoạt lại phải đồng thời `status='active'` + `ended_at=NULL`; partial unique index chặn xung đột.
- Trigger `tg_validate_admin_creator` dùng chung cả 2 bảng — INSERT: `created_by` phải là admin đang active; UPDATE: `created_by` là immutable. SECURITY DEFINER + SET search_path + REVOKE PUBLIC.
- Trigger `tg_class_memberships_validate` sau vòng 2 chỉ kiểm cross-table (role khớp, is_active); lifecycle đã chuyển sang CHECK.

### 3.3 `lessons` + `lesson_class_permissions` + `lesson_user_permissions` (Migration 006 — Codex S2C1)

**Ghi chú lịch sử:** bản vòng 3 (S0) đặc tả `source_type` gồm cả `internal_html`/`packaged`, FK `ON DELETE CASCADE`, và `deleted_at` cho lessons. Codex chốt ở S2C1 (2026-09-23): MVP CHỈ chấp nhận `source_type='external_link'` (Q044) — không giữ chỗ giả cho phương án chưa triển khai; FK đổi thành `ON DELETE RESTRICT` (đồng bộ convention S2A "bảo toàn lịch sử"); soft archive qua `status` + `archived_at` (đồng bộ `classes`). Đoạn dưới là spec chính thức của Migration 006.

- **`public.lessons`**:
  - `id` UUID PK; `title` (btrim, 1-200); `slug` (btrim, 1-120, charset `[a-z0-9-]`, unique case-insensitive qua `LOWER(slug)`);
  - `description` (≤4000); `program`, `level`, `topic` TEXT; `order_no` INT ≥ 0;
  - `skill` CHECK `IN ('writing','vocabulary','grammar','listening','reading')` — **không 'speaking'** (Q002 + Q035);
  - `source_type` CHECK `= 'external_link'` (MVP CHỈ external — Q044); `source_url` NOT NULL, CHECK regex `^https://…` chặn `http`/`javascript`/`data`/`file`/`//` + chặn credential `user:pass@`; giới hạn độ dài 12-2048;
  - `is_public_warning` BOOLEAN DEFAULT TRUE (bật badge cảnh báo);
  - `status` ∈ `{active, archived}`; `archived_at` — CHECK lifecycle 2 chiều;
  - `created_by` FK profiles RESTRICT; timestamps.

- **`public.lesson_class_permissions`** (LCP):
  - FK `lesson_id` → lessons, `class_id` → classes, `granted_by` + `revoked_by` → profiles — TẤT CẢ `ON DELETE RESTRICT`;
  - `granted_at`, `revoked_at` timestamps; CHECK lifecycle: `(revoked_at IS NULL AND revoked_by IS NULL)` OR `(revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoked_at >= granted_at)`;
  - Partial unique index `(lesson_id, class_id) WHERE revoked_at IS NULL` — hỗ trợ cấp lại sau revoke.

- **`public.lesson_user_permissions`** (LUP): tương tự LCP với `user_id` → profiles; target user PHẢI role='student' AND is_active=TRUE (trigger `tg_validate_lup` chặn cấp cho admin/teacher/inactive).

**Function/trigger:**

- `tg_validate_lesson_creator` (BEFORE INSERT/UPDATE lessons): INSERT — `created_by` admin/teacher active + không cho INSERT status archived; UPDATE — `created_by`/`created_at` immutable; không cho un-archive (archived → active) qua UPDATE.
- `tg_validate_lcp`/`tg_validate_lup` (BEFORE INSERT/UPDATE): chặn cấp cho lesson/class không active, chặn LUP cho non-student/inactive, `granted_by` immutable, revoke immutable (không unset revoked_at).
- `tg_lessons_touch_updated_at` (BEFORE UPDATE lessons): cập nhật `updated_at`.
- `is_lesson_creator(uuid)`: STABLE — kiểm caller là creator.
- `can_current_user_view_lesson(uuid)`: STABLE — chống recursion RLS; trả TRUE nếu caller active + lesson active + có LUP active hoặc LCP active với membership student active.

**RLS**: ENABLE + FORCE cả 3 bảng. `REVOKE ALL FROM PUBLIC, anon, authenticated` sau đó `GRANT SELECT TO authenticated`. Không có policy INSERT/UPDATE/DELETE. Đường ghi chính thức = RPC admin/teacher S2C2 (chưa xây).

**Policy SELECT (11 tổng — cập nhật vòng 2):**
- `lessons_select_admin` / `lessons_select_teacher_own` (creator) / `lessons_select_student_via_permission` (active + can_view).
- `lcp_select_admin` / `lcp_select_teacher_of_class` / `lcp_select_teacher_lesson_creator` / `lcp_select_student_in_class` (chỉ khi lesson active + permission active).
- `lup_select_admin` / `lup_select_teacher_lesson_creator` / **`lup_select_teacher_of_student`** (vòng 2 — teacher xem LUP của student trong lớp mình phụ trách, kể cả lesson do teacher khác tạo) / `lup_select_own` (chỉ chính mình + permission active + lesson active).

**Audit view (S2C2):** UI không mở `source_url` trực tiếp mà không ghi `lesson.view`; RPC/server action sẽ ghi `log_audit` trước khi trả URL. Meta chỉ có `actor_id` (từ `auth.uid()`), `lesson_id`, `timestamp` server — không email, token, hay URL có query nhạy cảm.

**Cảnh báo public (Q044):** vì GH Pages là link công khai, audit chỉ chứng minh thao tác mở qua hệ thống, KHÔNG ngăn người dùng chia sẻ URL. UI S2C3 phải hiện badge "Bài giảng công khai — không chia sẻ liên kết ra ngoài." Không tuyên bố bảo vệ hoàn toàn.

### 3.4 `error_categories` (MVP) + `lesson_error_links` (**Post-MVP — Q043**)

`error_categories` **là bảng MVP** — AI chấm gán `errors[].category_key` khớp `error_categories.key`.

```sql
CREATE TABLE error_categories (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key           TEXT UNIQUE NOT NULL,     -- 'cohesion', 'subject_verb_agreement', ...
  label_vi      TEXT NOT NULL,
  description   TEXT,
  applies_to    TEXT[] NOT NULL DEFAULT ARRAY['ielts_writing_task2'],
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

`lesson_error_links` **KHÔNG thuộc MVP** (Codex Q043 / vòng 5). Thiết kế dự kiến để tham khảo Post-MVP:

```sql
-- POST-MVP — KHÔNG tạo trong migration MVP, chỉ giữ ở đây làm tham chiếu G2-M.
-- CREATE TABLE lesson_error_links (
--   id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
--   lesson_id      UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
--   category_id    UUID NOT NULL REFERENCES error_categories(id) ON DELETE CASCADE,
--   weight         NUMERIC(3,2) NOT NULL DEFAULT 0.5 CHECK (weight >= 0 AND weight <= 1),
--   configured_by  UUID NOT NULL REFERENCES profiles(id),
--   created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
--   UNIQUE (lesson_id, category_id)
-- );
```

### 3.5 `exam_prompts` (ngân hàng đề)

```sql
CREATE TABLE exam_prompts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL,
  type            TEXT NOT NULL CHECK (type IN (
                    'ielts_t1_academic','ielts_t1_general','ielts_t2',
                    'vstep_p1','vstep_p2'
                  )),
  level_tag       TEXT,
  topic_tag       TEXT,
  prompt_text     TEXT NOT NULL,
  image_url       TEXT,           -- Task 1 Academic có biểu đồ
  word_limit_min  INT,
  time_limit_min  INT,
  is_shared       BOOLEAN NOT NULL DEFAULT FALSE,
  created_by      UUID NOT NULL REFERENCES profiles(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ
);
```

### 3.6 `assignments` + `assignment_class_targets` + `assignment_user_targets`

```sql
CREATE TABLE assignments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_prompt_id UUID NOT NULL REFERENCES exam_prompts(id),
  title          TEXT,
  instructions   TEXT,
  due_at         TIMESTAMPTZ,
  created_by     UUID NOT NULL REFERENCES profiles(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Codex A6: Tách bảng thay vì polymorphic.
CREATE TABLE assignment_class_targets (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id  UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  class_id       UUID NOT NULL REFERENCES classes(id)     ON DELETE CASCADE,
  UNIQUE (assignment_id, class_id)
);

CREATE TABLE assignment_user_targets (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id  UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  user_id        UUID NOT NULL REFERENCES profiles(id)    ON DELETE CASCADE,
  UNIQUE (assignment_id, user_id)
);
```

**Ngăn** (Codex A6):
- Không thể giao bài cho class/user không tồn tại (FK).
- Không có bản ghi mồ côi khi xoá class/user (CASCADE).
- Ứng dụng phải kiểm quyền teacher chủ nhiệm lớp trước khi INSERT `assignment_class_targets` (RLS policy).

### 3.7 `criteria_sets` + `prompt_versions` + `prompt_test_cases`

```sql
CREATE TABLE criteria_sets (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key                       TEXT UNIQUE NOT NULL,   -- 'ielts_writing_task2', ...
  label_vi                  TEXT NOT NULL,
  scale_min                 NUMERIC(4,2) NOT NULL,
  scale_max                 NUMERIC(4,2) NOT NULL,
  scale_step                NUMERIC(3,2) NOT NULL,
  active_prompt_version_id  UUID,   -- FK ràng buộc bổ sung bên dưới
  criteria_definition       JSONB NOT NULL,  -- danh sách tiêu chí + label_vi
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE prompt_versions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  criteria_set_id   UUID NOT NULL REFERENCES criteria_sets(id),
  version_no        INT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft','testing','approved','retired')),
  system_prompt     TEXT NOT NULL,
  user_prompt_template TEXT NOT NULL,     -- có placeholder {{prompt_text}}, {{student_text}}
  output_schema     JSONB NOT NULL,       -- copy của EvaluationResult v1 (freeze theo phiên bản)
  test_pass_summary JSONB,                -- summary chạy test case
  created_by        UUID NOT NULL REFERENCES profiles(id),
  approved_by       UUID REFERENCES profiles(id),
  activated_at      TIMESTAMPTZ,
  retired_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (criteria_set_id, version_no)
);

ALTER TABLE criteria_sets
  ADD CONSTRAINT fk_active_prompt
  FOREIGN KEY (active_prompt_version_id) REFERENCES prompt_versions(id);

-- Codex A4: Trigger đầy đủ — verify tồn tại, approved, thuộc chính criteria_set,
-- xử lý NULL không cho lọt qua, ngăn sửa nội dung prompt approved/retired.
CREATE OR REPLACE FUNCTION check_active_prompt_status() RETURNS trigger AS $$
DECLARE
  v_status TEXT;
  v_owner  UUID;
BEGIN
  IF NEW.active_prompt_version_id IS NULL THEN
    RETURN NEW; -- cho phép chưa active
  END IF;

  SELECT status, criteria_set_id
    INTO v_status, v_owner
    FROM prompt_versions
   WHERE id = NEW.active_prompt_version_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'active_prompt_version_id % không tồn tại', NEW.active_prompt_version_id;
  END IF;

  IF v_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'active_prompt_version_id % có status=% (yêu cầu approved)',
      NEW.active_prompt_version_id, v_status;
  END IF;

  IF v_owner IS DISTINCT FROM NEW.id THEN
    RAISE EXCEPTION 'active_prompt_version_id % không thuộc criteria_set % (thuộc %)',
      NEW.active_prompt_version_id, NEW.id, v_owner;
  END IF;

  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_active_prompt
BEFORE INSERT OR UPDATE ON criteria_sets
FOR EACH ROW EXECUTE FUNCTION check_active_prompt_status();

-- Codex A4: Chống sửa prompt đã approved / retired
CREATE OR REPLACE FUNCTION guard_prompt_immutable_after_approve() RETURNS trigger AS $$
BEGIN
  IF OLD.status IN ('approved','retired') THEN
    -- Cho phép chỉ chuyển status approved -> retired hoặc gán retired_at.
    IF NEW.system_prompt       IS DISTINCT FROM OLD.system_prompt
       OR NEW.user_prompt_template IS DISTINCT FROM OLD.user_prompt_template
       OR NEW.output_schema    IS DISTINCT FROM OLD.output_schema
       OR NEW.version_no       IS DISTINCT FROM OLD.version_no
       OR NEW.criteria_set_id  IS DISTINCT FROM OLD.criteria_set_id
    THEN
      RAISE EXCEPTION 'Không được sửa nội dung prompt đã approved/retired (id=%)', OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prompt_immutable
BEFORE UPDATE ON prompt_versions
FOR EACH ROW EXECUTE FUNCTION guard_prompt_immutable_after_approve();

-- Codex A4: Đảm bảo cùng lúc chỉ 1 prompt approved / criteria_set
CREATE UNIQUE INDEX uniq_one_approved_per_criteria
  ON prompt_versions(criteria_set_id)
  WHERE status = 'approved';

-- Codex A4: RPC kích hoạt-retire trong 1 transaction
CREATE OR REPLACE FUNCTION activate_prompt_version(p_new_version_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_criteria_set_id UUID;
BEGIN
  SELECT criteria_set_id INTO v_criteria_set_id
    FROM prompt_versions WHERE id = p_new_version_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'prompt % không tồn tại', p_new_version_id; END IF;

  -- Retire prompt approved cũ (nếu có)
  UPDATE prompt_versions
     SET status = 'retired', retired_at = now()
   WHERE criteria_set_id = v_criteria_set_id
     AND status = 'approved'
     AND id <> p_new_version_id;

  -- Đưa prompt mới lên approved (nếu đang testing/draft)
  UPDATE prompt_versions
     SET status = 'approved', activated_at = now()
   WHERE id = p_new_version_id
     AND status IN ('draft','testing');

  -- Cập nhật criteria_sets
  UPDATE criteria_sets
     SET active_prompt_version_id = p_new_version_id,
         updated_at = now()
   WHERE id = v_criteria_set_id;
END;
$$;

CREATE TABLE prompt_test_cases (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  criteria_set_id UUID NOT NULL REFERENCES criteria_sets(id),
  label           TEXT NOT NULL,
  student_text    TEXT NOT NULL,
  expected_notes  TEXT,          -- ghi chú của admin về kết quả kỳ vọng
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### 3.8 `submissions`

```sql
CREATE TABLE submissions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id   UUID REFERENCES assignments(id),   -- có thể null nếu tự luyện
  student_id      UUID NOT NULL REFERENCES profiles(id),
  exam_prompt_id  UUID NOT NULL REFERENCES exam_prompts(id),
  criteria_set_id UUID NOT NULL REFERENCES criteria_sets(id),
  source_type     TEXT NOT NULL CHECK (source_type IN ('text','handwriting')),   -- MVP chỉ 'text'
  student_text    TEXT NOT NULL,
  word_count      INT NOT NULL,
  cache_key       TEXT NOT NULL,   -- Codex A1: SHA256(student_id || student_text || exam_prompt_text_hash || criteria_set_id || prompt_version_id || schema_version). Chuẩn hoá KHÔNG lowercase; chỉ đồng nhất line ending (\r\n → \n) và trim whitespace cuối dòng.
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','ai_scored','teacher_reviewed','teacher_edited','blocked','error')),
  submitted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_submissions_student ON submissions(student_id, submitted_at DESC);
CREATE INDEX idx_submissions_status  ON submissions(status);
CREATE INDEX idx_submissions_cache   ON submissions(cache_key);
```

### 3.9 `ai_evaluations` — IMMUTABLE

```sql
CREATE TABLE ai_evaluations (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id          UUID NOT NULL REFERENCES submissions(id) ON DELETE RESTRICT,
  prompt_version_id      UUID NOT NULL REFERENCES prompt_versions(id),
  result_json            JSONB NOT NULL,            -- EvaluationResult v1, đã validate schema
  raw_response           TEXT,                      -- Codex A7: mặc định NULL. Chỉ ghi khi env AI_DEBUG_RAW=true (dev/staging), không dùng dữ liệu học viên thật, TTL 7 ngày (job cron xoá)
  provider               TEXT NOT NULL,             -- server ghi
  model                  TEXT NOT NULL,             -- server ghi
  input_tokens           INT,                       -- server ghi
  output_tokens          INT,                       -- server ghi
  cost_usd               NUMERIC(10,6),             -- server ghi
  cache_hit              BOOLEAN NOT NULL DEFAULT FALSE,
  generated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Codex A7: cột operational metadata (provider, model, tokens, cost, generated_at)
-- do server thêm khi INSERT — KHÔNG lấy từ output AI. Ứng dụng phải strip các
-- key này khỏi result_json trước khi lưu (nếu AI tự thêm vào output, xem như bất
-- thường và log warning).

-- Immutability
REVOKE UPDATE, DELETE ON ai_evaluations FROM PUBLIC;
CREATE OR REPLACE FUNCTION forbid_modification() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Bảng % là immutable', TG_TABLE_NAME; END $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_ai_evaluations_immutable
BEFORE UPDATE OR DELETE ON ai_evaluations
FOR EACH ROW EXECUTE FUNCTION forbid_modification();
```

### 3.10 `teacher_reviews`

```sql
CREATE TABLE teacher_reviews (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id     UUID NOT NULL REFERENCES submissions(id) ON DELETE RESTRICT,
  based_on_ai_id    UUID NOT NULL REFERENCES ai_evaluations(id),
  edited_by         UUID NOT NULL REFERENCES profiles(id),
  result_json       JSONB NOT NULL,     -- EvaluationResult v1 (đã sửa)
  diff_json         JSONB NOT NULL,     -- JSON Patch RFC 6902 giữa AI và teacher
  notes             TEXT,
  is_final          BOOLEAN NOT NULL DEFAULT TRUE,
  edited_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Codex A5: unique partial index thay cho EXCLUDE (tránh yêu cầu extension btree_gist).
CREATE UNIQUE INDEX uniq_one_final_review_per_submission
  ON teacher_reviews(submission_id)
  WHERE is_final = TRUE;
```

**Quy trình sửa lại (Codex A5) — bắt buộc chạy trong 1 transaction:**

```sql
CREATE OR REPLACE FUNCTION submit_teacher_review(
  p_submission_id UUID,
  p_based_on_ai   UUID,
  p_result        JSONB,
  p_diff          JSONB,
  p_notes         TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_id UUID;
  v_editor UUID := auth.uid();
BEGIN
  -- Đảm bảo editor là teacher chủ nhiệm lớp của student hoặc admin (check ở app layer + RLS phụ)
  -- (giả định app đã kiểm; RPC vẫn có thể check thêm nếu cần)

  -- Chuyển bản final cũ (nếu có) sang false
  UPDATE teacher_reviews
     SET is_final = FALSE
   WHERE submission_id = p_submission_id AND is_final = TRUE;

  -- Insert bản mới
  INSERT INTO teacher_reviews(submission_id, based_on_ai_id, edited_by, result_json, diff_json, notes, is_final)
  VALUES (p_submission_id, p_based_on_ai, v_editor, p_result, p_diff, p_notes, TRUE)
  RETURNING id INTO v_new_id;

  -- Cập nhật submissions
  UPDATE submissions
     SET status = CASE WHEN p_diff = '[]'::jsonb THEN 'teacher_reviewed' ELSE 'teacher_edited' END,
         updated_at = now()
   WHERE id = p_submission_id;

  -- Audit log
  INSERT INTO audit_logs(actor_id, action, target_type, target_id, meta)
  VALUES (v_editor, 'edit_review', 'submission', p_submission_id,
          jsonb_build_object('new_review_id', v_new_id, 'has_diff', p_diff <> '[]'::jsonb));

  RETURN v_new_id;
END;
$$;
```

**Nếu transaction lỗi:** rollback tự động → submission giữ bản final cũ (không bao giờ mồ côi).

**Ghi chú:**
- Cùng 1 submission có thể có nhiều `teacher_reviews` (giáo viên sửa nhiều lần). Chỉ 1 bản `is_final = TRUE` tại 1 thời điểm nhờ unique partial index.

### 3.11 `job_queue`

**Ghi chú Q016:** công nghệ hàng đợi thực tế (Postgres+Vercel Cron / Supabase Edge Functions+pg_cron / QStash) sẽ chốt ở spike S4. Bảng dưới đây là **contract dữ liệu tối thiểu** cho phương án nội bộ Postgres; nếu chọn ngoài, cần bảng này để trace lịch sử job.

```sql
CREATE TABLE job_queue (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type          TEXT NOT NULL,              -- 'grade_writing'
  payload           JSONB NOT NULL,
  idempotency_key   TEXT NOT NULL,              -- Q015: dedupe gọi AI
  status            TEXT NOT NULL DEFAULT 'queued'
                    CHECK (status IN ('queued','processing','completed','failed')),
  attempts          INT NOT NULL DEFAULT 0,
  max_attempts      INT NOT NULL DEFAULT 3,     -- 1 lần chính + 2 retry transient
  timeout_ms        INT NOT NULL DEFAULT 90000, -- Q015: 90 giây/lần gọi AI
  last_error        TEXT,
  last_error_code   TEXT,                       -- 'timeout' | 'rate_limit' | 'provider_5xx' | 'schema' | 'unknown'
  scheduled_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at        TIMESTAMPTZ,
  finished_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (idempotency_key)
);
CREATE INDEX idx_job_queue_ready ON job_queue(status, scheduled_at) WHERE status = 'queued';
CREATE INDEX idx_job_queue_stuck ON job_queue(started_at) WHERE status = 'processing';
```

**Trạng thái công việc (Q015):** `queued` → `processing` → `completed` | `failed`.
- `queued`: đã enqueue, chờ worker.
- `processing`: worker đã claim, đang chạy.
- `completed`: hoàn thành, `ai_evaluations` đã ghi.
- `failed`: đã đạt `max_attempts` hoặc gặp lỗi không retry được.

**Ràng buộc:**
- `UNIQUE(idempotency_key)`: chèn trùng key sẽ bị DB reject; ứng dụng phải catch conflict và trả kết quả cũ (từ `ai_evaluations` có cùng key).
- Job stuck (đang `processing` quá `timeout_ms × 2`) → cron dọn: chuyển về `queued` với `attempts += 1` hoặc `failed` nếu quá `max_attempts`.

### 3.12 Kiểm soát chi phí

```sql
CREATE TABLE quotas (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES profiles(id),
  period         TEXT NOT NULL CHECK (period IN ('week','month')),
  max_calls      INT NOT NULL,
  active_from    TIMESTAMPTZ NOT NULL DEFAULT now(),
  active_to      TIMESTAMPTZ,
  UNIQUE (user_id, period, active_from)
);

CREATE TABLE cost_limits (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope          TEXT NOT NULL CHECK (scope IN ('daily','monthly')),
  limit_usd      NUMERIC(10,2) NOT NULL,
  active_from    TIMESTAMPTZ NOT NULL DEFAULT now(),
  active_to      TIMESTAMPTZ,
  set_by         UUID NOT NULL REFERENCES profiles(id)
);

CREATE TABLE ai_usage_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id     UUID REFERENCES submissions(id),
  ai_evaluation_id  UUID REFERENCES ai_evaluations(id),
  provider          TEXT NOT NULL,
  model             TEXT NOT NULL,
  prompt_version_id UUID REFERENCES prompt_versions(id),
  idempotency_key   TEXT,                              -- Q015: trace mọi lần gọi có key
  input_tokens      INT,
  output_tokens     INT,
  cost_usd          NUMERIC(10,6),
  cache_hit         BOOLEAN NOT NULL DEFAULT FALSE,
  called_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_usage_logs_time ON ai_usage_logs(called_at);
```

Immutability trên `ai_usage_logs`: cùng cách với `ai_evaluations`.

### 3.13 `consent_records` — IMMUTABLE

```sql
CREATE TABLE consent_records (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES profiles(id),
  policy_version  TEXT NOT NULL,
  ip_address      INET,
  user_agent      TEXT,
  accepted_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### 3.14a `data_deletion_requests` (Codex A14 — NĐ 13/2023)

```sql
CREATE TABLE data_deletion_requests (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES profiles(id),
  status            TEXT NOT NULL DEFAULT 'received'
                    CHECK (status IN ('received','in_review','executing','completed','rejected','withdrawn')),
  reason            TEXT,               -- ghi chú của user khi gửi
  requested_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  handled_by        UUID REFERENCES profiles(id),
  handled_at        TIMESTAMPTZ,
  resolution_note   TEXT,
  metadata          JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX idx_deletion_status ON data_deletion_requests(status, requested_at DESC);
```

**Ràng buộc:**
- Học viên INSERT được (RLS: `user_id = auth.uid()`).
- Học viên SELECT được request của mình.
- Chỉ admin UPDATE `status`, `handled_by`, `handled_at`, `resolution_note`.
- Mỗi transition status ghi `audit_logs` (`action = 'update_deletion_status'`).
- Xoá/anonymize thực tế theo chính sách lưu trữ đã được duyệt pháp lý (Codex A10), **không tự động chạy** cho đến khi có SOP.

### 3.14b `audit_logs` — IMMUTABLE

```sql
CREATE TABLE audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id     UUID NOT NULL REFERENCES profiles(id),
  action       TEXT NOT NULL,          -- 'grant_account','edit_review','override_quota',...
  target_type  TEXT,
  target_id    UUID,
  meta         JSONB,
  ip_address   INET,
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_actor  ON audit_logs(actor_id, created_at DESC);
CREATE INDEX idx_audit_action ON audit_logs(action, created_at DESC);
```

## 4. RLS — quy tắc chính (tổng quan, chi tiết viết theo migration)

- **profiles**: SELECT/UPDATE của mình; teacher SELECT của học viên trong lớp mình; admin all + audit log.
- **classes / class_memberships** (Migration 004 S2A): student SELECT chỉ lớp mình. Teacher SELECT lớp mình phụ trách. Admin all. Đường ghi: 6 RPC admin của S2B1 (không INSERT/UPDATE/DELETE trực tiếp cho authenticated).
- **lessons / lesson_class_permissions / lesson_user_permissions** (Migration 006 S2C1): student SELECT lessons active có `lesson_class_permissions` active khớp class mình (qua `class_memberships` active với `membership_role='student'`) hoặc `lesson_user_permissions` active khớp user. Teacher SELECT lessons mình tạo (kể cả archived để review) + permission trong phạm vi mình quản lý. Admin all. Đường ghi: sẽ có RPC admin/teacher ở S2C2.
- **exam_prompts**: student **KHÔNG** SELECT trực tiếp (chỉ qua assignment). Teacher SELECT của mình + shared. Admin all.
- **assignments**: student SELECT khi có bản ghi `assignment_class_targets` khớp class mình hoặc `assignment_user_targets` khớp user. Teacher CRUD của mình + WITH CHECK lớp thuộc quyền chủ nhiệm. Admin all.
- **submissions**: student CRUD của mình (soft delete không cho); teacher SELECT trong lớp mình; admin all.
- **ai_evaluations / teacher_reviews**: student SELECT chỉ của submission mình + khi status = teacher_reviewed hoặc là snapshot đầu tiên (nếu Q013 cho phép). Teacher SELECT + INSERT teacher_review. Admin all.
- **prompt_versions, criteria_sets**: **CHỈ admin** SELECT/CRUD.
- **quotas, cost_limits, ai_usage_logs**: **CHỈ admin** SELECT.
- **audit_logs, consent_records**: append-only cho mọi role; SELECT chỉ admin.

## 5. Migration & seed

**Migration history baseline (Codex S2A vòng 4):** Supabase dev hiện KHÔNG dùng bảng `supabase_migrations.schema_migrations`; migration 001-006 đã được apply trực tiếp qua SQL runner. Trước khi dùng `supabase db push` hoặc triển khai môi trường mới, PHẢI thực hiện bước baseline / repair migration history có kiểm soát (tạo bảng, chèn record ứng với các migration đã apply). **Không được để CLI apply lại migration đã có** — sẽ conflict với schema đã tồn tại. Công việc này thuộc sprint triển khai production/pilot.

**Migration 005 (S2B1, đã apply 2026-09-22 vòng 4):** 6 RPC admin quản lý lớp — `create_class`, `update_class`, `archive_class`, `assign_teacher`, `add_student`, `end_membership` + helper `_require_admin`. SHA `7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817`. 55/55 integration PASS. Xem `docs/SECURITY.md` §3.1h và `docs/S2B1_INTEGRATION_RESULTS.md`.

**Migration 006 (S2C1 vòng 4, ĐÃ apply 2026-09-24):** 3 bảng `lessons` + `lesson_class_permissions` + `lesson_user_permissions` + 7 function (3 helper + 4 trigger) + 11 RLS policy. SHA: `77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d` (giữ nguyên vòng 3, không sửa file khi apply). Apply lên `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`). Integration runtime: **74/74 PASS, 0 FAIL, 0 DEFERRED** trong 1 transaction BEGIN/ROLLBACK. Rollback sạch tuyệt đối. Xem `docs/S2C1_INTEGRATION_RESULTS.md`.

**Migration 007 (S2C2 vòng 4, ĐÃ apply 2026-09-26, Codex nghiệm thu 2026-09-28):** 5 helper (4 DEFINER + 1 INVOKER validate URL) + 8 RPC public quản lý bài giảng, phân quyền và record_lesson_view. SHA: `d0d83e5321b835eba26fdd451653834a2f1c87bbd4f14d3dc24018810ad80f88` (giữ nguyên qua 4 vòng, apply không sửa file). Apply lên `chi-lan-huong-web-dev` (ref `uumqymwawytbfmiryqeo`). Integration runtime: **57/57 PASS, 0 FAIL, 0 DEFERRED**. Rollback sạch 8/8 bảng, 13/13 function preserved. Xem `docs/SECURITY.md` §3.1j và `docs/S2C2_INTEGRATION_RESULTS.md`.

**S2C3 platform vòng 1 (2026-09-28):** KHÔNG tạo migration mới. Data-access layer `lib/lessons/**` (types + errors + rpc + queries) là lớp TypeScript wrapper cho 8 RPC S2C2 + SELECT với RLS. Contract chi tiết ở `docs/S2C3_PLATFORM_CONTRACT.md`. RLS giới hạn cho teacher/student SELECT `profiles`/`classes` khác → giảm contract vòng 1 (bỏ join tên); vòng sau có thể cần RPC đọc riêng cho enrich metadata nếu Codex duyệt.

**Migration 008 (S2C3.5 Picker Platform vòng 1, CHƯA apply — 2026-10-01):** 1 helper `_escape_ilike_literal(TEXT)` INVOKER + IMMUTABLE + 1 RPC public `search_lesson_student_candidates(TEXT, UUID, INT)` DEFINER + STABLE. File: `supabase/migrations/20261001120000_lesson_candidate_search.sql`. Mục đích: cho UI picker thay thế việc paste UUID. Class picker tái sử dụng RLS `classes` (không cần RPC mới). Student picker bắt buộc RPC vì RLS `profiles` chỉ cho admin + own → teacher không SELECT được profile student khác. Guard DB: auth + active + role ∈ {admin,teacher} + teacher scope qua `class_memberships`. Trả `TABLE(student_id, display_name, class_ids[], class_codes[])` — không email/phone/role/password. Validate input: cap 100 ký tự + chặn control char, escape wildcard, limit clamp [1,50]. Static test 30 case. **CHƯA apply Supabase dev**. Xem `docs/S2C3_PLATFORM_CONTRACT.md` §4a và `docs/SECURITY.md` §3.1l.

- Thư mục: `supabase/migrations/YYYYMMDDHHMM_<name>.sql`
- Seed cơ bản (không dùng dữ liệu thật):
  - 1 admin `admin@example.local`
  - 1 teacher `teacher@example.local`
  - 3 student `student{1..3}@example.local`
  - `criteria_sets` 5 bản ghi (IELTS T1 Academic, T1 General, T2, VSTEP P1, P2)
  - `error_categories` 10-15 loại lỗi phổ biến
  - `prompt_versions` khởi tạo bản `draft` v1 cho mỗi criteria_set
  - `exam_prompts` 5 đề Task 2 + 3 đề VSTEP (nếu Chị Hương cấp)

**Không** import dữ liệu học viên thật vào seed.

## 6. Ràng buộc bổ sung phải thi hành ở tầng ứng dụng

- Kiểm tra `submissions.word_count` ≥ ngưỡng của `exam_prompts.word_limit_min` trước khi chấm; nếu thiếu, vẫn cho nộp nhưng đánh cờ `metadata.under_word_limit = true` gửi cho AI.
- Không cho tạo mới `submissions` khi:
  - Đã vượt `quotas.max_calls` của user trong kỳ hiện tại.
  - Đã vượt `cost_limits` hôm nay/tháng nay.
- Chỉ cho `teacher_reviews.edited_by` khi user là teacher của lớp chứa `submissions.student_id`, hoặc admin.

## 7. Điểm còn mở

- Chưa quyết định bảng `notifications` (thông báo học viên khi bài đã chấm) — đề xuất dùng Supabase Realtime channel + client toast; nếu cần persistence, thêm sau.
- `error_categories.applies_to` là mảng — nếu cần chuẩn hoá hơn, có thể chuẩn hoá thành bảng phụ; hiện nay mảng đủ cho MVP.
- Bảng `data_deletion_requests` đã đưa vào MVP (Codex A14). SOP xoá/anonymize thực tế chờ pháp lý duyệt (Codex A10).
