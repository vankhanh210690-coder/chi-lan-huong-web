# REFERENCE_COMPARISON — Đối chiếu với ieltsscience.fun

**Phiên bản:** 0.1
**Cập nhật:** 2026-09-17
**Mục đích:** Ghi lại các quan sát về sản phẩm tham chiếu ieltsscience.fun (chỉ nội dung công khai) và quyết định áp dụng/bỏ/cải tiến cho levienlanhuong.com.

**Cam kết bản quyền:** Không sao chép tên "Writify", logo, màu, prompt, ngân hàng đề, mã nguồn, giao diện, hay bất kỳ tài sản có bản quyền nào. Chỉ tham chiếu cấu trúc chức năng chuẩn ngành.

## 1. Nguồn dữ liệu quan sát

- Trang chủ + landing bán hàng (public).
- 3 trang gói: `/san-pham/writify-plus/`, `/san-pham/writify-premium/`, `/san-pham/writify-vip/`.
- Endpoint `/wp-json/wp/v2/pages` (WordPress REST API mặc định — public).
- Trang `/groups/` (danh sách lớp public).

**Không quan sát:** dashboard học viên, dashboard giáo viên, trang kết quả, trang lịch sử, trang chi tiết lớp. Các trang này yêu cầu đăng nhập; **không** cố vượt xác thực.

## 2. Bản đồ chức năng suy ra

| Nhóm | Slug page | Ghi chú |
|---|---|---|
| Landing marketing | `cham-ielts-free-x-ai`, `ielts-science-writing` | Có form nhập bài chấm miễn phí |
| Học viên | `student-dashboard`, `writing-practice`, `writing-test-practice`, `writing-task-practice`, `evaluation-history` | Cần login |
| Kết quả | `result-task-1`, `result-task-2-3`, `result-general-essay`, `result-writing-test` | Cần login |
| Giáo viên | `teacher-dashboard`, `groups`, `group-invitation` | `/groups/` view public 268 lớp |
| Speaking | `speaking-*` × 6 | **NGOÀI SCOPE** dự án Chị Hương (Q002) |
| Tài khoản | `account-security`, `account-deletion-instructions` | Có trang xoá tài khoản — tuân thủ GDPR-style |

## 3. Mô hình sản phẩm suy ra

- 3 gói người dùng: Student, Teacher, VIP (Teacher có xuất Word/Docs + tạo lớp; VIP có OCR viết tay).
- WordPress + plugin tuỳ biến.
- Chấm free có sẵn ngoài đăng nhập (dạng dùng thử) — không rõ chi tiết vì trang landing không show workflow.

## 4. Bảng đối chiếu chi tiết (Cập nhật theo quyết định Codex 2026-09-17)

**Ký hiệu:** ✅ Áp dụng · ➕ Cải tiến · ❌ Bỏ · MVP / G2 / — (chưa cần)

### 4.1 Luồng học viên

| # | Tính năng ieltsscience.fun | Áp dụng? | Không cần | Cải tiến IELTS+VSTEP | Ưu tiên |
|---|---|---|---|---|---|
| A1 | Đăng ký/login email + Google SSO | ✅ Login | ❌ Bỏ self-signup (Q003) | Google SSO là tuỳ chọn (Q5) | MVP |
| A2 | Student Dashboard | ✅ | | 3 khối: bài giảng của tôi / bài chờ nộp / kết quả gần nhất | MVP |
| A3 | Writing Practice (T1/T2) | ✅ | | ➕ Thêm switcher IELTS ↔ VSTEP; VSTEP Part 1/Part 2 nộp tách | MVP |
| A4 | Nộp bài — nhập text | ✅ | | Đếm chữ realtime + cảnh báo dưới ngưỡng | MVP |
| A5 | Upload ảnh viết tay | ✅ Nhưng KHÔNG phân gói | | ➕ Bắt buộc học viên xác nhận text OCR trước khi chấm | G2 (Q006) |
| A6 | Bài luyện có tính giờ | ⏳ | | Đồng hồ đếm ngược đơn giản | G2 (Q012) |
| A7 | Result — điểm tổng + 4 tiêu chí IELTS | ✅ | | ➕ Thêm bộ tiêu chí VSTEP riêng [CHỜ DUYỆT] | MVP |
| A8 | Highlight lỗi inline trên bài viết | ➕ Không MVP | | Danh sách lỗi thay thế (Q005) | G2 |
| A9 | Nhận xét theo từng tiêu chí | ✅ | | ➕ JSON schema cứng (Q007) | MVP |
| A10 | Gợi ý cải thiện + "học tiếp gì" | ✅ | | ➕ Link tới bài giảng liên quan (cấu hình thủ công MVP) | MVP |
| A11 | Xuất Word/Google Docs/PDF | ❌ MVP | | Toàn bộ nhánh xuất báo cáo chuyển hẳn Post-MVP (Q042 vòng 5). Không có đường tắt "PDF nếu kịp tiến độ". | G2 |
| A12 | Evaluation History | ✅ | | ➕ Timeline theo tuần + band trung bình 3 bài gần | MVP |
| A13 | Speaking | ❌ | Toàn bộ (Q002) | | — |
| A14 | Cảnh báo AI tham khảo | ✅ **Bắt buộc** | | Badge "AI tham khảo — chưa duyệt" và "Giáo viên đã duyệt" | MVP |
| A15 | Consent NĐ 13/2023 | ✅ **Bắt buộc** | | Popup + link policy + log accepted_at (Q010) | MVP |

### 4.2 Luồng giáo viên

| # | Tính năng | Áp dụng? | Không cần | Cải tiến | Ưu tiên |
|---|---|---|---|---|---|
| B1 | Teacher Dashboard | ✅ | | 3 khối: chưa duyệt / chưa nộp / lịch giao bài | MVP |
| B2 | Tạo lớp — 3 loại (public/private/archived) | ➕ | ❌ Bỏ public class | Chỉ `active` / `archived` | MVP |
| B3 | Mời học viên bằng link | ❌ | Bỏ MVP (Q003) | Chuyển G2 | G2 |
| B4 | Giao bài cả lớp / từng học viên | ✅ | | Đính kèm bài giảng liên quan | MVP |
| B5 | Xem bài học viên nộp | ✅ | | Bảng: học viên · đề · nộp lúc · band AI · trạng thái | MVP |
| B6 | Sửa điểm & nhận xét AI | ✅ **Bắt buộc** | | ➕ Ghi diff phiên bản (Q004) | MVP |
| B7 | Xuất Word/Google Docs | ⏳ | | Chuyển G2 | G2 |
| B8 | Theo dõi tiến bộ | ✅ | | Bảng list trong MVP; biểu đồ G2 | MVP (bảng) |
| B9 | Ngân hàng đề IELTS + VSTEP | ✅ | | ➕ Tag trình độ + chủ đề + share flag | MVP |
| B10 | Chấm song song hiệu chỉnh AI | ❌ MVP | | Chuyển G2 (Q012 #7) | G2 |

### 4.3 Luồng quản trị

| # | Tính năng | Áp dụng? | Cải tiến | Ưu tiên |
|---|---|---|---|---|
| C1 | Cấp/khoá/reset tài khoản | ✅ | Reset qua email mã 1 lần | MVP |
| C2 | Quản lý lớp/giáo viên/học viên | ✅ | CRUD chuẩn | MVP |
| C3 | Ngân hàng đề chung | ✅ | Tag + import/export CSV (G2) | MVP (không CSV) |
| C4 | Giới hạn lượt chấm | ✅ | Quota theo user + trần cost/ngày | MVP |
| C5 | Báo cáo sử dụng | ✅ | Bảng thô MVP; UI đẹp G2 | MVP (bảng thô) |
| C6 | Xuất Excel | ⏳ | Chuyển G2 | G2 |
| C7 | Audit log | ✅ | Mọi thao tác nhạy cảm | MVP |
| C8 | MFA admin | ✅ **Bắt buộc** | TOTP | MVP |
| C9 | Account deletion instructions | ✅ | Form yêu cầu xoá + xử lý thủ công | MVP (trang tĩnh); tự động G2 |

### 4.4 Loại bỏ dứt khoát

| # | Bỏ | Vì sao |
|---|---|---|
| D1 | 3 gói + thanh toán | Nội bộ, không thu phí |
| D2 | Hoàn tiền, coupon | Không thương mại |
| D3 | Toàn bộ Speaking | Q002 |
| D4 | Public class | Q003 |
| D5 | Landing bán hàng | Không cần |
| D6 | Tên/logo/màu ieltsscience | Bản quyền |

## 5. Điểm cải tiến chốt của levienlanhuong.com

| # | Cải tiến | Vì sao |
|---|---|---|
| E1 | Prompt tách hoàn toàn theo loại bài | Brief yêu cầu, tránh dùng chung 1 prompt |
| E2 | JSON schema cứng cho kết quả AI | Hợp đồng dữ liệu (Q007) — dùng chung UI, DB. Xuất báo cáo Post-MVP (Q042). |
| E3 | Bảo toàn phiên bản AI + teacher, ghi diff | Q004 |
| E4 | Prompt versioning có duyệt | Q007 |
| E5 | Liên kết lỗi ↔ bài giảng (cấu hình thủ công) | Điểm mà ieltsscience không có |
| E6 | Log chi tiết chi phí AI + cache theo hash bài | Q012 tiết kiệm chi phí |
| E7 | Consent NĐ 13/2023 tường minh lần đầu | Q010 |
| E8 | Xuất PDF/Word không có branding ieltsscience — **Post-MVP** (Q042) | Q011 |
| E9 | Giao diện tiếng Việt 100% + nút "Trợ giúp" mỗi trang | Chị Hương dạy HS Việt |
| E10 | 3 phương án bảo vệ bài giảng minh bạch | Q008 |

## 6. Nội dung tuyệt đối không sao chép

- Tên thương hiệu, logo, palette màu, typography.
- Nội dung bài giảng, band descriptor phrasing, ngân hàng đề của ieltsscience.
- Prompt AI (mỗi bên phải tự viết theo cách hiểu của mình).
- Layout dashboard dạng "copy nguyên bản".
- Câu chữ marketing.
- Cấu trúc URL slug (dù trùng lặp về ý nghĩa là chấp nhận được nếu không cùng chữ).

## 7. Cần nghiên cứu thêm (đề xuất Codex duyệt)

- Cambridge Write & Improve (miễn phí, chuẩn Cambridge) — tham chiếu UX chấm.
- Grammarly for Education — tham chiếu cách hiển thị lỗi.
- Nếu Codex duyệt, em sẽ thêm 1-2 nguồn tham chiếu ngoài ieltsscience để không phụ thuộc 1 sản phẩm duy nhất.
