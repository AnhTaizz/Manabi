# StudyKit · Bản khởi đầu

Mục tiêu đầu tiên là học từ vựng và ôn thi cá nhân. ZIP này chứa mã nguồn chạy được của OpenQuiz cùng công cụ kiểm tra, dữ liệu mẫu và nhiệm vụ đầu tiên cho Claude Code. Giao diện gốc vẫn mang tên **OpenQuiz** và dùng tiếng Anh.

## Bắt đầu trên Windows

1. Giải nén ZIP vào thư mục cha, ví dụ E:\Projects\AI. Mở đúng thư mục StudyKit có CLAUDE.md trong VS Code. Đây là gốc repo. Không cần clone thêm OpenQuiz.
2. Dùng Node.js 24 kèm npm, Git và Claude Code. Lần cài thư viện đầu tiên cần Internet. Mở Claude Code ở gốc repo và gửi nguyên dòng sau.

> Đọc CLAUDE.md và thực hiện đầy đủ prompts/SK-002.md trong repo này. Tự chạy kiểm tra, cập nhật STATUS.md rồi báo kết quả bằng tiếng Việt. Dừng sau SK-002.

3. Gửi kết quả Claude Code trả về cho ChatGPT để soạn prompt tiếp theo. Chỉ cần gửi nội dung trả lời và STATUS.md nếu có thay đổi đáng chú ý.

## Muốn học thử ngay

Nhấp đúp START-WINDOWS.cmd khi cổng 5173 đang trống. Đợi trình duyệt mở tại http://127.0.0.1:5173. Dừng bằng Ctrl+C trong cửa sổ lệnh. Nếu Claude đã khởi động máy chủ này, mở luôn địa chỉ trên.

Chọn **Try OpenQuiz → Create a set**. Đặt tên bộ, chọn **Import**, dán toàn bộ nội dung samples/japanese.tsv hoặc samples/english.tsv từ trình soạn thảo. Giữ cách tách bằng tab và xuống dòng. Chọn **Import 8 terms → Create set → Flashcards**. Chế độ Test sinh phương án từ các thẻ khác trong bộ.

**Đề A–D gốc chưa nhập được.** samples/exam.json là dữ liệu nghiệm thu cho SK-004, không phải bản sao lưu của OpenQuiz.

Dữ liệu học ở trình duyệt và địa chỉ đang dùng. Dùng cùng một profile và địa chỉ mỗi lần. Sao lưu trong Settings trước khi xóa dữ liệu trình duyệt. ZIP và Git không chứa tiến độ học cá nhân.

## Chạy thủ công với PowerShell 5.1

Từ thư mục gốc, chạy lần lượt. Dừng lại khi có lỗi.

```powershell
node tools/verify.mjs
Set-Location app
npm.cmd ci --legacy-peer-deps --no-audit --no-fund
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort --open
```

Kiểm thử từ thư mục app sau khi cài thư viện.

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium
Set-Location ..
node tools/browser.mjs journey mobile persistence
node tools/sample-browser.mjs
```

Trình chạy dùng bản dist mới build, lắng nghe tạm tại 127.0.0.1:4173 và tắt khi xong. Có thể chọn thêm modes, flows, share. Bài kiểm tra riêng sample-browser.mjs dùng cổng 4898 và kiểm tra hai bộ TSV sau khi tải lại. Xem STATUS.md để biết tiến độ.

## Nguồn gốc và phạm vi

- [OpenQuiz tại commit 483bd78](https://github.com/ndunl075/OpenQuiz/tree/483bd789c2f27e9b457bd493d51125676b90b657) ở app/. Giữ thông báo bản quyền và giấy phép MIT tại app/LICENSE. Đã lấy 124 file gốc theo lịch sử commit và đối chiếu Git blob. Không kèm lịch sử .git, bản build hoặc node_modules. Các workflow trong app/.github không nằm ở gốc repo StudyKit.
- upstream.json ghi mốc để so sánh trước khi phát triển. Khi đã sửa ứng dụng, khác biệt là bình thường. Dùng node tools/verify.mjs --samples-only để chỉ kiểm tra dữ liệu mẫu.
- Chưa tích hợp mã của MK-QuizFlow hay QuizHub. Chưa tạo remote GitHub. Tệp dự án cá nhân đặt trong private/ sẽ được Git bỏ qua.
