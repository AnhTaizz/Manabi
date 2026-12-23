# MANABI CAMPAIGN 01 • MNB-002.1 Closeout + MNB-003 + MNB-004 (Question Bank & Exam Engine)

Bản lưu đề bài Campaign 01 (đã bỏ đường dẫn máy cá nhân).

## Phạm vi các checkpoint
- **C01-00:** Rà soát an toàn public repo, push & normal-merge PR nhánh MNB-002.1 vào `main`, tạo nhánh `feat/mnb-003-004-question-bank-exam`.
- **C01-01 .. C01-03:** Thiết kế `QuestionBank` / `Question` schema v1 tách khỏi Flashcard, nâng cấp Dexie v2 trên `openquiz`, tương thích backup v1/v2.
- **C01-04:** Bộ nhập JSON (v1 + `samples/exam.json`), CSV (RFC-4180), TSV với kiểm tra lỗi/cảnh báo, xem trước, quay lại sửa không mất dữ liệu, xử lý xung đột ngân hàng.
- **C01-05:** Tích hợp Thư viện (`Tất cả / Bộ thẻ / Ngân hàng đề`), trang chi tiết ẩn đáp án mặc định, phân trang 50 câu/trang, sửa/thêm/xóa câu có hoàn tác.
- **C01-06 .. C01-09:** Chế độ Luyện tập, Thi thử (đồng hồ theo `deadlineAt`, `Enter` không nộp nhầm, xác nhận số câu bỏ trống), autosave/phục hồi IndexedDB, phát hiện xung đột đa tab, nộp bài idempotent, kết quả thang 10 và Làm lại câu sai.
- **C01-10:** KaTeX cục bộ (`trust: false`, không CDN, fallback an toàn).
- **C01-11 .. C01-13:** AI Design Toolkit (`adt-ui-alpha 0.1.0-alpha`) cho Build & Review chỉ đọc; kiểm thử `exam.json`, dữ liệu tổng hợp tới 1.000 câu, migration MNB-002.1 → Campaign 01, full regression; tài liệu `IMPORT_GUIDE_VI.md` và prompt mẫu AI; đóng gói `.local/review/CAMPAIGN-01-REVIEW.zip` (chưa push/merge nhánh mới).
