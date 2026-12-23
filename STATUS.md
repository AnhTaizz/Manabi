# Trạng thái Manabi

**Campaign 01 + Campaign 01.1-R1 (Question Bank, Exam Engine & Reliability Hardening) đã hoàn tất trên nhánh `feat/mnb-003-004-question-bank-exam`, sẵn sàng để chủ dự án nghiệm thu trước khi merge.** Chưa push, chưa merge nhánh mới, chưa deploy. MNB-002.1 đã được merge vào `main` (`2111882`, PR #1). Lộ trình xem [docs/ROADMAP.md](docs/ROADMAP.md).

## Campaign 01.1-R1: Khôi phục Claude Code & Gia cố Độ tin cậy

- **An toàn cơ sở dữ liệu & Sao lưu (`db.ts`, `backup.ts`, `folderBackup.ts`, `DatabaseProblem.tsx`, `useSettings.ts`, `Settings.tsx`):**
  - Màn hình `DatabaseProblem` xử lý rõ trạng thái `blocked` (tab cũ đang mở) và `failed` (lỗi mở/nâng cấp bộ nhớ) mà không bao giờ xóa hoặc hạ cấp dữ liệu.
  - `exportLibrary()` chạy trong 1 transaction nguyên tử gồm cả `settings`; `importBackup()` kiểm tra `BACKUP_VERSION = 2`, kiểm tra từng bản ghi, đếm mục bỏ qua, không mở lại phiên thi đã nộp và không ghi đè đáp án/revision mới hơn.
  - Đổi tệp tự động sao lưu thư mục sang `manabi-backup.json` để bản `main` cũ (`openquiz-backup.json`) không ghi đè mất ngân hàng đề.
  - Kiểm chứng thực tế trên Chrome (DB-01..DB-06): nâng cấp v1 (`main`) → v2 giữ nguyên 100% 5 bảng cũ, xử lý `blocked` + tự phục hồi, rollback về `main`, lỗi nâng cấp giữa chừng và chuyển đổi Service Worker.
- **Độ tin cậy bài thi & Autosave (`useSessionSaver.ts`, `examSessions.ts`, `examEngine.ts`, `Practice.tsx`, `MockExam.tsx`, `ExamResult.tsx`):**
  - Hàng đợi autosave tuần tự (`useSessionSaver` + `waitForIdle()`) chặn triệt để race condition nhảy ngược câu hỏi và tự xung đột khi vừa chọn đáp án vừa bấm Nộp bài.
  - Phiên đã nộp không thể bị mở lại (kể cả `force: true`); thời lượng thi bị chặn theo `deadlineAt` (ví dụ đề 1 phút mở lại sau 1 giờ vẫn ghi nhận đúng 1 phút); tự nộp khi hết giờ có retry khi lỗi tạm thời.
  - `Làm lại câu sai` không xóa ngầm phiên luyện tập đang làm dở (hỏi xác nhận rõ) và xóa `location.state` sau khi tạo phiên nên F5 không làm mất đáp án.
  - Làm tròn điểm trung thực (`roundHonestly`): điểm chưa tuyệt đối (`4999/5000`, `199/200`) không bị làm tròn thành `10` hay `100%`.
- **Nhập đề, Toán học & Sửa câu hỏi (`csv.ts`, `questionImport.ts`, `questionSchema.ts`, `questionBanks.ts`, `ImportBank.tsx`, `BankDetail.tsx`, `mathSegments.ts`, `MathText.tsx`):**
  - Giữ đúng ánh xạ chữ cái đáp án theo cột gốc khi có cột phương án trống ở giữa (`Q?,one,,three,four,C` → `three`).
  - Hỗ trợ dấu `;`, BOM, CRLF, TSV, phát hiện dòng thừa ô / ngoặc kép chưa đóng, kiểm tra UTF-8 (`decodeText`) chặn mojibake từ Windows-1252.
  - Khóa thứ tự phương án tham chiếu vị trí mở rộng (tiếng Việt, Anh, Nhật); bảo toàn `difficulty`/`tags`/`source`/`metadata` khi sửa câu hỏi; hoàn tác xóa câu hỏi khôi phục cả `questionProgress`.
  - Sửa bộ tách toán `mathSegments.ts` (`$2 \times 3$`, `$1 - \alpha$` không bị nhầm tiền tệ; xử lý 30.000 dấu `$` lẻ trong 6 ms thay vì 21,8 giây) và giới hạn `maxSize: 15` cho KaTeX `\rule`.

## Kết quả kiểm tra cuối cùng ngày 2026-12-23

Môi trường: Windows 11 Home, Node 24.13.0, npm 11.6.2, Chrome 159 (`CHROMIUM_PATH`), profile trình duyệt tạm.

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run lint` | **PASS** (0 cảnh báo, 0 lỗi, 146 tệp) |
| `npx.cmd tsc -b --noEmit` | **PASS** (0 lỗi) |
| `npm.cmd test -- --maxWorkers=4` | **PASS** **310/310** trong **41** tệp (+41 test mới của Campaign 01.1 gồm bộ chấm điểm độc lập 150 seed) |
| `npm.cmd run build` | **PASS** (`tsc -b && vite build`, 759 ms; precache 61 tệp) |
| `node tools/verify.mjs --samples-only` | **PASS** |
| `node tools/browser.mjs` (6 nhóm tuần tự) | **PASS** 6/6 (`journey`, `mobile`*, `persistence`, `modes`, `flows`, `share`) |
| `node tools/sample-browser.mjs` | **PASS** (16/16 thẻ) |
| `node app/e2e/exam.mjs` | **PASS** (5/5 kịch bản) |
| DB Migration & Rollback Chrome thực tế (DB-01..DB-06) | **PASS** (6/6 kịch bản, byte-equal 5 bảng cũ) |
| Independent UX Review (`adt-ui-alpha 0.1.0-alpha`, chỉ đọc) | **PASS** (**0 Critical, 0 High**, 3 Medium ghi nhận, `overflow: 0`, `unlabeled: 0`, `consoleErrors: 0` trên cả 7 viewport) |
| Benchmark Production (100 bộ / 10.005 thẻ + ngân hàng 100/1.000/5.000 câu) | Startup median **829 ms**, Library **903 ms**, Import+Preview 5.000 câu **1.255 ms**, Start exam 100 câu **149 ms**, Select answer **58 ms**, Next **72 ms**, Submit+Result **867 ms** |

*\*Ghi chú trung thực: `mobile` gặp 1 lần lệch 1px (`341 > 340`) trên `iPhone 12 landscape: import dialog` ở lượt chạy đầu tiên và PASS sạch 9/9 cấu hình ở lượt chạy kiểm chứng lại.*

**Chưa chạy:** thiết bị di động thật (iOS Safari, Android Chrome với bàn phím ảo thật), trình đọc màn hình (NVDA/VoiceOver), zoom 200% thủ công.

## Các mốc trước
- **Campaign 01** (`fd035cf`): Triển khai Question Bank & Exam Engine.
- **MNB-002.1** (`2111882`, PR #1): Đã merge vào `main` trên GitHub.
- **MNB-001** (`9ca186c`): Khởi tạo repo từ OpenQuiz.
