# Trạng thái Manabi

**Campaign 01 (MNB-003 + MNB-004: Question Bank & Exam Engine) — Closeout hoàn tất trên nhánh `feat/mnb-003-004-question-bank-exam`, trạng thái `READY_FOR_OWNER_MERGE_APPROVAL`.** Chưa push, chưa tạo PR, chưa merge, chưa deploy. MNB-002.1 đã merge vào `main` (`2111882`, PR #1). Lộ trình xem [docs/ROADMAP.md](docs/ROADMAP.md).

## Campaign 01 Closeout (CLOSE-01, CLOSE-02, CLOSE-03)

- **CLOSE-01 (`examSessions.ts`, `Practice.tsx`):** Thay nhánh merge lọc `answered()` bằng `mergeSessionAnswers()` thống nhất cho cả `replace` và `merge`, giữ nguyên đáp án bỏ chọn có chủ đích (`[]`) cùng `answerTimestamps` tương ứng, đồng thời bảo toàn tuyệt đối quy tắc deadline R02 (bỏ chọn sau deadline bị từ chối) và tương thích phiên cũ chưa có `answerTimestamps`.
- **CLOSE-02 (`backup.ts`, `Settings.tsx`):** Tái sử dụng chung `computeRestoreImpact()` trong `inspectBackup()` cho cả luồng khôi phục đầy đủ và khôi phục một phần; khi người dùng chọn `"Chỉ khôi phục phần hợp lệ"`, hiển thị modal xác nhận tác động ghi đè (ngân hàng hỏng giữ nguyên, ngân hàng/bộ thẻ hợp lệ bị thay thế & cảnh báo bản cũ hơn), hủy không sửa DB, xác nhận mới chạy transaction nguyên tử.
- **CLOSE-03 (`app/e2e/exam.mjs`, raw UTF-8 logs):** Thay bộ chọn `.first()`/`.last()` bằng bộ chọn ngữ nghĩa theo vùng hiển thị (`aside`, `header`) và chạy trọn bộ **14/14** kiểm thử hồi quy tuần tự ngay lượt đầu trên commit mã nguồn cuối (`c555607`), lưu đầy đủ 14 tệp raw log UTF-8 kèm `TEST_RUNS.json`.

## Kết quả kiểm tra cuối cùng ngày 2026-12-24 (Commit mã nguồn `c555607`)

| Kiểm tra | Kết quả | Exit Code | Chi tiết |
|---|---|---:|---|
| `npm.cmd run lint` | **PASS** | 0 | 0 cảnh báo, 0 lỗi (150 tệp) |
| `npx.cmd tsc -b --noEmit` | **PASS** | 0 | 0 lỗi |
| `npm.cmd test -- --maxWorkers=4` | **PASS** | 0 | **330/330** trong **45** tệp (+6 test mới CLOSE-01/CLOSE-02) |
| `npm.cmd run build` | **PASS** | 0 | `tsc -b && vite build` |
| `node tools/verify.mjs --samples-only` | **PASS** | 0 | english 8, japanese 8, exam 4 |
| `node tools/browser.mjs` (6 nhóm tuần tự) | **PASS** | 0 | `journey`, `mobile`, `persistence`, `modes`, `flows`, `share` (6/6 PASS ngay lượt đầu) |
| `node tools/sample-browser.mjs` | **PASS** | 0 | 16/16 thẻ |
| `node app/e2e/exam.mjs` | **PASS** | 0 | 5/5 kịch bản |
| DB Migration Chrome thực tế (DB-01..DB-06) | **PASS** | 0 | 6/6 kịch bản |

**Chưa chạy:** thiết bị di động thật (iOS Safari, Android Chrome), trình đọc màn hình (NVDA/VoiceOver), zoom 200% thủ công.
