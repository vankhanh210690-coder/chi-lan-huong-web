# REQUIREMENTS — Yêu cầu nghiệp vụ

**Phiên bản:** 0.1 (Bước 2 — chờ Codex duyệt)
**Cập nhật:** 2026-09-17

## 1. Đối tượng người dùng và phạm vi

### 1.1 Học viên (`student`)
- Đăng nhập bằng tài khoản do admin/giáo viên cấp.
- Được gán vào một hoặc nhiều lớp.
- Xem bài giảng được cấp quyền.
- Làm bài IELTS Writing Task 1, Task 2 và VSTEP Writing Part 1, Part 2 (nộp riêng từng phần trong MVP).
- Nộp bài bằng cách **nhập text trực tiếp** (MVP). Upload ảnh viết tay: **Giai đoạn 2**.
- Xem kết quả AI ngay sau khi chấm, kèm dòng cảnh báo "Kết quả AI tham khảo – chưa được giáo viên duyệt".
- Xem kết quả cuối khi giáo viên duyệt xong (badge "Giáo viên đã duyệt").
- Xem lịch sử bài làm.
- Xem gợi ý bài giảng liên quan đến lỗi (nếu giáo viên đã cấu hình).

### 1.2 Giáo viên (`teacher`)
- Tạo và quản lý lớp.
- Được admin gán làm chủ nhiệm 1 hoặc nhiều lớp.
- Thêm học viên vào lớp (chỉ chọn từ danh sách tài khoản đã có; **không** cấp mới — quyền cấp tài khoản thuộc admin).
- Quản lý ngân hàng đề (riêng của mình hoặc dùng chung).
- Giao bài cho cả lớp hoặc từng học viên.
- Xem bài học viên nộp + kết quả AI.
- Duyệt hoặc sửa điểm, sửa nhận xét, sửa danh sách lỗi.
- Theo dõi tiến bộ học viên (bảng liệt kê trong MVP; biểu đồ ở Giai đoạn 2).
- Cấu hình liên kết loại lỗi ↔ bài giảng (thủ công trong MVP).
- Quản lý bài giảng: nhập link + metadata (tên/chương trình/trình độ/kỹ năng/chủ đề/thứ tự).
- Phân quyền xem bài giảng theo lớp hoặc từng học viên.

### 1.3 Quản trị viên (`admin`)
- Cấp/khoá/reset tài khoản học viên và giáo viên.
- Bắt buộc xác thực 2 lớp (TOTP).
- Quản lý lớp, giáo viên, học viên, ngân hàng đề chung.
- Quản lý cấu hình chấm (`criteria_sets`) và prompt (`prompt_versions`).
- Quản lý quota chấm, trần chi phí AI.
- Xem báo cáo sử dụng.
- Xuất Excel (Giai đoạn 2).
- Xem nhật ký thao tác (audit log).
- Quản lý yêu cầu xoá dữ liệu (NĐ 13/2023).

## 2. Trong phạm vi MVP

| # | Nhóm chức năng | Đợt |
|---|---|---|
| F01 | Tài khoản + phân quyền 3 role + MFA cho admin | S1 |
| F02 | Consent NĐ 13/2023 lần đầu login | S1 |
| F03 | CRUD lớp học + gán học viên | S2 |
| F04 | Nhập link bài giảng + metadata + phân quyền xem | S2 |
| F05 | Thư viện bài giảng `/hoc` (chỉ hiển thị link, mở tab mới) | S2 |
| F06 | Ngân hàng đề (CRUD) + tag theo loại/trình độ | S3 |
| F07 | Giao bài (cả lớp / cá nhân) + hạn nộp | S3 |
| F08 | Form nộp Writing (nhập text, đếm chữ, cảnh báo độ dài) | S4 |
| F09 | AI chấm IELTS Task 2 (4 tiêu chí BC/IELTS) | S4 |
| F10 | Xem kết quả AI: điểm tổng, 4 tiêu chí, danh sách lỗi, gợi ý, cảnh báo tham khảo | S4 |
| F11 | Giáo viên duyệt/sửa điểm & nhận xét & danh sách lỗi | S5 |
| F12 | Lưu phiên bản AI ban đầu + phiên bản teacher; ghi diff, người sửa, thời gian | S5 |
| F13 | AI chấm IELTS Task 1 (Academic + General) | S6 |
| F14 | AI chấm VSTEP Part 1 + Part 2 (tiêu chí chờ Chị Hương duyệt) | S6 |
| F15 | Quota chấm/học viên/tuần | S7 |
| F16 | Trần chi phí AI/ngày, /tháng — hết là dừng | S7 |
| F17 | Log chi tiết mọi lần gọi AI (token, cost, cache hit) | S7 |
| F18 | Audit log các thao tác nhạy cảm | S7 |
| F19 | ~~Liên kết loại lỗi ↔ bài giảng~~ | **Chuyển Post-MVP** (Codex A13 / G2-M) |
| F20 | ~~Gợi ý bài giảng trong kết quả chấm~~ | **Chuyển Post-MVP** (Codex A13 / G2-M) |
| F21 | Lịch sử bài làm của học viên | S4 |
| F22 | Bảng theo dõi tiến bộ (list, không phải biểu đồ) | S6 |
| F23 | ~~Xuất PDF~~ | **Chuyển Post-MVP** (Codex A13 / G2-E) |
| F24 | Sao lưu + khôi phục dữ liệu | S8 |
| F25 | Yêu cầu xoá dữ liệu có theo dõi (`data_deletion_requests`) | S1 (Codex A14) |

## 3. Ngoài phạm vi MVP — Giai đoạn 2

| # | Chức năng | Ghi chú |
|---|---|---|
| G01 | Highlight lỗi inline trên từng từ/câu | Cần thư viện annotation ổn định |
| G02 | OCR bài viết tay | Cần provider + kiểm chứng độ chính xác |
| G03 | Biểu đồ tiến bộ nâng cao (đường band, top lỗi lặp lại) | |
| G04 | Chế độ thi thử có đồng hồ đếm ngược | |
| G05 | Xuất PDF kết quả bài chấm (Codex A13) | Chuyển hẳn Post-MVP |
| G06 | Xuất Word (.docx) | Cần thư viện docx server-side |
| G07 | Xuất Google Docs | Cần OAuth Google Drive |
| G08 | Link mời tham gia lớp (mã 1 lần dùng, hết hạn) | |
| G09 | Chấm song song để hiệu chỉnh AI | Cần dataset giáo viên chấm ≥50 bài |
| G10 | Tự đồng bộ bài giảng từ GitHub | |
| G11 | Chế độ thi VSTEP 2 phần trong 1 phiên tính giờ | |
| G12 | Nhập nội dung bài giảng vào Supabase Storage private | Phụ thuộc quyết định Q008 |
| G13 | Import/Export ngân hàng đề CSV | |
| G14 | **Liên kết loại lỗi ↔ bài giảng + gợi ý bài giảng tự động** (Codex A13) | Chuyển hẳn Post-MVP. MVP chỉ có link + phân quyền bài giảng, không có `lesson_error_links`. |
| G15 | Yêu cầu xoá dữ liệu — tự động hoá thực thi | MVP thủ công qua `data_deletion_requests` |
| G16 | Speaking (nếu tương lai cần) | Ngoài scope hoàn toàn — Q002 |

## 4. Yêu cầu phi chức năng

### 4.1 Bảo mật
- Không self-signup. Không lộ endpoint đăng ký ra ngoài.
- Phân quyền enforce ở **server** (RLS Postgres + kiểm tra tầng API), không chỉ ẩn UI.
- Học viên chỉ thấy dữ liệu của chính mình (lớp, bài, kết quả).
- Giáo viên chỉ thấy dữ liệu của lớp mình chủ nhiệm.
- Admin thấy tất cả nhưng có audit log.
- MFA cho admin.
- Không lưu API key, mật khẩu, thông tin nhạy cảm trong code. Dùng `.env` + `.env.example`.
- Chi tiết trong `docs/SECURITY.md`.

### 4.2 Tuân thủ pháp lý (Codex A10 — cảnh báo)

> **Đây là thiết kế kỹ thuật sơ bộ, chưa được luật sư/chuyên gia bảo vệ dữ liệu duyệt.** Trước khi pilot phải có bên chuyên môn pháp lý xác nhận. Chi tiết trong `docs/SECURITY.md` §5.

- NĐ 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân — chỉ nêu **cơ chế kỹ thuật đã cài đặt**, không tuyên bố đã hoàn thành mọi yêu cầu pháp lý:
  - Consent bắt buộc lần đầu login (`consent_records`).
  - Route yêu cầu xoá dữ liệu → `data_deletion_requests`.
  - Không đưa dữ liệu học viên thật vào dataset kiểm thử.
- Các việc phải đánh giá pháp lý trước pilot (chưa hoàn thành): DPIA, hồ sơ chuyển dữ liệu ra nước ngoài, SOP xoá dữ liệu, thời hạn lưu, xử lý sự cố, học viên dưới 16 tuổi. Chi tiết `docs/SECURITY.md`.

### 4.3 Hiệu năng & khả năng mở rộng
- Quy mô ban đầu: <100 tài khoản.
- Mục tiêu mở rộng: ~2.000 tài khoản.
- AI chấm chạy bất đồng bộ (30-90s/bài); không block HTTP request.
- Cache kết quả AI: nếu bài + `criteria_set_version` + `prompt_version` không đổi → không gọi lại.

### 4.4 Kiểm soát chi phí
- Quota mỗi học viên: cấu hình theo tuần/tháng (mặc định do admin đặt).
- Trần chi phí AI/ngày + /tháng: vượt → hệ thống dừng chấm mới, hiển thị thông báo rõ ràng cho học viên và giáo viên.
- Ghi log mọi lần gọi AI: model, prompt_version, input_tokens, output_tokens, cost_usd, cache_hit.

### 4.5 Trải nghiệm người dùng
- Giao diện tiếng Việt 100%.
- Không jargon kỹ thuật — hướng đến giáo viên và học viên phổ thông.
- Dùng được trên máy tính và điện thoại.
- Tốc độ tải trang < 3s trên 4G.
- Có nút "Trợ giúp" ở mỗi trang chính (nội dung sẽ do Chị Hương viết).

### 4.6 Sao lưu & khôi phục
- Supabase Pro: **daily backup 7 ngày** (PITR là add-on trả phí riêng, MVP chưa mua — Codex A9/Q045).
- Export SQL dump định kỳ (script chạy tay hoặc cron ở S8).
- Kịch bản khôi phục được viết trong `docs/SECURITY.md` mục "Sao lưu".

### 4.7 Nhật ký & giám sát
- Sentry (hoặc tương đương) cho lỗi runtime.
- Audit log DB cho thao tác admin/teacher nhạy cảm.
- Log chi phí AI xuất được báo cáo.

## 5. Yêu cầu về nội dung tiêu chí chấm

### 5.1 IELTS Writing
- **Task 1 (Academic + General):** 4 tiêu chí chuẩn British Council/IDP:
  - Task Achievement (TA)
  - Coherence and Cohesion (CC)
  - Lexical Resource (LR)
  - Grammatical Range and Accuracy (GRA)
  - Band 0-9, cho phép nửa band (0.5).
- **Task 2:** 4 tiêu chí:
  - Task Response (TR)
  - Coherence and Cohesion (CC)
  - Lexical Resource (LR)
  - Grammatical Range and Accuracy (GRA)
- Band descriptors công khai — không sao chép nguyên văn vào prompt, mô tả lại bằng ngôn ngữ tự nhiên.

### 5.2 VSTEP Writing — **[CHỜ CHỊ HƯƠNG DUYỆT CHUYÊN MÔN]**
- **Part 1** (thư ≥120 từ) và **Part 2** (essay ≥250 từ): mỗi phần cần bộ tiêu chí riêng.
- Đề xuất tham chiếu (chờ duyệt): Task Fulfillment, Organisation, Vocabulary, Grammar. Thang điểm 0-10 chờ xác nhận.
- Trong mã và tài liệu: giữ chỗ nhưng prompt trạng thái `draft` cho đến khi có duyệt.

## 6. Yêu cầu về nội dung kết quả chấm

Kết quả bất kỳ (AI hoặc teacher đã duyệt) phải có:

1. **Điểm tổng thể** (band hoặc điểm).
2. **Điểm từng tiêu chí** kèm giải thích ngắn (1-3 câu).
3. **Danh sách lỗi**, mỗi lỗi gồm:
   - Đoạn/câu trích dẫn có lỗi.
   - Loại lỗi (từ `error_categories`).
   - Giải thích ngắn.
   - Gợi ý sửa.
   - Ví dụ câu đã sửa.
4. **Gợi ý cải thiện tổng quát** (2-4 gạch đầu dòng).
5. **Gợi ý bài giảng liên quan** (nếu có mapping loại lỗi ↔ bài giảng).
6. **Trạng thái**: `ai_only` | `teacher_reviewed` | `teacher_edited`.
7. **Cảnh báo tham khảo** khi trạng thái là `ai_only`.
8. **Phiên bản** đang xem (v1 AI, v2 teacher đã sửa…).

Định dạng cứng: `docs/ARCHITECTURE.md` mục "Hợp đồng dữ liệu — JSON schema kết quả chấm".

## 7. Yêu cầu về ngân hàng đề

- Mỗi đề có: `type` (ielts_t1_academic | ielts_t1_general | ielts_t2 | vstep_p1 | vstep_p2), `level` (tag), `topic` (tag), `prompt_text` (text đề gốc), `image_url` (dùng cho IELTS Task 1 Academic có biểu đồ), `word_limit_min`, `time_limit_min`, `created_by`, `is_shared` (chia sẻ với giáo viên khác).
- MVP: giáo viên soạn tay hoặc admin nhập. **Không** import tự động từ nguồn không rõ bản quyền.

## 8. Yêu cầu về liên kết bài giảng ↔ lỗi (Codex A13 — Post-MVP)

- Bảng `error_categories` giữ trong MVP để AI chấm dùng.
- **Bảng `lesson_error_links` và gợi ý tự động → Post-MVP** (Codex A13).
- MVP: giáo viên chỉ nhập link bài giảng + phân quyền cho lớp/user; không có mapping tự động.

## 9. Quyết định đã chốt liên quan (không còn là câu hỏi mở)

- **Q040**: Kết quả AI hiển thị ngay cho học viên với badge "Kết quả AI tham khảo – chưa được giáo viên duyệt".
- **Q041**: VSTEP Part 1 và Part 2 nộp tách riêng (MVP).
- **Q043**: Liên kết lỗi ↔ bài giảng chuyển Post-MVP (thay Q15 nhầm).
- **Q042**: Xuất PDF/Word chuyển hẳn Post-MVP — không có đường tắt "PDF nếu kịp tiến độ" (thay Q16 nhầm; xem cập nhật Q012 vòng 5).
