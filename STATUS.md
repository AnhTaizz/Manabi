# Trạng thái Manabi

**Campaign 01 + 01.1-R1 + 01.2 (Final Reliability Hardening & Pre-Merge Acceptance) đã hoàn tất trên nhánh `feat/mnb-003-004-question-bank-exam`, trạng thái `READY_FOR_MERGE_REVIEW`.** Chưa push, chưa merge, chưa tạo PR, chưa deploy. MNB-002.1 đã merge vào `main` (`2111882`, PR #1). Lộ trình xem [docs/ROADMAP.md](docs/ROADMAP.md).

## Campaign 01.2: Khắc phục triệt để phản hồi External Review (R01–R09)

- **R01 — Chặn khôi phục sao lưu phá hủy (`backup.ts`, `Settings.tsx`):** Kiểm tra toàn bộ cấu trúc, kiểu mảng, trùng ID, tham chiếu chéo, `questionCount` khai báo và `correctOptionIds` hợp lệ **trước mọi lệnh ghi**; từ chối toàn bộ tệp hỏng mà không sửa đổi 1 bản ghi nào trong IndexedDB; dọn sạch `questionProgress` mồ côi khi thay thế ngân hàng ít câu hơn; hiển thị modal xác nhận tác động khi khôi phục ghi đè dữ liệu hiện có; khôi phục một phần chỉ chạy khi người dùng chọn rõ.
- **R02 — Toàn vẹn Deadline bài thi (`questionSchema.ts`, `examSessions.ts`, `useSessionSaver.ts`, `MockExam.tsx`):** Bỏ khoảng gia hạn 2.000 ms sau hạn; gắn `answerTimestamps` cho từng câu trả lời chọn trước hạn để bảo toàn đáp án ngay cả khi IndexedDB ghi trễ 3 giây, đồng thời từ chối tuyệt đối mọi thay đổi từ thời điểm `>= deadlineAt` ở cả UI, autosave và `submitExamSession` (chặn tái sinh bản nháp quá hạn qua `local` merge).
- **R03 & R04 — Kiểm thử toàn diện & Mutation Testing:** Sửa test `version: 99` dùng đúng định dạng `openquiz-library`; bổ sung round-trip 10 bảng (deep equality toàn bộ bảng), rollback nguyên tử tại 3 điểm ghi, và chạy 20 mutant trọng yếu trong sandbox cô lập (**18/20 KILLED**, 1 defense-in-depth, 1 non-unique match).
- **R05–R07 — Tinh gọn UX tiếng Việt & Mobile (`ImportBank.tsx`, `BankDetail.tsx`, `ExamResult.tsx`, `MockExam.tsx`):** Thay toàn bộ enum kỹ thuật (`single_choice`/`multiple_choice`/`true_false`) bằng nhãn tiếng Việt; bổ sung thanh hành động dính đáy (sticky action bar) ở Import Preview; bổ sung sheet `Danh sách câu` trên mobile (hỗ trợ Escape & nút Back, không có nút Nộp bài).
- **R08 — Xử lý triệt để flake `mobile` (`app/e2e/mobile.mjs`):** Xác định nguyên nhân do đo kích thước khi spring animation của `Modal` chưa dừng; bổ sung `waitForDialogSettled` không nới tolerance và xác minh **10/10 PASS** liên tiếp trên `iPhone 12 landscape`.
- **R09 — Đo hiệu năng đối chứng xen kẽ (`main 2111882` ↔ `c011 63a5e72` ↔ `c012`):** Trên cùng tập 100 bộ / 10.005 thẻ (5 lượt xen kẽ), startup median của Campaign 01.2 (**205 ms**) nhanh hơn `main` (**213 ms**), mở Thư viện kèm thêm 6.100 câu hỏi thi chỉ **222 ms**.

## Kết quả kiểm tra cuối cùng ngày 2026-12-23

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run lint` | **PASS** (0 cảnh báo, 0 lỗi, 149 tệp) |
| `npx.cmd tsc -b --noEmit` | **PASS** (0 lỗi) |
| `npm.cmd test -- --maxWorkers=4` | **PASS** **324/324** trong **44** tệp (+14 test mới Campaign 01.2) |
| `npm.cmd run build` | **PASS** (`tsc -b && vite build`, 1,11s; 61 tệp precache) |
| `node tools/verify.mjs --samples-only` | **PASS** |
| `node tools/browser.mjs` (6 nhóm tuần tự) | **PASS** 6/6 (`journey`, `mobile` + **10/10 iPhone 12 landscape**, `persistence`, `modes`, `flows`, `share`) |
| `node tools/sample-browser.mjs` | **PASS** (16/16 thẻ) |
| `node app/e2e/exam.mjs` | **PASS** (5/5 kịch bản) |
| DB Migration Chrome thực tế (DB-01..DB-06) | **PASS** (6/6 kịch bản) |
| Independent UX Review (`adt-ui-alpha`, chỉ đọc) | **PASS** (**0 Critical, 0 High**, xác nhận R05/R06/R07 qua ảnh Before/After) |

**Chưa chạy:** thiết bị di động thật (iOS Safari, Android Chrome), trình đọc màn hình (NVDA/VoiceOver), zoom 200% thủ công.
