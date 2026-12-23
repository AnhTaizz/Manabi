# Lộ trình Manabi

Mỗi đợt làm một mốc. Các mốc sau MNB-001 là dự kiến và có thể đổi theo trải nghiệm học thật. Trạng thái hiện tại xem [STATUS.md](../STATUS.md).

| Mốc | Mục tiêu | Mã cũ |
|---|---|---|
| MNB-001 | Khởi tạo repository, xác minh baseline và GitHub | SK-002 |
| MNB-002 | Đánh giá trải nghiệm hiện tại, đổi nhận diện Manabi và Việt hóa | SK-003 |
| MNB-003 | Thiết kế dữ liệu Question và Flashcard, nhập ngân hàng đề JSON | SK-004 |
| MNB-004 | Luyện trắc nghiệm đề gốc, giữ nguyên phương án, đáp án và lời giải | SK-004 |
| MNB-005 | Luyện câu sai, chọn phạm vi, autosave, phục hồi phiên và thi thử | SK-005 |
| MNB-006 | Hoàn thiện học tiếng Anh và tiếng Nhật | |
| MNB-007 | Ôn tập ngắt quãng, cải thiện theo quá trình sử dụng thực tế | |

## Điều kiện nghiệm thu đã biết

- **MNB-003:** samples/exam.json dùng chỉ số đáp án bắt đầu từ 0. Từ chối chỉ số ngoài phạm vi và ID trùng trước khi lưu. Thẻ và tiến độ cũ còn nguyên sau khi nâng cấp dữ liệu.
- **MNB-004:** với samples/exam.json, trả lời đúng cả bốn câu đạt 4/4, chọn toàn A đạt 1/4.
- **MNB-006:** chấm chính tả nghiêm ngặt phân biệt được “ma” và “má”, “が” và “か”, “学校” và “がっこう”.

## Ngoài phạm vi hiện tại

Backend, đăng nhập, AI API, đồng bộ Google Drive, LaTeX, RAG, microservices.
