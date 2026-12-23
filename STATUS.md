# Trạng thái Manabi

**Campaign 01 (MNB-003 + MNB-004: Question Bank & Exam Engine) đã hoàn tất trên nhánh `feat/mnb-003-004-question-bank-exam`, sẵn sàng để chủ dự án duyệt trước khi merge.** Chưa push, chưa merge nhánh mới, chưa deploy. MNB-002.1 đã được merge vào `main` (`2111882`, PR #1). Lộ trình xem [docs/ROADMAP.md](docs/ROADMAP.md).

## Campaign 01 (MNB-003 + MNB-004): thay đổi chính

- **Question Bank Schema v1 (`app/src/lib/questionSchema.ts`, `docs/QUESTION_SCHEMA.md`):** Tách biệt hoàn toàn `QuestionBank` / `Question` khỏi `StudySet` / `Term`; hỗ trợ `single_choice`, `multiple_choice`, `true_false`, ID phương án ổn định (không dùng A/B/C/D làm khóa), khóa thứ tự phương án tham chiếu vị trí (`Cả A và B`, `Tất cả các phương án trên`), và adapter tương thích `samples/exam.json` (chỉ số 0-based).
- **Dexie v2 trên `openquiz` & Backup v2 (`db.ts`, `backup.ts`):** Thêm 5 bảng (`questionBanks`, `questions`, `examSessions`, `examAttempts`, `questionProgress`); giữ nguyên 100% flashcard, tiến độ, thư mục, cài đặt cũ; khôi phục được cả bản sao lưu v1 cũ và v2 mới.
- **Import Engine (`csv.ts`, `questionImport.ts`, `ImportBank.tsx`):** Nhập JSON (v1 + `exam.json`), CSV (RFC-4180: dấu phẩy trong ngoặc kép, xuống dòng trong ô, UTF-8 BOM, CRLF/LF), TSV, kéo thả/chọn tệp/dán; kiểm tra đầy đủ lỗi/cảnh báo, xem trước phân trang, quay lại sửa không mất dữ liệu, xử lý xung đột ngân hàng.
- **Thư viện & Chi tiết Ngân hàng (`Library.tsx`, `BankDetail.tsx`, `Home.tsx`):** Lọc `Tất cả / Bộ thẻ / Ngân hàng đề`, dùng chung thư mục & tìm kiếm, ẩn đáp án mặc định, phân trang 50 câu/trang, thêm/sửa 1 câu qua modal, xóa câu có Hoàn tác.
- **Practice & Mock Exam Engine (`examEngine.ts`, `examSessions.ts`, `Practice.tsx`, `MockExam.tsx`, `ExamResult.tsx`):** Chọn phạm vi (toàn bộ, khoảng câu 100–150, chương, chưa làm, đã sai, đánh dấu), đảo câu/đảo phương án tôn trọng khóa vị trí, đồng hồ đếm ngược theo `deadlineAt` tuyệt đối, `Enter` không nộp nhầm bài, xác nhận nộp nêu số câu bỏ trống, autosave IndexedDB + phát hiện xung đột đa tab (`BroadcastChannel`), nộp bài idempotent (không tạo trùng kết quả), chấm thang 10 và **Làm lại câu sai**.
- **KaTeX cục bộ (`MathText.tsx`):** Đóng gói offline (`katex` + phông cục bộ, không CDN, `trust: false`, fallback an toàn).
- **AI Import Templates:** `docs/IMPORT_GUIDE_VI.md`, `prompts/generate-question-bank.md`, `prompts/convert-exam-to-manabi.md`, `prompts/generate-flashcards.md`.

## Kết quả kiểm tra ngày 2026-12-23

Môi trường: Windows 11 Home, Node 24.13.0, npm 11.6.2, Chrome 159 (`CHROMIUM_PATH`), profile trình duyệt tạm.

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run lint` | Đạt (0 cảnh báo, 0 lỗi, 140 tệp) |
| `npm.cmd test -- --maxWorkers=4` | Đạt **269/269** trong **37** tệp (+18 test mới so với mốc 251) |
| `npm.cmd run build` | Đạt (`tsc -b && vite build`, 2,43s; precache 61 tệp gồm phông KaTeX cục bộ) |
| `node tools/verify.mjs --samples-only` | Đạt |
| `node tools/browser.mjs journey mobile persistence modes flows share` | Đạt **6/6** nhóm (`mobile` 9/9 cấu hình sạch) |
| `node tools/sample-browser.mjs` | Đạt **16/16** thẻ |
| `node app/e2e/exam.mjs` | Đạt **5/5** (`exam.json` B C A D, all-A = 2,5/10, reload giữ đáp án, làm lại 3 câu sai, all-blank = 0/10, KaTeX, RFC-4180 CSV) |
| Hiệu năng ngân hàng 50 / 100 / 500 / 1.000 câu | Đạt: 1.000 câu parse+preview **622 ms**, lưu & mở chi tiết **472 ms**, bắt đầu thi **1.182 ms**, nộp & chấm **1.524 ms**, JS heap **28 MB**, 0 tràn ngang, 0 lỗi trang |
| Migration MNB-002.1 → Campaign 01 (`compat-c01.mjs`) | Đạt 100%: Dexie v1 → v2 giữ nguyên bộ thẻ/tiến độ, khôi phục cả backup v1 cũ và v2 mới |
| Independent UX Review (`adt-ui-alpha 0.1.0-alpha`, chỉ đọc) | Phát hiện 1 High (xác nhận hủy phiên), 2 Medium (đồng hồ `30:01`, đếm ngân hàng trong thư mục), 3 Low — **đã sửa toàn bộ và kiểm lại đạt** |

**Chưa chạy:** thiết bị di động thật (iOS Safari, Android Chrome với bàn phím ảo thật), trình đọc màn hình, bộ gõ IME thật.

## Các mốc trước
- **MNB-002.1** (`2111882`, PR #1): Đã merge vào `main` trên GitHub.
- **MNB-001** (`9ca186c`): Khởi tạo repo từ OpenQuiz.
