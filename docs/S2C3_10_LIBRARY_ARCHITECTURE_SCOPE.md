# S2C3.10 Library Catalog — Architecture scope note (vòng 4 finding)

**Mục tiêu:** làm rõ ý nghĩa nghiệp vụ của `learning_resources` (migration 009)
và tách bạch với 3 tầng quyền sẵn có — `lessons`, `classes`, `lesson_*_permissions`.

**Trạng thái:** note mô tả CONTRACT HIỆN TẠI theo source migration 009 + migration
001-008 đã apply. KHÔNG tự sửa policy. Nếu Codex muốn đổi contract (ví dụ
scope resources theo creator), cần draft migration riêng.

---

## 1. `learning_resources` là KHO DÙNG CHUNG (shared library)

### Căn cứ từ source migration 009

Policy teacher SELECT (`supabase/migrations/20261013120000_learning_resources_catalog.sql` dòng 221-229):

```sql
CREATE POLICY learning_resources_select_teacher
    ON public.learning_resources
    FOR SELECT
    TO authenticated
    USING (
        status = 'active'
        AND public.is_current_user_active()
        AND (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'teacher'
    );
```

Điều kiện: `role='teacher' AND is_active=TRUE AND status='active'`. **KHÔNG có
điều kiện `created_by = auth.uid()`**, **KHÔNG có mapping qua `classes`/
`class_memberships`**. Nghĩa là:

- MỌI teacher active trong hệ thống đều thấy MỌI learning_resources với
  `status='active'`, bất kể resource do ai (admin nào) tạo.
- MỌI teacher active thấy MỌI variants của resource visible — qua policy
  `learning_resource_variants_select_teacher` yêu cầu parent `status='active'`
  (dòng 247-258).

Không có khái niệm "resource riêng teacher" hoặc "resource của lớp A".

### So với `lessons` (migration 006)

Lessons có policy teacher SCOPE theo creator:

```sql
CREATE POLICY lessons_select_teacher_own
    ON public.lessons FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND public.is_lesson_creator(id)
    );
```

→ Teacher CHỈ thấy lesson do mình tạo (`created_by = auth.uid()`).

**Hai thiết kế khác hẳn.** Khác biệt KHÔNG do nhầm lẫn mà do mục đích nghiệp
vụ (xem §2).

---

## 2. Căn cứ nghiệp vụ cho scope "shared across all teachers active"

### Bối cảnh business

- Hệ thống hiện phục vụ 1 giáo viên chính (cô Lê Viên Lan Hương) + các trợ
  giảng (teacher role) hỗ trợ.
- Thư viện học liệu (link ngoài: Google Drive, Docs, Classroom...) do admin
  (cô Hương) curate làm reference chung — các teacher cần truy cập cùng một
  tập để hướng dẫn học viên nhất quán.
- Khác với `lessons` — lessons là **assignable unit** teacher tự tạo cho lớp
  mình phụ trách; resource KHÔNG assignable, chỉ là **reference material**.

### Metadata + URL teacher được đọc

Theo migration 009:

| Trường | Teacher thấy? | Ghi chú |
| :-- | :-- | :-- |
| `id`, `code`, `title`, `description` | Có | Metadata hiển thị trong UI thư viện |
| `program`, `unit`, `level`, `skill`, `topic` | Có | Trường filter + categorization |
| `category_group`, `audience` | Có | `audience='teacher'` nghĩa là bản teacher-only (vd đáp án, giáo án) — teacher cần để soạn giảng |
| `status`, `display_order` | Có (chỉ status='active') | — |
| `created_by`, `created_at`, `updated_at` | Có | Audit trail — không nhạy cảm vì không expose profile data |

Variants (bảng `learning_resource_variants`):

| Trường | Teacher thấy? | Ghi chú |
| :-- | :-- | :-- |
| `variant_code`, `language`, `display_label` | Có | — |
| `source_url` | **CÓ** | External HTTPS link — teacher mở trực tiếp qua UI; KHÔNG bị gated qua `record_lesson_view` (vì resource không phải assignable unit) |

### Hệ quả rủi ro cần Codex xác nhận

- **Teacher mới onboarded (chưa có class active)** vẫn thấy toàn bộ catalog.
  Hợp lý nếu cô Hương coi catalog là "sổ tay giảng dạy chung"; không hợp lý
  nếu muốn scope theo nhóm teacher.
- **Teacher cũ đã inactive** (`is_active=FALSE`) bị cut off ngay — ✓ đúng
  hợp đồng.
- **Audience='teacher'** (bản giáo án/đáp án) hiển thị cho MỌI teacher
  active, không chỉ teacher cần. Nếu có nhu cầu "chỉ teacher nhất định xem
  key answer", migration 009 KHÔNG đủ — cần policy per-resource hoặc per-
  group (chưa có).

Codex vòng 4 yêu cầu xác nhận: thiết kế "all-teacher visibility" này ĐÚNG Ý
nghiệp vụ hay cần scope chặt hơn?

---

## 3. Phân biệt 3 tầng quyền (CÓ, không được trộn)

Migration 009 KHÔNG thêm quyền xem lớp / xem học viên / giao bài. Catalog
`learning_resources` là layer tham khảo riêng biệt.

| Tầng | Bảng | Scope | Cấp quyền qua | Migration |
| :-- | :-- | :-- | :-- | :-- |
| **Kho chung** (reference) | `learning_resources`, `learning_resource_variants` | admin: all · teacher active: active · student: ∅ (fail-closed) | RLS policy static (không có LCP/LUP riêng) | **009** (mới) |
| **Bài giảng** (assignable) | `lessons` | admin: all · teacher: own · student: qua LCP/LUP | RLS + `can_current_user_view_lesson()` RPC | 006 |
| **Quyền giao bài** | `lesson_class_permissions` (LCP), `lesson_user_permissions` (LUP) | admin: all · teacher: own lesson hoặc own class · student: own (xem lesson qua đây) | RLS 4-5 policy mỗi bảng | 006 |
| **Lớp + membership** | `classes`, `class_memberships` | admin: all · teacher: lớp mình phụ trách · student: lớp mình học | RLS theo `is_class_teacher()` / membership | 004 |

### Nguyên tắc tách biệt (quan trọng)

Catalog **KHÔNG mở quyền** cho các dữ liệu lớp / học viên / assignment:

- Teacher xem catalog **không** cấp cho teacher đó quyền xem lớp khác (vẫn
  phải qua `class_memberships` membership_role='teacher').
- Teacher xem catalog **không** cấp cho teacher đó quyền xem lesson teacher
  khác tạo (`lessons.lessons_select_teacher_own` vẫn chặn).
- Teacher xem resource audience='teacher' (giáo án) **không** cấp quyền
  grant resource đó cho học viên (vì không có RPC grant resource).
- Student KHÔNG thấy catalog **không** làm giảm quyền xem lesson qua
  LCP/LUP — đây là 2 tuyến độc lập.

### Hành vi KHÔNG xảy ra (đã verify qua migration 009 source)

Migration 009 KHÔNG:

1. Thêm foreign key hoặc join từ `learning_resources` sang `lessons` /
   `classes` / `profiles` (ngoài `created_by`).
2. Grant INSERT/UPDATE/DELETE cho authenticated — tức teacher KHÔNG tự
   thêm/sửa/xoá catalog (chỉ qua RPC SECURITY DEFINER sau này; chưa có RPC
   trong 009).
3. Thêm policy nào trên `classes` / `class_memberships` / `lessons` /
   `lesson_*_permissions`.
4. Mở quyền student xem catalog qua đường vòng (ví dụ "nếu student có
   LCP cho lesson chung program → xem resource cùng program"). Mapping này
   là HƯỚNG DỰ KIẾN cho migration 010; chưa được duyệt, chưa thiết kế.

---

## 4. Luồng student catalog — HƯỚNG DỰ KIẾN (chưa duyệt)

**Trạng thái hiện tại:** student fail-closed (0 row khi SELECT learning_resources).

**Hướng dự kiến** (chỉ ghi ý tưởng, KHÔNG tạo migration 010 trong lượt này):

Khi student mở `/student/lessons`, UI muốn hiển thị cả catalog ngoài lessons
đã được grant qua LCP/LUP. Để làm được điều này cần bổ sung mapping (giải
pháp đang được bàn, chưa có quyết định cuối):

- **Option α**: Thêm bảng `learning_resource_class_permissions` / `_user_permissions` tương tự LCP/LUP cho lessons → student thấy resource được grant tường minh.
- **Option β**: Join học liệu với lesson qua `program` matching — nếu student có LCP cho lesson program='CK1', thấy resources program='CK1' audience='student'. Rủi ro: không có grant tường minh, khó revoke.
- **Option γ**: Admin "publish" resource ra public catalog riêng; student thấy audience='student' + status='active' + publish_mode='public'.

**Chưa chọn phương án nào.** Harness vòng 4 case `S1-S3` chứng minh student
fail-closed đúng contract HIỆN TẠI; không claim student flow đã PASS.

---

## 5. Câu hỏi Codex cần xác nhận

1. **Scope "all teachers active see all active resources"** đúng ý nghiệp
   vụ (shared library của cô Hương) hay cần scope theo teacher nhóm/
   co-teaching group?
2. **Audience='teacher'** (giáo án / đáp án) hiển thị cho MỌI teacher
   active — có cần fine-grain hơn không (ví dụ chỉ teacher đã được admin
   approve)?
3. **Source URL hiển thị trực tiếp** cho teacher qua query SELECT (không
   gated qua record_view như lessons.source_url). Có cần audit trail
   `resource_view` tương tự `lesson_views` không?
4. **Luồng student catalog** chọn Option α / β / γ hay cách khác?

Mỗi câu hỏi được trả lời sẽ là input cho migration 010 (nếu Codex duyệt
tạo); vòng 4 chỉ nêu, không quyết.

---

## 6. Nhất quán với harness vòng 4

Harness `tests/s2c3-library-integration.sql` phản ánh đúng contract này:

- `A1-A4` test admin thấy toàn bộ (bất kể status).
- `T1-T5` test teacher active thấy TẤT CẢ active resources + variants (không
  scope theo creator) — khớp policy.
- `S1-S3` test student fail-closed — khớp "no SELECT policy for student".
- `H1-H2` test archived resource ẩn khỏi teacher — khớp "status='active'"
  điều kiện.
- `W1-W6` test authenticated không mutate được — khớp "không grant
  INSERT/UPDATE/DELETE".

Nếu Codex quyết đổi contract (ví dụ scope teacher theo nhóm), harness sẽ
cần cập nhật case `T*` + fixture; không phải việc của vòng 4.
