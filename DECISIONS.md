# DECISIONS — Nhật ký quyết định

Mỗi quyết định có: **mã Q**, ngày, người quyết, bối cảnh, quyết định, hệ quả. Không xoá quyết định cũ — chỉ ghi quyết định thay thế và tham chiếu ngược.

---

## Q001 — Kiến trúc tổng thể (2026-09-17, cập nhật vòng 2 & vòng 5)

**Người quyết:** Codex duyệt có điều kiện (vòng 1) → cập nhật (vòng 2 + vòng 5).
**Bối cảnh:** Dự án bắt đầu từ số 0, cần chọn stack.
**Quyết định:** Next.js **stable đã khoá trong dự án (hiện tại là 16.3.5)** với TypeScript strict + Supabase (Postgres + Auth + Storage) + Vercel + Cloudflare + Anthropic Claude.
**Sửa vòng 2:** Bỏ mô tả "PA Việt Nam giữ vai trò landing tĩnh, chạy song song Vercel theo đường dẫn". Chi tiết vai trò từng dịch vụ chuyển sang **Q013**.
**Sửa vòng 5 (Codex 2026-09-18):** không ghi cứng "Next.js 14" — S0 đã verify phiên bản stable tại thời điểm chạy và pin vào `package.json` + `pnpm-lock.yaml`. Bản đang khoá: **Next.js 16.3.5**. Nếu nâng cấp sau này, cập nhật cả lockfile + `DECISIONS.md`.
**Hệ quả:** Toàn bộ tài liệu `docs/*` bám theo stack này + Q013.

## Q002 — Loại Speaking khỏi phạm vi (2026-09-17)

**Người quyết:** Chủ dự án + Codex.
**Bối cảnh:** ieltsscience.fun có nhánh Speaking nhưng brief Chị Hương chỉ yêu cầu Writing.
**Quyết định:** Không triển khai Speaking. Không giữ chỗ cho Speaking trong DB, URL, prompt hay UI. Nếu sau này cần, sẽ đánh giá lại như một dự án mở rộng.
**Hệ quả:** Bỏ toàn bộ 6 page Speaking trong bảng đối chiếu; DB không có `speaking_*`.

## Q003 — Không đăng ký tự do, không link mời trong MVP (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** ieltsscience.fun có self-signup + link mời lớp. Brief Chị Hương yêu cầu nội bộ.
**Quyết định:** MVP chỉ có admin/teacher cấp tài khoản. Không có form đăng ký công khai. Không có link mời. Chuyển link mời sang **Giai đoạn 2**.
**Hệ quả:** Không cần captcha, không cần email verification chống spam; DB không có `invitations` trong MVP.

## Q004 — Bảo toàn phiên bản kết quả AI (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** AI chấm có thể sai, giáo viên phải sửa được, nhưng bằng chứng ban đầu phải giữ.
**Quyết định:** Bảng `ai_evaluations` **immutable** (append-only). Bảng `teacher_reviews` lưu bản đã sửa, có FK ngược về `ai_evaluations.id`, ghi `edited_by`, `edited_at`, `diff_json`. Không cho phép UPDATE/DELETE trên `ai_evaluations` (enforce bằng RLS + trigger).
**Hệ quả:** Xem chi tiết trong `docs/DATABASE.md`.

## Q005 — MVP không highlight lỗi inline (2026-09-17)

**Người quyết:** Chủ dự án + Codex.
**Bối cảnh:** Highlight inline (gạch chân trên từng từ) làm UI phức tạp, khó cho AI trả về ổn định.
**Quyết định:** MVP chỉ hiển thị **danh sách lỗi** gồm: đoạn/câu có lỗi, loại lỗi, giải thích, gợi ý sửa, ví dụ câu đã sửa. Chuyển highlight inline sang **Giai đoạn 2**.
**Hệ quả:** JSON schema `errors[]` giữ đơn giản; UI không cần thư viện annotation phức tạp.

## Q006 — MVP không OCR bài viết tay (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** OCR làm phát sinh: provider mới, storage ảnh, kiểm định độ chính xác, thời gian lưu.
**Quyết định:** MVP chỉ nhận **nhập text trực tiếp**. Upload ảnh viết tay chuyển sang **Giai đoạn 2**. DB có bảng `submissions.source_type = 'text' | 'handwriting'` để không phải migrate lại.
**Hệ quả:** Không cần Google Vision / Mathpix trong MVP. Không cần bảng `submission_images` trong MVP.

## Q007 — Prompt phải có versioning + quy trình duyệt (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** Prompt chấm là "trái tim" hệ thống; sửa trực tiếp production sẽ hỏng dữ liệu chấm.
**Quyết định:**
- Mỗi prompt có 4 trạng thái: `draft` → `testing` → `approved` → `retired`.
- Trạng thái `approved` mới được `criteria_sets` tham chiếu để chấm bài thật.
- Ghi `created_by`, `approved_by`, `activated_at`, `json_schema_version`, `test_cases_id`.
- Có nút "quay lại phiên bản trước" (không xoá phiên bản cũ).
**Hệ quả:** DB có bảng `prompt_versions` + `prompt_test_cases`. Xem `docs/DATABASE.md` và `docs/ARCHITECTURE.md`.

## Q008 — Bảo vệ bài giảng: chưa chốt phương án, phân tích 3 lựa chọn (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** GitHub Pages công khai, không thể bảo vệ hoàn toàn chỉ bằng auth trên site.
**Quyết định:** Ba phương án đã phân tích trong `docs/ARCHITECTURE.md` mục "Bảo vệ bài giảng". **Chưa chọn**. Sau khi có bản mẫu bài giảng thực tế + kiểm tra HTML/CSS/JS/media, sẽ chọn 1 phương án và ghi vào Q-xxx.
**Hệ quả:** MVP mặc định dùng **Phương án 1** (link GitHub Pages) với cảnh báo tường minh trên UI + audit log ai xem bài giảng nào. Không hứa "bảo vệ hoàn toàn".

## Q009 — Tiêu chí VSTEP: chờ Chị Hương duyệt chuyên môn (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** Brief cấm tự chốt tiêu chí VSTEP.
**Quyết định:** Trong `docs/REQUIREMENTS.md` và `docs/ARCHITECTURE.md`, mọi mục về tiêu chí VSTEP đều được đánh dấu `[CHỜ CHỊ HƯƠNG DUYỆT]`. Prompt chấm VSTEP sẽ ở trạng thái `draft` cho đến khi có bản duyệt chuyên môn.
**Hệ quả:** MVP có thể ra mắt IELTS trước; VSTEP có thể phát hành trong đợt riêng khi tiêu chí đã duyệt.

## Q010 — Consent theo NĐ 13/2023 là bắt buộc lần đầu đăng nhập (2026-09-17)

**Người quyết:** Codex.
**Bối cảnh:** Học viên là công dân VN, dữ liệu học tập là dữ liệu cá nhân.
**Quyết định:** Trang `/consent` bắt buộc trước khi vào `/hoc`, `/writing`, `/quan-tri`. Có checkbox + nút "Đồng ý" + link tới `policy.md`. Ghi `consent_records(user_id, version, ip, ua, accepted_at)`. Học viên có quyền yêu cầu xoá dữ liệu (route `/tai-khoan/yeu-cau-xoa`).
**Hệ quả:** Bảng `consent_records` + trang consent nằm trong MVP S1.

## Q011 — Bảng đối chiếu tham chiếu, không sao chép (2026-09-17)

**Người quyết:** Chủ dự án.
**Quyết định:** Không sao chép tên "Writify", màu, logo, prompt, đề bài, hay UI cụ thể của ieltsscience.fun. Chỉ tham chiếu **cấu trúc chức năng** (student/teacher dashboard, kết quả có 4 tiêu chí, evaluation history…) là kiến trúc chuẩn ngành.

## Q012 — Loại hoàn toàn 9 hạng mục khỏi MVP (2026-09-17) — **THAY BỞI Q042 (vòng 5)**

**Người quyết:** Codex vòng 2 → cập nhật vòng 5 (2026-09-18).
**Danh sách chuyển sang Giai đoạn 2 (ghi rõ trong `docs/IMPLEMENTATION_PLAN.md`):**
1. Highlight lỗi trực tiếp trên từng từ/câu.
2. OCR bài viết tay.
3. Biểu đồ tiến bộ nâng cao.
4. Chế độ thi thử có đồng hồ.
5. Xuất Word + Google Docs.
6. Link mời tham gia lớp.
7. Chấm song song để hiệu chỉnh AI.
8. Tự đồng bộ bài giảng từ GitHub.
9. Chế độ thi VSTEP 2 phần trong 1 phiên.

~~Xuất PDF **có thể** làm trong MVP nếu không ảnh hưởng tiến độ (không bắt buộc).~~

**Sửa vòng 5:** Câu điều kiện "PDF nếu kịp tiến độ" đã bị **thay bởi Q042** — xuất PDF **và** Word đều là Post-MVP, không có đường tắt. Toàn bộ nhánh xuất báo cáo chuyển hẳn sang Post-MVP.

---

## Q013 — Kiến trúc tên miền (2026-09-17, cập nhật vòng 5)

**Người quyết:** Codex vòng 2 → cập nhật vòng 5 (2026-09-18).
**Bối cảnh:** Draft vòng 1 mô tả "trang chủ chạy PA Việt Nam, `/hoc /writing /quan-tri` chạy Vercel" — mô tả này sai kỹ thuật (DNS không route theo path).
**Quyết định (cập nhật vòng 5):**
- **Phương án ưu tiên (chốt MVP):** toàn bộ `levienlanhuong.com` (bao gồm `/`, `/hoc`, `/writing`, `/quan-tri`) chạy chung trên Vercel. Supabase quản lý tài khoản/DB/lưu trữ.
- **Cloudflare — giai đoạn đầu CHỈ quản lý DNS và bảo vệ tên miền** (proxy = DNS-only nếu chưa test tương thích). WAF/rate limit riêng của Cloudflare **chưa triển khai nếu chưa cần**; rate limit bắt buộc ở tầng ứng dụng/server (`docs/SECURITY.md` §7.1). Chỉ khi có ràng buộc rõ ràng và đã test proxy + SSL + callback Supabase mới bật WAF/proxy Cloudflare.
- **PA Việt Nam Enterprise 1:** chưa tham gia luồng chạy chính. Có thể giữ cho email, trang tạm, backup — sau khi kiểm tra tính năng gói (Q2).
- **Phương án phụ (không ưu tiên):** `levienlanhuong.com` PA + `app.levienlanhuong.com` Vercel — chỉ dùng nếu có ràng buộc hợp đồng/tài chính.
- **Không** dùng Cloudflare Worker reverse proxy theo path trong MVP.
**Hệ quả:** Cập nhật `docs/ARCHITECTURE.md` §2, §4, §11 (đã sửa vòng 2); vòng 5 chỉ tinh chỉnh phần Cloudflare.

## Q014 — Chi phí hạ tầng: phân tầng dev / preview / production (2026-09-17)

**Người quyết:** Codex vòng 2.
**Bối cảnh:** Draft vòng 1 ghi "Vercel Hobby + Supabase Free = 0đ đủ MVP" — sai định hướng vì (a) Vercel Hobby cho **cá nhân, phi thương mại**, (b) Supabase Free không đủ ổn định cho pilot.
**Quyết định:**
- Local development: không phát sinh phí.
- Preview / thử nghiệm kỹ thuật **cá nhân**: có thể dùng gói phù hợp sau khi kiểm ToS.
- Pilot & production **cho đơn vị**: **Vercel Pro** + **Supabase Pro**.
- Chi phí phải ghi giá thực tế + thuế **tại thời điểm đăng ký**, không lấy giá cache trong tài liệu.
- Mỗi lần đăng ký gói mới: ghi hoá đơn/screenshot vào DECISIONS với mã Q mới.
**Hệ quả:** Cập nhật `docs/ARCHITECTURE.md` §12; cập nhật `docs/IMPLEMENTATION_PLAN.md` chi phí S8.

## Q015 — Ràng buộc bắt buộc khi gọi AI (2026-09-17)

**Người quyết:** Codex vòng 2.
**Bối cảnh:** Draft vòng 1 nói "gửi bài vào hàng đợi rồi gọi Claude" — thiếu chi tiết an toàn.
**Quyết định:** 8 điều kiện bắt buộc cho mọi lần gọi AI:
1. Chỉ server gọi AI. API key không xuất hiện ở client.
2. Kiểm quota + trần chi phí trước khi tạo job. Vượt → 429, không enqueue.
3. Idempotency: mỗi request gắn `idempotency_key`; trùng key completed → dùng lại kết quả.
4. Timeout mỗi lần gọi AI: mặc định 90 giây.
5. Retry giới hạn: max 2 lần cho lỗi transient; không retry vô hạn.
6. Trạng thái công việc chuẩn hoá: `queued` → `processing` → `completed` | `failed`.
7. Log đầy đủ: model, `prompt_version_id`, tokens, cost, cache_hit, idempotency_key.
8. Không log nội dung bài viết học viên (chỉ `submission_id`).
**Hệ quả:** Cập nhật `docs/ARCHITECTURE.md` §7 chi tiết; cập nhật `docs/DATABASE.md` bảng `job_queue`; cập nhật `docs/SECURITY.md` mục AI.

## Q016 — Công nghệ hàng đợi CHƯA chốt — cần thử nghiệm (2026-09-17)

**Người quyết:** Codex vòng 2.
**Bối cảnh:** Không tự tuyên bố "đã dùng Supabase Edge Functions" khi chưa thử nghiệm.
**Quyết định:** Đây là **quyết định kiến trúc chưa chốt**. Trong S4 sẽ chạy spike so sánh 3 phương án:
- (a) `job_queue` trong Postgres + worker Vercel Cron/Edge Function.
- (b) Supabase Edge Functions + `pg_cron`.
- (c) Hàng đợi bên ngoài (QStash / Upstash).
Tiêu chí chọn: chi phí, độ trễ, khả năng scale, khả năng debug.
**Hệ quả:** `docs/ARCHITECTURE.md` §3 đánh dấu "cần thử nghiệm"; `docs/IMPLEMENTATION_PLAN.md` S4 có mục spike.

## Q017 — Package manager: pnpm (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:** Dùng **pnpm** cho toàn dự án. Lock version pnpm trong `package.json` field `packageManager`.

## Q018 — Runtime: Node.js 24 LTS (2026-09-17)

**Người quyết:** Codex vòng 2.
**Bối cảnh:** Draft vòng 1 đề xuất Node.js 20 LTS. Node.js 20 đã hết vòng đời hỗ trợ.
**Quyết định:**
- Runtime **Node.js 24 LTS**.
- Khóa phiên bản cụ thể trong `.nvmrc` (ví dụ `24.4.1`), không dùng chung chung "latest" hay chỉ "24".
- Khi cần nâng minor/patch, cập nhật `.nvmrc` + `engines` trong `package.json` + rerun CI.

## Q019 — Chuẩn code: bật ESLint + Prettier + TS strict + CI secret-scan; TẠM CHƯA Husky/lint-staged/commitlint trong S0 (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:**
- Bật: ESLint, Prettier, TypeScript strict mode, GitHub Actions CI, secret-scan trong CI (gitleaks).
- **Chưa cần** trong S0: Husky, lint-staged, commitlint. Chỉ bổ sung khi nhóm phát triển thực sự cần (khi có ≥2 người cùng commit hoặc gặp commit chuẩn).
**Hệ quả:** IMPLEMENTATION_PLAN S0 bỏ Husky/lint-staged/commitlint.

## Q020 — CI: GitHub Actions (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:** Dùng GitHub Actions cho CI (lint, typecheck, build, secret-scan). Vercel Preview khi đã có Vercel project (từ sau khi Q3 chốt tài khoản).

## Q021 — KHÔNG push GitHub / tạo repo online trước khi xác nhận tài khoản sở hữu (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:** S0 chỉ `git init` local. **Không** đẩy lên GitHub. **Không** tạo repository online. Chờ Q3 (chốt tài khoản GitHub cá nhân/tổ chức) và Q014 (chốt gói) rồi mới liên kết remote.

## Q022 — KHÔNG tạo tag phiên bản trước khi hoàn thành nghiệm thu S0 (2026-09-17)

**Người quyết:** Codex vòng 2.
**Quyết định:** Không tag `v0.0.1-init` hay bất kỳ tag nào trước khi Codex nghiệm thu S0. Sau khi nghiệm thu S0 mới bàn về strategy versioning.

---

## Vòng 3 — Codex kiểm tra trực tiếp bộ tài liệu (2026-09-18)

## Q023 — Cache kết quả chấm phải scope theo học viên và bao gồm đề bài (2026-09-18)

**Người quyết:** Codex vòng 3 (A1).
**Bối cảnh:** Cache key vòng 2 chỉ gồm `normalized_text + criteria_set_key + prompt_version_id` và lowercase — có thể chia sẻ kết quả nhầm giữa học viên và bỏ qua thay đổi đề.
**Quyết định:**
- Cache **chỉ trong phạm vi cùng học viên** — không copy kết quả giữa hai học viên.
- Cache key bao gồm: `student_id`, `student_text` chuẩn hoá tối thiểu (chỉ line-ending + trim whitespace **cuối dòng**, KHÔNG lowercase), `exam_prompt_id`, `SHA256(exam_prompts.prompt_text)`, `criteria_set_id`, `prompt_version_id`, `schema_version`.
- 4 test bắt buộc: khác đề / khác học viên / khác chữ hoa hay dấu câu → không cache hit; cùng tất cả → cache hit.
**Hệ quả:** `docs/ARCHITECTURE.md` §8 viết lại; `docs/DATABASE.md` cột `submissions.cache_key` cập nhật comment; `docs/IMPLEMENTATION_PLAN.md` S4 thêm 4 test C1-C4.

## Q024 — Quota + trần chi phí BẮT BUỘC ở S4 (2026-09-18)

**Người quyết:** Codex vòng 3 (A2).
**Bối cảnh:** Không được để tới S7 mới bảo vệ chi phí trong khi S4 đã gọi AI thật.
**Quyết định:**
- Migration `quotas`, `cost_limits`, `ai_usage_logs` phải có trong S4.
- Middleware kiểm quota + trần cost/ngày + trần cost/tháng **trước khi enqueue**, chạy trong transaction hoặc dùng advisory lock để tránh race condition.
- S7 chỉ xây UI báo cáo + form chỉnh quota; **không** phải "bắt đầu bảo vệ".
**Hệ quả:** `docs/IMPLEMENTATION_PLAN.md` S4 + S7 viết lại; `docs/SECURITY.md` §12 điểm 3 nhấn mạnh transaction.

## Q025 — Khóa quyền chỉnh sửa hồ sơ (2026-09-18)

**Người quyết:** Codex vòng 3 (A3).
**Quyết định:**
- Học viên/giáo viên **không được UPDATE** trực tiếp vào `profiles`.
- Việc đổi `full_name`, `phone` chỉ qua RPC `update_own_profile` (SECURITY DEFINER, chỉ SET đúng 2 cột).
- Đổi `role`, `is_active`, `mfa_enrolled`, `metadata` **chỉ qua admin API server-side** dùng `SUPABASE_SERVICE_ROLE_KEY`.
- `SUPABASE_SERVICE_ROLE_KEY` chỉ import trong module server-only.
- Test bắt buộc: học viên gửi `UPDATE profiles SET role='admin'` → DB/API từ chối.
**Hệ quả:** `docs/DATABASE.md` §3.1 viết lại RLS + RPC + trigger; `docs/IMPLEMENTATION_PLAN.md` S1 thêm test.

## Q026 — Ràng buộc prompt versioning đầy đủ (2026-09-18)

**Người quyết:** Codex vòng 3 (A4).
**Quyết định:**
- Trigger `check_active_prompt_status` verify: tồn tại + status=approved + criteria_set_id khớp; NULL không lọt qua.
- Cùng `criteria_set_id` chỉ có 1 prompt approved (unique partial index).
- Không sửa nội dung prompt đã approved/retired (trigger).
- Kích hoạt qua RPC `activate_prompt_version` chạy trong 1 transaction (retire cũ + activate mới + update criteria_sets).
**Hệ quả:** `docs/DATABASE.md` §3.7 mở rộng.

## Q027 — Teacher review dùng unique partial index (2026-09-18)

**Người quyết:** Codex vòng 3 (A5).
**Quyết định:**
- Bỏ constraint `EXCLUDE` (cần extension `btree_gist`).
- Dùng `CREATE UNIQUE INDEX uniq_one_final_review_per_submission ON teacher_reviews(submission_id) WHERE is_final = TRUE`.
- Quy trình sửa lại đóng gói trong RPC `submit_teacher_review` chạy trong 1 transaction; nếu lỗi → rollback tự động, không mồ côi.
**Hệ quả:** `docs/DATABASE.md` §3.10 viết lại; `docs/IMPLEMENTATION_PLAN.md` S5 giữ nguyên nhưng test constraint đổi.

## Q028 — Tách bảng phân quyền (Codex A6) (2026-09-18)

**Người quyết:** Codex vòng 3 (A6).
**Quyết định:**
- Bỏ `lesson_permissions(scope_type, scope_id)` polymorphic.
- Thay bằng: `lesson_class_permissions(lesson_id, class_id)` và `lesson_user_permissions(lesson_id, user_id)` — có FK CASCADE + UNIQUE đầy đủ.
- Tương tự: `assignment_targets` → `assignment_class_targets` + `assignment_user_targets`.
- RLS + kiểm quyền teacher chủ nhiệm lớp trước khi INSERT `assignment_class_targets`.
**Hệ quả:** `docs/DATABASE.md` cập nhật; `docs/IMPLEMENTATION_PLAN.md` S2 + S3 cập nhật.

## Q029 — JSON schema kết quả AI thắt chặt (2026-09-18)

**Người quyết:** Codex vòng 3 (A7).
**Quyết định:**
- `additionalProperties: false` mọi object.
- Bỏ `metadata` khỏi output AI — server tự thêm (provider, model, tokens, cost, generated_at, prompt_version_id, cache_hit, idempotency_key). Nếu AI trả metadata → validator strip + log warning.
- Bỏ `scale` object khỏi output AI — dùng `scale_min/max/step` từ `criteria_sets` để validate điểm; kiểm `(score-min) % step == 0`.
- Giới hạn: `errors` maxItems=40, `excerpt` maxLength=500, tổng output ≤ 32 KB, criteria maxItems=6.
- Validate `criteria[].key` đúng và đủ theo `criteria_set_key`.
- Validate `errors[].excerpt` phải là substring của `student_text` (nếu không → retry strict_mode).
- `lesson_recommendations` **bỏ** khỏi output AI hoàn toàn (chuyển Post-MVP theo A13).
- `raw_response` mặc định NULL; chỉ ghi khi env `AI_DEBUG_RAW=true` (dev/staging), TTL 7 ngày.
**Hệ quả:** `docs/ARCHITECTURE.md` §5 viết lại; `docs/DATABASE.md` §3.9 update `raw_response`.

## Q030 — Phòng vệ prompt injection (2026-09-18)

**Người quyết:** Codex vòng 3 (A8).
**Quyết định:** 6 yêu cầu (phân tách vùng, chỉ dẫn cứng, không tool, chỉ JSON, test injection, không log nội dung). Chi tiết `docs/ARCHITECTURE.md` §7.5.

## Q031 — Backup và chi phí chính xác (2026-09-18)

**Người quyết:** Codex vòng 3 (A9).
**Quyết định:**
- Supabase Pro có daily backup 7 ngày; **PITR là add-on trả phí riêng, không mặc định đi kèm**.
- **MVP/pilot KHÔNG mua PITR**.
- Storage object không được backup cùng DB — cần backup Storage riêng.
- Backup ngoài phải upload sang **tài khoản/nơi lưu trữ tách biệt** với Supabase, không cùng project.
- Chi phí phân tách: nền tảng (Vercel Pro + Supabase Pro) + AI theo usage; PITR/Sentry trả phí và add-on là tuỳ chọn, không cộng mặc định.
**Hệ quả:** `docs/ARCHITECTURE.md` §10 + §12; `docs/SECURITY.md` §9.

## Q032 — Tuân thủ pháp lý là thiết kế sơ bộ, phải luật sư duyệt (2026-09-18)

**Người quyết:** Codex vòng 3 (A10).
**Quyết định:**
- Ghi rõ tài liệu là **thiết kế kỹ thuật sơ bộ**, chưa phải ý kiến pháp lý.
- Consent màn hình **không đủ** để tuyên bố tuân thủ NĐ 13/2023.
- Không tự ghi "30 ngày" khi chưa có căn cứ đã kiểm tra.
- Câu hỏi bắt buộc: học viên có người dưới 16 tuổi không? Nếu có → phải có quy trình đồng ý phù hợp từ cha/mẹ/người giám hộ trước pilot.
- Không thu CCCD/ngày sinh nếu chưa có mục đích nghiệp vụ hợp pháp.
- Việc cần đánh giá pháp lý: vai trò bên kiểm soát/xử lý, DPIA, chuyển dữ liệu ra nước ngoài, SOP tiếp nhận đồng ý/xoá dữ liệu, thời hạn lưu, xử lý sự cố.
**Hệ quả:** `docs/SECURITY.md` §5 viết lại; `docs/REQUIREMENTS.md` §4.2 thêm cảnh báo.

## Q033 — Cloudflare + rate limit tách rõ (2026-09-18)

**Người quyết:** Codex vòng 3 (A11).
**Quyết định:**
- Giai đoạn đầu Cloudflare **chỉ quản lý DNS**.
- Rate limit **bắt buộc ở tầng ứng dụng/server** (middleware Next.js + kiểm quota DB).
- Cloudflare WAF/proxy chỉ được ghi "đang hoạt động" sau khi đã cấu hình + thử tương thích với Vercel custom domain, SSL, callback Supabase, upload, API.
- Không phụ thuộc duy nhất vào Cloudflare cho endpoint AI.
**Hệ quả:** `docs/ARCHITECTURE.md` §11.2b; `docs/SECURITY.md` §7.1.

## Q034 — S0 và phiên bản công nghệ (2026-09-18)

**Người quyết:** Codex vòng 3 (A12).
**Quyết định:**
- Không hardcode "Next.js 14" — S0 verify phiên bản stable hiện hành và pin lockfile.
- Không hardcode phiên bản Node.js 24.x cụ thể trong tài liệu — S0 dùng phiên bản thật đang cài + ghi vào `.nvmrc` + báo cáo.
- Bỏ `NEXTAUTH_SECRET` khỏi `.env.example` (dùng Supabase Auth).
- Bỏ `SENTRY_DSN` khỏi S0 (Sentry chưa cài).
- shadcn/ui chỉ init cấu hình, không cài hàng loạt.
- Không dùng `act` chỉ để giả lập GitHub Actions nếu máy chưa có.
**Hệ quả:** `docs/ARCHITECTURE.md` §3; `docs/SECURITY.md` §4.2; `docs/IMPLEMENTATION_PLAN.md` S0.

## Q055 — S1C vòng 3: sửa 4 nhóm nghiệm thu cuối (2026-09-21)

**Người quyết:** Codex, sau khi review vòng 2.
**Bối cảnh:** Vòng 2 flagged 4 nhóm cuối cần siết chặt:
1. `safeRedirectForRole` kiểm prefix trên chuỗi chưa chuẩn hoá → traversal `/student/../admin`, `/student/%2e%2e/admin` có thể vượt qua.
2. `ROLE_HOME` vẫn còn bản sao trong `safe-redirect.ts`.
3. `buildSiteUrl` chỉ kiểm `path.startsWith("/")`, cho phép `//evil.example` (khi nối với `new URL(path, origin)` sẽ đổi origin).
4. Copy đăng xuất lỗi có câu "đóng trình duyệt để kết thúc phiên" — không chính xác vì cookie phiên có thể sống sau khi đóng trình duyệt.
**Quyết định:**
1. **safeRedirectForRole viết lại**: parse input bằng `new URL(raw, DUMMY_ORIGIN)` (dummy = `https://internal.local`), verify `normalized.origin === DUMMY_ORIGIN`, kiểm role trên `normalized.pathname` (đã được WHATWG URL normalize `..`, `.`). Reject bất kỳ percent-encoding nào trong phần path (không trong query) — route S1C không cần encoding. Trả về `pathname + search + hash` chuẩn hoá, không dùng chuỗi input trực tiếp.
2. **Xoá `ROLE_HOME`** khỏi `safe-redirect.ts`; import `homeForRole` từ `lib/auth/redirect-role.ts` (nguồn duy nhất). Không có vòng import (`redirect-role.ts` không import `safe-redirect.ts`).
3. **buildSiteUrl siết**: reject `//`, backslash, control char, path không bắt đầu `/`, scheme sau `/`, path rỗng. Sau khi build, verify `result.origin === getSiteOrigin(env)` — throw `SiteOriginConfigError` nếu input làm đổi origin.
4. **Sign-out copy**: đổi thành `"Chưa thể đăng xuất. Vui lòng kiểm tra kết nối và thử lại."` (bỏ câu đóng trình duyệt).
**Hệ quả:** +24 test (287 total). Bổ sung test traversal đủ 8 case Codex liệt kê (`/student/../admin`, `/student/%2e%2e/admin`, `/student/%2E%2E/admin`, `/student/%2e/admin`, `/student/%5c../admin`, `/student-evil`, `//evil.example`, `https://evil.example`) + test buildSiteUrl origin match. Không sửa migration, không cài dependency, không đụng Supabase.

## Q054 — S1C vòng 2: sửa 8 nhóm theo nghiệm thu (2026-09-20)

**Người quyết:** Codex, sau khi review vòng 1.
**Bối cảnh:** S1C vòng 1 flagged 8 nhóm cần sửa: (1) inactive không phát hiện được do RLS chặn, (2) redirect sai vai trò, (3) label sai "Email hoặc tên đăng nhập" trong khi code chỉ nhận email, (4) origin lấy từ `request.url`, (5) reset-password luồng chưa chính xác, (6) `homeForRole` bị nhân bản, (7) sign-out không xử lý lỗi, (8) copy "30 phút" ghi cứng.
**Quyết định:**
1. **session-context**: đọc profile qua Admin client (`createSupabaseAdminClient`) sau khi verify user bằng `getUser()`. UUID lấy đúng từ Auth server. Phân biệt 5 trạng thái: `anonymous`/`missing-profile`/`inactive`/`invalid-role`/`active`. DB error → throw `SessionContextError`; KHÔNG rơi thành `missing-profile`.
2. **safeRedirectForRole**: helper mới trong `lib/auth/safe-redirect.ts` — chỉ cho `next` bằng home role hoặc bắt đầu bằng `<home>/`. Fix prefix bug (`/student-evil` KHÔNG match student). Áp dụng đồng nhất tại `/login`, `signInAction`, `/auth/callback`.
3. **UI login**: label "Email", validate format regex trước khi gọi Supabase; message lỗi tiếng Việt, không lộ tài khoản có tồn tại hay không.
4. **site-origin helper**: `lib/auth/site-origin.ts` — server-only, đọc `NEXT_PUBLIC_SITE_URL`, chỉ `http:`/`https:`, production fail-closed nếu thiếu, dev fallback `localhost:3000`. `buildSiteUrl(path)` dùng `new URL(path, origin)`. Callback + forgot-password action gọi helper này.
5. **Reset-password flow**: `/auth/callback` chỉ chuyển `/reset-password` khi `exchangeCodeForSession(code)` thành công. Thiếu code → `/login?error=callback`. Trang `/reset-password` mô tả đúng "đặt/đổi mật khẩu cho phiên đã xác thực" (không tuyên bố recovery-only).
6. **Dedup homeForRole**: giữ 1 nguồn duy nhất tại `lib/auth/redirect-role.ts`; `components/shell/nav-config.ts` re-export.
7. **Sign-out**: route handler try/catch, trả `502 { ok: false }` khi lỗi. Client `SignOutButton` chỉ redirect khi `res.ok`; lỗi hiển thị trong `role="alert" aria-live="polite"` cho screen reader.
8. **Copy trung tính**: bỏ "30 phút" cứng; dùng "Liên kết chỉ có hiệu lực trong một khoảng thời gian nhất định".
**Hệ quả:** +5 file test mới (`s1c-session-context`, `s1c-site-origin`, `s1c-callback`, `s1c-sign-out`, `s1c-admin-client-server-only`), +42 test (263 total). Không tạo migration, không cài dependency mới. Docs `PROJECT_STATUS.md`, `docs/SECURITY.md` cập nhật.

## Q053 — S1C khung Auth UI, role routing, dashboard shell (Codex S1C vòng 1) (2026-09-20)

**Người quyết:** Codex, dựa trên đặc tả bàn giao 2026-09-20 (`Dac_ta_ban_giao_san_pham_levienlanhuong_com.docx`).
**Bối cảnh:** S1B đã hoàn thành và commit `21cf3d2` push CI xanh. Cần xây khung giao diện thật với đăng nhập Supabase và điều hướng theo vai trò để mở đường cho các sprint nghiệp vụ tiếp theo.
**Quyết định:**
- Route mới theo Codex prompt S1C: `/login`, `/forgot-password`, `/reset-password`, 3 nhánh dashboard `/student/*`, `/teacher/*`, `/admin/*` (21 route shell), 4 status page (`/unauthorized`, `/account-inactive`, `/missing-profile`, `/invalid-role`), `not-found` và `error` boundary. ARCHITECTURE.md tài liệu cũ dùng URL Việt (`/dang-nhap`, `/quan-tri`); Codex chốt English URL trong S1C — cập nhật ARCHITECTURE.md phản ánh URL mới.
- Middleware/proxy chỉ refresh session (không kiểm role); role guard đặt trong `app/(dashboard)/<role>/layout.tsx` gọi helper `requireRole([...], pathname)` server-side.
- Helper mới: `lib/auth/session-context.ts` (đọc user + profile), `lib/auth/require-session.ts` (redirect theo trạng thái), `lib/auth/safe-redirect.ts` (chống open redirect `next` param), `lib/auth/redirect-role.ts` (map role → home).
- Design foundation: CSS variable palette theo đặc tả (`#234E70`, `#2A7F7F`, …), font stack an toàn (không `next/font/google`), 11 UI component + 5 shell component tái sử dụng.
- Tests: 8 file test mới cho S1C — safe-redirect (10), role-routing (13), nav-config (18), no-signup (4), shell-routes (34), server-boundary (2), a11y-labels (7), no-service-role-in-client (2), login-validation (3), guard-behavior (8). Tổng 221/221 static test PASS.
- KHÔNG tạo migration, KHÔNG cài dependency mới, KHÔNG đụng Supabase Dashboard, KHÔNG tạo tài khoản thật.
- Reset-password redirect URL trong Supabase Dashboard chưa cấu hình — ghi rõ trong `PROJECT_STATUS.md` để chị Hương/admin cấu hình sau.
**Hệ quả:** ~35 file mới (auth + dashboard + status + components + tests) + cập nhật `app/layout.tsx`, `app/globals.css`, `app/page.tsx`; docs `PROJECT_STATUS.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/IMPLEMENTATION_PLAN.md`.

## Q052 — Migration 003 xác minh app owner + khoá default privileges (Codex S1B vòng 3) (2026-09-19)

**Người quyết:** Codex S1B vòng 3.
**Bối cảnh:** Migration 002 vòng qua MỌI role có default privileges và nuốt `insufficient_privilege` bằng `RAISE WARNING` → có thể silent-fail với `supabase_admin`. I48 vòng 2 dùng `proacl::text ~ E'\\banon='` (regex) — Codex flag có thể false-PASS.
**Quyết định:**
- Migration bổ sung `20260919120000_verify_app_function_defaults.sql` (KHÔNG sửa migration 001/002).
- Kiểm 11 function ứng dụng cùng một owner qua `pg_proc.proowner` (không dùng text). Khác owner hoặc thiếu → RAISE.
- Guard: nếu owner = `supabase_admin` → RAISE. Role hệ thống Supabase nằm ngoài phạm vi migration ứng dụng — không tự chiếm quyền / sửa default privileges của role hệ thống.
- `ALTER DEFAULT PRIVILEGES FOR ROLE <verified_app_owner> IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated`. Nếu runner không đủ quyền → `insufficient_privilege` bung ra, transaction rollback (KHÔNG `RAISE WARNING` nuốt lỗi).
- Kiểm hậu kỳ bằng `aclexplode(defaclacl)` + OID của anon/authenticated/PUBLIC (grantee = 0) — không dùng text/regex trên ACL. Còn grant thừa → RAISE.
- I48 viết lại: `SET LOCAL role TO <app_owner>`, `CREATE FUNCTION probe`, `REVOKE ALL FROM PUBLIC`, kiểm `aclexplode(COALESCE(proacl, acldefault('f', proowner)))` + OID; probe biến mất sau ROLLBACK.
- I49 thêm: ghi nhận role hệ thống Supabase (`supabase_admin`) nằm ngoài phạm vi migration ứng dụng.
**Hệ quả:** 49/49 integration test PASS; migration 001 SHA `d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4` và migration 002 SHA `3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b` nguyên vẹn; docs SECURITY §3.1d, DATABASE, S1B_INTEGRATION_PLAN, S1B_INTEGRATION_RESULTS cập nhật rõ 3 vòng không mâu thuẫn.

## Q051 — Migration 002 khoá EXECUTE function (Codex S1B vòng 2) (2026-09-19)

**Người quyết:** Codex S1B vòng 2.
**Bối cảnh:** I32 vòng 1 FAIL — Supabase mặc định cấp EXECUTE cho anon/authenticated trên tất cả function schema `public`. `REVOKE FROM PUBLIC` migration 001 không thu hồi grants riêng cho role.
**Quyết định:**
- Migration bổ sung `20260919090000_lockdown_function_execute.sql` (KHÔNG sửa migration 001).
- REVOKE EXECUTE ON ALL FUNCTIONS FROM PUBLIC, anon, authenticated; GRANT lại cho `authenticated` đúng 7 function allowlist.
- `log_audit` + trigger fn KHÔNG allowlist.
- ALTER DEFAULT PRIVILEGES REVOKE EXECUTE FROM anon/authenticated cho MỖI role owner default privileges (vòng lặp qua pg_default_acl, không hardcode). Guard verify owner khớp; WARNING nếu insufficient_privilege sửa role khác.
- **Giới hạn Postgres:** hardcode PUBLIC EXECUTE cho function mới không REVOKE được qua default privileges. Convention: mọi migration tạo function phải `REVOKE ALL ON FUNCTION … FROM PUBLIC` explicit.
**Hệ quả:** 48/48 integration test PASS; docs SECURITY §3.1d, DATABASE §3.1, S1B_INTEGRATION_PLAN cập nhật.

## Q050 — Thực thi `is_active=false` ở RLS + RPC (Codex S1A vòng 4) (2026-09-19)

**Người quyết:** Codex S1A vòng 4.
**Bối cảnh:** Vòng 3 chốt khoá tài khoản = `is_active=false`, nhưng chưa thực thi ở tầng DB. JWT còn hạn của user bị khoá vẫn truy cập được Supabase REST/RPC.
**Quyết định:**
- Thêm helper `public.is_current_user_active()` (SECURITY DEFINER, không nhận UUID, SET search_path, REVOKE PUBLIC, GRANT authenticated).
- Inline vào 3 policy own: `profiles_select_own`, `consent_select_own`, `deletion_select_own` (`… AND is_current_user_active()`).
- Thêm check vào 3 RPC user-facing (`update_own_profile`, `record_consent`, `request_data_deletion`) — sau `auth.uid() IS NULL`, RAISE `Tài khoản đã bị khóa.` (ERRCODE 42501).
- `is_current_user_admin()` giữ nguyên yêu cầu `role='admin' AND is_active=TRUE` (đã có từ vòng 2).
- Service role vẫn bypass RLS làm kênh mở khoá tin cậy.
- Khoá tài khoản **không đồng nghĩa** xoá dữ liệu.
**Hệ quả:** Cập nhật migration + 12 static test mới + 10 integration test I37–I46 + docs (DATABASE.md, SECURITY.md, ARCHITECTURE.md).

## Q049 — Không hard-delete tài khoản trong S1A; FK dùng ON DELETE RESTRICT (2026-09-18)

**Người quyết:** Codex S1A vòng 3.
**Bối cảnh:** Migration 001 vòng 2 có xung đột thiết kế — `profiles/consent/audit` dùng `CASCADE`/`SET NULL` trong khi `consent_records`/`audit_logs` có trigger immutable, dẫn tới rollback nửa chừng khi xoá `auth.users`.
**Quyết định:**
- Đổi mọi FK tới `auth.users`/`profiles` sang `ON DELETE RESTRICT` (trừ `data_deletion_requests.handled_by` giữ SET NULL vì không immutable).
- Không hỗ trợ hard-delete tài khoản trong S1A.
- Khoá tài khoản = `is_active = false` qua RPC admin.
- Trạng thái `completed` của `data_deletion_requests` chỉ đánh dấu SOP tuân thủ hoàn tất, KHÔNG đồng nghĩa "database đã tự xoá dữ liệu".
- Xoá/ẩn danh thực chờ SOP pháp lý duyệt trong sprint sau (Q010/Q032 vẫn còn mở).
**Hệ quả:** Cập nhật migration + tests (static I36) + `docs/DATABASE.md` + `docs/SECURITY.md` + `docs/ARCHITECTURE.md` + `PROJECT_STATUS.md` + `tests/S1B_INTEGRATION_PLAN.md`.

## Q048 — Phiên bản thực tế đã cài ở S0 (2026-09-18)

**Người quyết:** Kỹ sư triển khai (ghi nhận thực tế trên máy, tuân Q018/Q034).
**Quyết định:**
- **nvm v0.40.7** cài qua `git clone --depth=1 --branch v0.40.7 https://github.com/nvm-sh/nvm.git ~/.nvm` (user-space, không sudo/brew).
- **Node.js v24.21.0** (LTS Krypton, latest patch tại 2026-09-18) cài qua `nvm install --lts=krypton`.
- **npm 11.19.0** (đi kèm Node 24.21.0).
- **pnpm 12.4.2** (latest stable tại 2026-09-18) kích hoạt qua `corepack prepare pnpm@12.4.2 --activate`.
- **Corepack 0.36.0** (đi kèm Node 24.21.0).
- **Next.js 16.3.5** khởi tạo qua `pnpm create next-app@latest`. App Router, TypeScript strict, Tailwind 4.
- **Vitest 3.2.7** cho smoke test.
- **Shell profile sửa:** chỉ `~/.zshrc` (append 4 dòng load nvm, không đụng file khác).
- **Không** cài binary hệ thống (không dùng sudo, không dùng brew).
- **Không** đụng Node.js system 20.20.2 ở `/usr/local/bin/node` — nvm chỉ override PATH khi shell load.
**Hệ quả:** Ghi phiên bản này vào `PROJECT_STATUS.md` mục "S0 — Kết quả thực tế".

## Q035 — Dọn mâu thuẫn scope (2026-09-18)

**Người quyết:** Codex vòng 3 (A13).
**Quyết định:**
- `lessons.skill` bỏ ví dụ `speaking-tham-khảo` (Q002 đã cấm giữ chỗ Speaking).
- Kết quả AI hiển thị ngay cho học viên với badge tham khảo — đã chốt, không còn Q13 mở.
- VSTEP Part 1 và Part 2 nộp tách — đã chốt, không còn Q14 mở.
- PDF chuyển hẳn Post-MVP.
- Liên kết lỗi ↔ bài giảng chuyển hẳn Post-MVP.
- MVP chỉ cần giáo viên nhập link + phân quyền bài giảng.
- Không yêu cầu chủ dự án trả lời TOÀN BỘ câu hỏi trước S0; chỉ các quyết định trực tiếp ảnh hưởng sprint tương ứng mới là blocker.
**Hệ quả:** `docs/REQUIREMENTS.md`, `docs/DATABASE.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/REFERENCE_COMPARISON.md`.

## Q036 — Bảng data_deletion_requests trong MVP (2026-09-18)

**Người quyết:** Codex vòng 3 (A14).
**Quyết định:** Thêm bảng `data_deletion_requests` với các trường tối thiểu vào MVP S1. Mọi transition status ghi audit log. Xoá/anonymize thực tế theo SOP pháp lý duyệt.
**Hệ quả:** `docs/DATABASE.md` §3.14a; `docs/IMPLEMENTATION_PLAN.md` S1.

---

## PHẦN B — Codex quyết định thay chủ dự án (2026-09-18)

## Q037 — MVP dùng email + mật khẩu, Google SSO để sau

**Người quyết:** Codex vòng 3 (Phần B).
**Hệ quả:** UI login đơn giản, không cần OAuth flow ở MVP; giữ chỗ để bật Google SSO Post-MVP.

## Q038 — Admin ban đầu là Chị Hương

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** Chị Hương là admin đầu tiên. Có thể thêm admin khác **sau** qua quy trình kiểm soát (audit log + verify offline + MFA bắt buộc).

## Q039 — Tài khoản dịch vụ tạo riêng cho dự án

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** Tài khoản GitHub/Vercel/Supabase/Cloudflare/Anthropic phải được tạo **riêng cho dự án** hoặc bàn giao quyền sở hữu rõ ràng cho đơn vị Chị Hương. Không phụ thuộc lâu dài vào tài khoản cá nhân của người phát triển.
**Hệ quả:** Q3/Q21 giờ có ràng buộc: không dùng cá nhân dev để đăng ký production.

## Q040 — MVP hiển thị kết quả AI ngay với nhãn tham khảo

**Người quyết:** Codex vòng 3 (Phần B) — thay Q13.
**Quyết định:** Sau khi AI chấm xong, học viên xem ngay kết quả kèm badge "Kết quả AI tham khảo – chưa được giáo viên duyệt". Không chờ giáo viên duyệt mới hiển thị.

## Q041 — VSTEP Part 1 và Part 2 nộp riêng

**Người quyết:** Codex vòng 3 (Phần B) — thay Q14.
**Quyết định:** MVP nộp tách. Chế độ thi 2 phần trong 1 phiên tính giờ → Post-MVP.

## Q042 — PDF chuyển Post-MVP

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** Xuất PDF không phải MVP. Chuyển hẳn Post-MVP để giảm phạm vi.

## Q043 — Liên kết tự động lỗi ↔ bài giảng chuyển Post-MVP

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** MVP không có `lesson_error_links` / gợi ý tự động. Chỉ có giáo viên nhập link + phân quyền bài giảng.

## Q044 — Giai đoạn thử nghiệm chấp nhận link GitHub Pages công khai

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** Chấp nhận Phương án 1 (link GH Pages) trong MVP với **thông báo rõ trên UI**: "Bài giảng công khai — không chia sẻ link ra ngoài". Giáo viên và học viên biết trước khi truy cập.

## Q045 — Chưa mua PITR

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** MVP dùng daily backup của Supabase Pro + dump ngoài ở nơi tách biệt. PITR chỉ mua khi có đánh giá nhu cầu cụ thể và được chủ dự án duyệt.

## Q046 — Chưa bật Google SSO

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:** MVP chỉ email + password. Google SSO là G16 (Post-MVP nếu cần).

## Q047 — Chưa triển khai OCR và Speaking

**Người quyết:** Codex vòng 3 (Phần B).
**Quyết định:**
- OCR bài viết tay: Post-MVP (G02).
- Speaking: ngoài scope hoàn toàn (Q002).

---

## Câu hỏi chờ trả lời (chủ dự án + Chị Hương)

Đánh số nối tiếp báo cáo Bước 1 (câu 1-12) và câu hỏi từ nghiên cứu tham chiếu (13-16). Bổ sung câu 17-20 phát sinh trong Bước 2.

**Về tài sản & hạ tầng (còn mở, sẽ hỏi khi vào sprint tương ứng):**
- **Q1.** Tên miền `levienlanhuong.com` — đã mua? DNS trỏ đâu? Ai giữ tài khoản?
- **Q2.** Gói PA VN Enterprise 1 — link/screenshot cPanel: có PHP/MySQL/Node.js/SSH? Dung lượng? Hạn?
- **Q3.** Tài khoản GitHub/Vercel/Supabase/Cloudflare — chốt tài khoản riêng cho dự án (Q039). Ai giữ credentials?
- **Q4.** ~~Ai là admin~~ → Codex đã quyết Q038: Chị Hương.
- **Q5.** ~~Login~~ → Codex đã quyết Q037: email + password. Google SSO Post-MVP.

**Về nghiệp vụ MVP (hỏi khi vào S3-S4, KHÔNG blocker cho S0):**
- **Q6.** Lớp pilot đầu tiên?
- **Q7.** Ngân hàng đề IELTS/VSTEP sẵn?
- **Q8.** Ngân sách AI/tháng + trần chi phí/ngày (thiết lập ở S4).
- **Q9.** Số lượt chấm mặc định/học viên/tuần?
- **Q10.** ~~Consent lần đầu login~~ → đã chốt (Codex Q032).

**Về bài giảng:**
- **Q11.** ~~Chấp nhận Giai đoạn 1 GH Pages công khai~~ → Codex đã quyết Q044: chấp nhận + thông báo rõ.
- **Q12.** Có logo / brand color / hình ảnh Chị Hương muốn dùng cho website không?

**Về UX:**
- **Q13.** ~~Chấm nhanh AI vs chờ giáo viên~~ → Codex đã quyết Q040: hiển thị AI ngay + badge.
- **Q14.** ~~VSTEP tách hay gộp~~ → Codex đã quyết Q041: tách.
- **Q15.** ~~Gợi ý bài giảng~~ → Codex đã quyết Q043: Post-MVP.
- **Q16.** ~~PDF~~ → Codex đã quyết Q042: Post-MVP.

**Về Bước 3 (khởi tạo repo):**
- ~~Q17. Package manager~~ → **đã chốt Q017: pnpm.**
- ~~Q18. Node.js version~~ → **đã chốt Q018: Node.js 24 LTS, khóa phiên bản cụ thể trong `.nvmrc`.**
- ~~Q19. Husky~~ → **đã chốt Q019: bật ESLint/Prettier/TS strict/CI secret-scan; TẠM CHƯA Husky/lint-staged/commitlint trong S0.**
- ~~Q20. CI~~ → **đã chốt Q020: GitHub Actions.**

**Câu hỏi mới phát sinh vòng 2:**
- **Q21.** Chị Hương/anh có sẵn tài khoản GitHub cá nhân/tổ chức để em push code, hay chờ tạo mới? *(Ràng buộc Q021: không push cho tới khi có xác nhận.)*
- **Q22.** Khi vào pilot (S8), chấp nhận đăng ký Vercel Pro + Supabase Pro (ước ~60-120 USD/tháng + thuế) không? Hay cần đợt đánh giá chi phí riêng?
- **Q23.** Có ràng buộc hợp đồng nào buộc PA VN phải phục vụ nội dung tiếp cận công khai không? (Nếu có → xét phương án phụ trong Q013.)
