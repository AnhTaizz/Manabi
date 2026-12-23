# Trạng thái Manabi

**MNB-002 đã làm xong trên nhánh `feat/mnb-002-manabi-localization`, chờ chủ dự án duyệt giao diện trước khi merge.** Chưa push, chưa merge, chưa bắt đầu MNB-003. Lộ trình xem [docs/ROADMAP.md](docs/ROADMAP.md).

## MNB-002: thay đổi chính

- Nhận diện Manabi và giao diện tiếng Việt. Phông Be Vietnam Pro đi kèm ứng dụng.
- Mở ứng dụng là vào bộ thẻ học gần nhất. Bỏ trang giới thiệu.
- Bài kiểm tra đang làm, bộ thẻ đang soạn và vị trí trong Thẻ ghi nhớ còn nguyên khi quay lại hoặc tải lại trang.
- Nhập dữ liệu báo khi tách sai, đổi bảng và danh sách từ ChatGPT thành thẻ.
- Học trọn một lượt bằng bàn phím. Điều hướng ở cạnh dưới trên điện thoại.
- Database, định dạng sao lưu và luật chấm giữ nguyên.

Lý do của từng lựa chọn nằm ở D-07 đến D-13 trong [docs/DECISIONS.md](docs/DECISIONS.md).

## Kết quả kiểm tra ngày 2026-12-23

Môi trường: Windows 11 Home, Node 24.13.0, npm 11.6.2, Chrome 159, profile trình duyệt tạm.

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run lint` | Đạt |
| `npm.cmd test -- --maxWorkers=4` | Đạt 224/224 trong 29 file |
| `npm.cmd run build` | Đạt, có cảnh báo gói JavaScript chính lớn hơn 500 kB |
| `node tools/verify.mjs --samples-only` | Đạt |
| `node tools/browser.mjs journey mobile persistence modes flows share` | Đạt 6/6 nhóm |
| `node tools/sample-browser.mjs` | Đạt 16/16 thẻ |
| Dữ liệu MNB-001 trên bản mới, cùng địa chỉ và profile | Giống hoàn toàn: 2 bộ, 16 thẻ, 1 thư mục, 12 tiến độ, 1 kỷ lục |
| Khôi phục tệp sao lưu của MNB-001 | Giống hoàn toàn |
| Dung lượng `dist` | 1.171.370 → 840.308 byte |

**Chưa chạy:** điện thoại thật, Safari, Firefox, trình đọc màn hình, bộ gõ tiếng Việt và tiếng Nhật.

**Lỗi môi trường:** jsdom cảnh báo cần Node 24.15 trở lên. Không tải được Chromium của Playwright nên dùng Chrome có sẵn qua `CHROMIUM_PATH`.

**Lỗi sản phẩm còn lại:** không có lỗi mức cao đã biết. Danh sách nằm ở mục Việc tồn đọng trong [docs/ROADMAP.md](docs/ROADMAP.md).

## File thay đổi

| Phần | File |
|---|---|
| Chuỗi, phông, màu, biểu tượng | `app/src/i18n/vi.ts`, `app/src/fonts.css`, `app/src/index.css`, `app/public/` |
| Trang | `app/src/routes/`, gồm bảy chế độ học trong `routes/modes/` |
| Thành phần dùng chung | `app/src/components/`, `app/src/hooks/` |
| Dữ liệu hiển thị và trạng thái tạm | `app/src/store/activity.ts`, `app/src/lib/` (`search`, `parseImport`, `draft`, `testSession`, `place`, `complete`) |
| Kiểm thử | `app/src/**/*.test.ts(x)`, `app/e2e/` |
| Tài liệu | `README.md`, `CLAUDE.md`, `docs/`, `prompts/MNB-002.md` |

## Cách thử ngắn

1. Nhấp đúp START-WINDOWS.cmd, mở http://127.0.0.1:5173.
2. Chọn **Nhập dữ liệu**, dán samples/japanese.tsv, chọn **Nhập 8 thẻ**, đặt tên rồi **Lưu bộ thẻ**.
3. Mở **Thẻ ghi nhớ**: phím cách để lật, A là chưa nhớ, D là đã nhớ.
4. Mở **Kiểm tra**, trả lời một câu, tải lại trang. Câu trả lời vẫn còn.

Nếu đã cài bản production cũ như ứng dụng, lần mở đầu có thể vẫn hiện bản cũ. Tải lại vài lần là có bản mới, dữ liệu không bị ảnh hưởng.

## MNB-001

Hoàn tất ngày 2026-12-23, đã có trên GitHub tại commit `9ca186c`. Khi đó đạt 193/193 kiểm thử đơn vị trong 27 file, 6/6 nhóm trình duyệt và khớp 124/124 file gốc OpenQuiz. Hai kiểm thử ghi cứng số kiểu en-US đã được sửa, xem D-05.
