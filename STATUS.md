# Trạng thái Manabi

**MNB-001 hoàn tất ngày 2026-12-23. Bước tiếp theo là MNB-002, chưa bắt đầu.** Lộ trình xem [docs/ROADMAP.md](docs/ROADMAP.md).

## MNB-001: kết quả trên Windows

Môi trường: Windows 11 Home, PowerShell 5.1, Git 2.49.0, Node 24.13.0, npm 11.6.2, Chrome 159.

| Kiểm tra | Kết quả |
|---|---|
| Đối chiếu nguồn gốc tại commit khởi tạo | Đạt, 124/124 file, hai bộ thẻ và đề mẫu hợp lệ |
| `npm ci` | Đạt, có cảnh báo jsdom cần Node 24.15 trở lên |
| Lint | Đạt |
| Kiểm thử đơn vị, `--maxWorkers=4` | Đạt 193/193 trong 27 file |
| Kiểm thử đơn vị, số worker mặc định | 192/193, một ca Gravity quá giờ khi máy tải nặng |
| Build | Đạt, có cảnh báo gói JavaScript chính 609 kB |
| Trình duyệt: journey, mobile, persistence, modes, flows, share | Đạt 6/6 nhóm, mobile gồm 5 cấu hình giả lập |
| Thẻ mẫu sau khi tải lại | Đạt 16/16 |
| Nhập thẻ Nhật, tải lại, lật thẻ, trả lời Test ở 1280px và 390px | Đạt, không có lỗi console, không tràn ngang |
| START-WINDOWS.cmd | Đạt khi đã cài thư viện, chưa thử nhánh tự cài lần đầu |

Kiểm thử trình duyệt dùng Chrome cài sẵn qua `CHROMIUM_PATH` vì không tải được Chromium của Playwright. Các nhóm modes, flows, share chạy bằng script gốc trên cổng riêng, song song với ba nhóm còn lại.

## Lỗi đã gặp

| Loại | Lỗi | Xử lý |
|---|---|---|
| Công cụ kiểm thử | Hai ca ghi cứng số kiểu en-US, sai trên Windows tiếng Việt (5.300 so với 5,300) | Đã sửa hai file test, ứng dụng giữ nguyên |
| Môi trường | Ca “ends the game after three misses” của Gravity quá giờ khi thiếu RAM hoặc CPU, chạy riêng đạt 3/3 | Dùng `--maxWorkers=4`, không sửa test |
| Môi trường | Tải Chromium bị quá giờ do kết nối tới máy chủ tải | Dùng Chrome cài sẵn |
| Môi trường | Node 24.13 thấp hơn mức jsdom yêu cầu | Chưa xử lý, nên cập nhật Node |

## Ghi nhận cho MNB-002

1. Giao diện chưa có tiếng Việt và còn tên OpenQuiz ở trang giới thiệu, thanh điều hướng, Settings, manifest PWA và tiêu đề trang. Giữ nguyên tên database `openquiz` và định dạng file sao lưu để không mất dữ liệu.
2. Bộ chấm coi “ma” là đúng cho “má” kể cả khi tắt dung sai lỗi gõ (`app/src/lib/grade.ts`). Người học tiếng Việt và tiếng Nhật cần biết giới hạn này.
3. Phông Poppins đi kèm không có bộ ký tự tiếng Việt, nên chữ có dấu dùng phông dự phòng. Cần chọn phông trước khi Việt hóa.

Trên điện thoại, phương án trắc nghiệm xếp một cột, trên laptop xếp hai cột. Ngoài ra bố cục tương đương.

## Ca cần theo dõi

- Bốn thẻ có hai nghĩa giống nhau có thể sinh phương án trùng chữ. Bộ ba thẻ chuyển câu trắc nghiệm sang dạng khác.
- Điều kiện nghiệm thu của đề JSON và chấm chính tả nằm trong [docs/ROADMAP.md](docs/ROADMAP.md).

## Mốc đối chiếu trên Linux

Trước khi bàn giao bộ khởi đầu, OpenQuiz 483bd78 đã qua lint, 193 kiểm thử trong 27 file, build và 6 nhóm trình duyệt với Node 24.24.0 và Chromium headless.
