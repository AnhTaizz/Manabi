# Trạng thái Manabi

**Campaign 01 (MNB-003 + MNB-004: Question Bank & Exam Engine) — đã kiểm tra độc lập lần cuối (Campaign 01.1) trên nhánh `feat/mnb-003-004-question-bank-exam`, trạng thái `READY_FOR_OWNER_REVIEW`.** Đã mở PR #2, chờ chủ dự án duyệt merge; chưa deploy. MNB-002.1 đã merge vào `main` (`2111882`, PR #1). Lộ trình xem [docs/ROADMAP.md](docs/ROADMAP.md).

## Campaign 01.1: kiểm tra độc lập lần cuối, ngày 2026-12-25

Mốc kiểm tra là `350cb8e` (sau Closeout). Tại mốc đó 330/330 unit test đều đạt, nhưng vẫn còn 18 lỗi: 0 Critical, 0 High, 11 Medium, 7 Low. Cả 18 đã sửa. 15 lỗi có test hoặc phép đo hỏng trước khi sửa; 3 lỗi Low (đánh dấu *) chỉ xác nhận bằng cách đọc mã.

**Phiên thi và luyện tập** (`useSessionSaver.ts`, `Practice.tsx`, `MockExam.tsx`, `Input.tsx`, `examEngine.ts`)

- Medium: rời màn hình khi lần lưu trước chưa xong thì mất thao tác cuối. Chỉ tái hiện được khi IndexedDB ghi chậm.
- Medium: hết giờ đúng lúc lần nộp tay gặp xung đột thì bài không tự nộp nữa cho đến khi tải lại trang.
- Medium: phím tắt luyện tập vẫn chọn đáp án phía sau hộp thoại đang mở.
- Medium: sau "Làm lại câu sai", bấm "Làm phiên mới" luôn báo không có câu hợp lệ.
- Medium: luyện tập nộp lỗi mà không báo gì.
- Medium: ô "Từ câu / Đến câu" tự đổi số trong lúc đang gõ.
- Medium: phương án đang chọn chỉ thể hiện bằng màu, trình đọc màn hình không biết.
- Low: thi thử không nói có câu bị bỏ ra; nộp tay lỗi lại báo "Hết giờ"; câu đã bỏ chọn vẫn tính là đã làm*; tạo phiên làm lại bị lỗi mà không báo*.

**Ngân hàng đề và nhập liệu** (`BankDetail.tsx`, `ImportBank.tsx`)

- Medium: câu hỏi mới tự đặt đáp án đúng là A; đáp án trỏ vào ô trống thì bị bỏ âm thầm.
- Medium: chọn lại đúng tệp vừa sửa thì không có gì xảy ra.
- Medium: trên điện thoại, nút "Lưu ngân hàng" nằm dưới thanh điều hướng, bấm vào sẽ sang "Thống kê".
- Low: lịch sử chỉ mở được 5 lượt gần nhất; ô dán dữ liệu làm iPhone tự phóng to; đặt lại tiến độ xong vẫn hiện "Đang làm dở"*.

**Công thức** (`MathText.tsx`, `index.css`)

- Medium: phân số và ma trận dài làm trang ngân hàng và trang xem trước rộng hơn màn hình điện thoại khoảng 165–212 px. Giờ chúng cuộn ngang trong dòng của mình.

**Test:** `audit.test.tsx` (12 test mới); `exam.mjs` so điểm chính xác thay vì khớp một phần ("0 / 10" từng khớp cả "10 / 10") và thêm một kịch bản 390 px; hai test trong `campaign01.closeout.test.tsx` từng hỏng vì quá 5 giây khi máy bận nên có hạn riêng 20 giây, assertion giữ nguyên.

Kết quả trên commit mã `457965b`:

| Kiểm tra | Kết quả | Chi tiết |
|---|---|---|
| `npm.cmd run lint` | Đạt | 0 cảnh báo |
| `npm.cmd test -- --maxWorkers=4` | Đạt | 342/342 test, 46 tệp |
| `npm.cmd run build` (chạy riêng `tsc -b` và `vite build`) | Đạt | |
| `node tools/verify.mjs --samples-only` | Đạt | 8, 8 thẻ và 4 câu |
| `node tools/browser.mjs journey persistence modes flows share` | Đạt | |
| `node tools/browser.mjs mobile` | Đạt khi chạy riêng | 2 lần liên tiếp đạt. Trước đó 2 lần hỏng: một lần quá 30 giây khi mở trang, một lần tiến trình trang của Chrome bị sập |
| `node tools/sample-browser.mjs` | Đạt | 16/16 thẻ |
| `node app/e2e/exam.mjs` | Đạt | 6/6 kịch bản |
| Nâng cấp và quay lui database trên Chrome | Đạt | DB-01 đến DB-06 |
| Phiên thi trên Chrome (F5, hai tab, hết giờ, chấm đề đã đảo) | Đạt | |

**Chưa chạy:** iPhone và Android thật, trình đọc màn hình, phóng to 200%.

**Môi trường:** Chrome trên máy này thỉnh thoảng sập hoặc treo khi chạy kiểm tra (gặp cả ở `350cb8e`), chưa rõ nguyên nhân.

**Còn lại (Low):** đồng hồ thi dựa vào giờ của máy; F5 đúng khoảnh khắc bấm có thể mất đáp án đó (1 trong 38 lần thử ở `350cb8e`, 0 trong 66 lần ở các bản đã sửa); nhiều chuỗi giao diện của Campaign 01 còn ghi cứng trong component thay vì `vi.ts`; các ô chọn (select) cỡ chữ 14 px vẫn làm iPhone tự phóng to; tỷ lệ đúng ở trang kết quả dùng dấu chấm (3.3%) còn điểm dùng dấu phẩy.

**Quay lui về `main`:** `main` mở và ghi được database v2, thẻ từ vựng giữ nguyên. Tuy vậy `main` không thấy ngân hàng đề: tệp sao lưu xuất từ `main` không có ngân hàng, và "xóa toàn bộ" ở `main` không xóa ngân hàng. Hãy xuất bản sao lưu ở bản mới trước khi quay lui.

**Thử nhanh:** trong `app/` chạy `npm.cmd run build` rồi `npm.cmd run preview`. Nhập `samples/question-bank-v1.json`, thi thử, tải lại trang giữa chừng, nộp bài, rồi "Làm lại câu sai".

## Campaign 01 Closeout (CLOSE-01, CLOSE-02, CLOSE-03)

- **CLOSE-01 (`examSessions.ts`, `Practice.tsx`):** Thay nhánh merge lọc `answered()` bằng `mergeSessionAnswers()` thống nhất cho cả `replace` và `merge`, giữ nguyên đáp án bỏ chọn có chủ đích (`[]`) cùng `answerTimestamps` tương ứng, đồng thời bảo toàn tuyệt đối quy tắc deadline R02 (bỏ chọn sau deadline bị từ chối) và tương thích phiên cũ chưa có `answerTimestamps`.
- **CLOSE-02 (`backup.ts`, `Settings.tsx`):** Tái sử dụng chung `computeRestoreImpact()` trong `inspectBackup()` cho cả luồng khôi phục đầy đủ và khôi phục một phần; khi người dùng chọn `"Chỉ khôi phục phần hợp lệ"`, hiển thị modal xác nhận tác động ghi đè (ngân hàng hỏng giữ nguyên, ngân hàng/bộ thẻ hợp lệ bị thay thế & cảnh báo bản cũ hơn), hủy không sửa DB, xác nhận mới chạy transaction nguyên tử.
- **CLOSE-03 (`app/e2e/exam.mjs`, raw UTF-8 logs):** Thay bộ chọn `.first()`/`.last()` bằng bộ chọn ngữ nghĩa theo vùng hiển thị (`aside`, `header`) và chạy trọn bộ **14/14** kiểm thử hồi quy tuần tự ngay lượt đầu trên commit mã nguồn cuối (`c555607`), lưu đầy đủ 14 tệp raw log UTF-8 kèm `TEST_RUNS.json`.

## Kết quả kiểm tra của Closeout ngày 2026-12-24 (Commit mã nguồn `c555607`)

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
