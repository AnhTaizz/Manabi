# Trạng thái StudyKit

**SK-001 đã chọn OpenQuiz làm ứng viên và đóng gói bản gốc. SK-002 là bước tiếp theo.**

| Mốc | Mục tiêu dùng được | Trạng thái |
|---|---|---|
| SK-002 | Khởi chạy bản gốc và xác nhận luồng nhập thẻ trên máy chủ dự án | Chờ chạy trên Windows |
| SK-003 | Mở nhanh thư viện, nhập thẻ và học với giao diện chính tiếng Việt | Dự kiến |
| SK-004 | Nhập đề JSON, giữ A–D, chấm và xem lời giải | Dự kiến |
| SK-005 | Chọn khoảng câu, làm lại câu sai, tiếp tục bài dang dở | Dự kiến |

Đến SK-005, ưu tiên một tuần học thật trước khi mở rộng. Dùng kết quả từng đợt để viết prompt kế tiếp.

## Ca cần theo dõi

- Khi thử bốn thẻ có hai nghĩa giống nhau, bộ sinh trắc nghiệm có thể đưa ra lựa chọn trùng chữ. Với ba thẻ, chế độ chỉ chọn đáp án có thể chuyển sang trả lời viết.
- Bộ chấm gốc có thể coi “ma” và “má” như nhau. Khi cần chấm chính tả nghiêm ngặt, kiểm thử thêm “が” và “か”, “学校” và “がっこう”.
- Mẫu exam.json dùng chỉ số đáp án bắt đầu từ 0. Khi triển khai SK-004, đáp án đúng cả bốn câu phải đạt 4/4, chọn toàn A đạt 1/4. Từ chối chỉ số ngoài phạm vi và ID trùng trước khi lưu. Kiểm tra dữ liệu thẻ cũ còn nguyên sau nâng cấp.

## Kết quả trước khi bàn giao ZIP

Trên Linux với Node 24.24.0 và Chromium headless, bản OpenQuiz 483bd78 đã qua lint, 193 kiểm thử trong 27 file, build và 6 nhóm kiểm thử trình duyệt (journey, mobile, persistence, modes, flows, share). Mobile dùng 5 cấu hình giả lập. Cả hai bộ TSV đều giữ đúng 8/8 thẻ và nghĩa sau khi tải lại, thẻ lật được. Đã thử giải nén sạch, cài lại bằng cache npm, build và chạy lại test mẫu.

Build có cảnh báo kích thước gói JavaScript chính khoảng 609 kB sau thu nhỏ. jsdom có cảnh báo scrollTo. Đây là mốc đối chiếu, chưa xác minh Windows và tệp .cmd. Chạy lại SK-002 trên máy chủ dự án trước khi sửa giao diện.
