# Manabi

**学び, sự học.** Ứng dụng học tập cá nhân chạy ngay trên máy: flashcard, từ vựng tiếng Anh và tiếng Nhật, ôn thi trắc nghiệm. Không cần tài khoản, dữ liệu học nằm trong trình duyệt của bạn.

Manabi phát triển từ mã nguồn [OpenQuiz](https://github.com/ndunl075/OpenQuiz) (giấy phép MIT). Hiện giao diện vẫn mang tên OpenQuiz và dùng tiếng Anh. Việc đổi nhận diện và Việt hóa thuộc mốc MNB-002.

## Mở ứng dụng trên Windows

Cần Node.js 24 kèm npm (nên dùng 24.15 trở lên). Lần đầu cần Internet để cài thư viện.

1. Nhấp đúp START-WINDOWS.cmd khi cổng 5173 đang trống.
2. Trình duyệt mở tại http://127.0.0.1:5173.
3. Dừng bằng Ctrl+C trong cửa sổ lệnh, hoặc đóng cửa sổ đó.

## Học thử với bộ thẻ mẫu

Chọn **Try OpenQuiz → Create a set**, đặt tên bộ rồi chọn **Import**. Dán toàn bộ nội dung samples/japanese.tsv hoặc samples/english.tsv, giữ nguyên tab và xuống dòng. Chọn **Import 8 terms → Create set → Flashcards**.

Đề trắc nghiệm A–D chưa nhập được. samples/exam.json là dữ liệu nghiệm thu cho MNB-003 và MNB-004, không phải bản sao lưu.

Dữ liệu học gắn với profile trình duyệt và địa chỉ đang dùng, nên hãy mở cùng một trình duyệt và địa chỉ mỗi lần. Sao lưu trong Settings trước khi xóa dữ liệu trình duyệt. Git không chứa tiến độ học.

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
