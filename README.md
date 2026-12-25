# Manabi

**学び, sự học.** Ứng dụng học tập cá nhân chạy ngay trên máy: flashcard, từ vựng tiếng Anh và tiếng Nhật, ôn thi trắc nghiệm. Không cần tài khoản, dữ liệu học nằm trong trình duyệt của bạn.

Manabi phát triển từ mã nguồn [OpenQuiz](https://github.com/ndunl075/OpenQuiz) (giấy phép MIT). Giao diện dùng tiếng Việt, chạy trên laptop và điện thoại.

## Mở ứng dụng trên Windows

Cần Node.js 24 kèm npm (nên dùng 24.15 trở lên). Lần đầu cần Internet để cài thư viện.

1. Nhấp đúp START-WINDOWS.cmd khi cổng 5173 đang trống.
2. Trình duyệt mở tại http://127.0.0.1:5173.
3. Dừng bằng Ctrl+C trong cửa sổ lệnh, hoặc đóng cửa sổ đó.

## Học thử với bộ thẻ mẫu

1. Ở trang chủ, chọn **Nhập dữ liệu**. Nếu đã có bộ thẻ, chọn **Tạo bộ thẻ** trước.
2. Dán toàn bộ nội dung samples/japanese.tsv hoặc samples/english.tsv, rồi chọn **Nhập 8 thẻ**.
3. Đặt tên bộ thẻ, chọn **Lưu bộ thẻ**.
4. Chọn **Thẻ ghi nhớ**. Phím cách lật thẻ, A là chưa nhớ, D là đã nhớ.

Từ ngày hôm sau, trang chủ có mục **Ôn hôm nay** cho các thẻ đã học và đến hạn. Thẻ nhớ được sẽ quay lại thưa dần, thẻ quên quay lại vào ngày mai.

Danh sách từ ChatGPT hoặc Claude cũng dán được vào ô này. Nếu đó là bảng hoặc danh sách đánh số, chọn **Chuyển thành thẻ** để bỏ ký hiệu thừa.

## Ôn thi với Ngân hàng đề (MNB-003 / MNB-004)

1. Mở **Thư viện** → chọn **Nhập ngân hàng đề** (`/banks/import`).
2. Chọn hoặc dán `samples/exam.json`, `samples/question-bank-v1.json`, `samples/question-bank-v1.csv` hoặc `samples/question-bank-v1.tsv`.
3. Kiểm tra xem trước rồi chọn **Lưu ngân hàng**.
4. Chọn **Luyện tập** (xem đáp án và lời giải từng câu) hoặc **Thi thử** (đồng hồ đếm ngược, tự lưu vào IndexedDB, làm lại câu sai). Xem thêm [docs/IMPORT_GUIDE_VI.md](docs/IMPORT_GUIDE_VI.md) và [docs/QUESTION_SCHEMA.md](docs/QUESTION_SCHEMA.md).

Dữ liệu học gắn với profile trình duyệt và địa chỉ đang dùng, nên hãy mở cùng một trình duyệt và địa chỉ mỗi lần. Tải tệp sao lưu trong **Cài đặt** trước khi xóa dữ liệu trình duyệt. Tệp sao lưu từ bản OpenQuiz cũ vẫn khôi phục được. Git không chứa tiến độ học.

## Phát triển và kiểm thử

Chạy với PowerShell 5.1 từ thư mục gốc.

```powershell
Set-Location app
npm.cmd ci --legacy-peer-deps --no-audit --no-fund
npm.cmd run lint
npm.cmd test -- --maxWorkers=4
npm.cmd run build
npx.cmd playwright install chromium
Set-Location ..
node tools/browser.mjs journey mobile persistence modes flows share
node tools/sample-browser.mjs
```

- `--maxWorkers=4` tránh một ca kiểm thử theo thời gian thực bị quá giờ khi máy thiếu RAM hoặc CPU.
- Không tải được Chromium thì dùng Chrome có sẵn, đặt biến trước khi chạy hai lệnh cuối: `$env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`.
- Kiểm thử trình duyệt dùng bản dist mới build, cổng 4173 và 4898, cùng profile tạm.

## Tài liệu

| File | Nội dung |
|---|---|
| [STATUS.md](STATUS.md) | Trạng thái và kết quả kiểm thử gần nhất |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Các mốc MNB-001 đến MNB-007 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Cấu trúc repo và đường đi dữ liệu |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Quyết định đã chốt và lý do |
| [prompts/](prompts/) | Đề bài từng mốc, SK-002 giữ lại để truy vết |

## Nguồn gốc và giấy phép

- app/ bắt đầu từ [OpenQuiz tại commit 483bd78](https://github.com/ndunl075/OpenQuiz/tree/483bd789c2f27e9b457bd493d51125676b90b657), gồm 124 file. Giữ thông báo bản quyền và giấy phép MIT tại [app/LICENSE](app/LICENSE).
- upstream.json lưu hash của bản gốc. Commit khởi tạo khớp cả 124 file. Từ đó về sau, `node tools/verify.mjs` báo khác biệt ở những file đã phát triển tiếp là bình thường. Dùng `node tools/verify.mjs --samples-only` để chỉ kiểm tra dữ liệu mẫu.
- Các workflow trong app/.github không nằm ở gốc repo nên GitHub không chạy chúng.
