# Lộ trình Manabi

Mỗi đợt làm một mốc. Các mốc sau MNB-001 là dự kiến và có thể đổi theo trải nghiệm học thật. Trạng thái hiện tại xem [STATUS.md](../STATUS.md).

| Mốc | Mục tiêu | Mã cũ |
|---|---|---|
| MNB-001 | Khởi tạo repository, xác minh baseline và GitHub | SK-002 |
| MNB-002 | Đánh giá trải nghiệm hiện tại, đổi nhận diện Manabi, Việt hóa và làm gọn thao tác học (đã merge `main`) | SK-003 |
| MNB-003 | Thiết kế dữ liệu Question và Flashcard, nhập ngân hàng đề JSON/CSV/TSV (đã merge `main`) | SK-004 |
| MNB-004 | Luyện trắc nghiệm đề gốc, thi thử, đồng hồ, autosave, phục hồi phiên, làm lại câu sai, KaTeX (đã merge `main`) | SK-004 |
| MNB-005 | Danh sách câu cần ôn, lọc kết hợp, thống kê theo chương và môn (đã merge `main`) | SK-005 |
| MNB-006 | Chấm theo ngôn ngữ, ô cách đọc, phương án không trùng, báo thiếu giọng đọc (xong ở nhánh `feat/mnb-006-english-japanese`, chờ chủ dự án duyệt) | |
| MNB-007 | Ôn tập ngắt quãng, cải thiện theo quá trình sử dụng thực tế | |

## Điều kiện nghiệm thu đã biết

- **MNB-003:** samples/exam.json dùng chỉ số đáp án bắt đầu từ 0. Từ chối chỉ số ngoài phạm vi và ID trùng trước khi lưu. Thẻ và tiến độ cũ còn nguyên sau khi nâng cấp dữ liệu.
- **MNB-004:** với samples/exam.json, trả lời đúng cả bốn câu đạt 4/4, chọn toàn A đạt 1/4.
- **MNB-006:** chấm chính tả nghiêm ngặt phân biệt được “ma” và “má”, “が” và “か”, “学校” và “がっこう”.

## Việc tồn đọng

| Việc | Ghi chú | Mốc dự kiến |
|---|---|---|
| CSV có ngoặc kép và dấu khối mã khi nhập thẻ | Danh sách và bảng Markdown đã nhận được | MNB-003 |
| Nhập dữ liệu trên điện thoại nằm ngang với bàn phím ảo thật | Mới thử bằng khung nhìn `844×200`: cảnh báo và nút nhập đều trong tầm nhìn | Khi có điện thoại để thử |
| Hai thẻ cùng thuật ngữ, khác nghĩa: gõ nghĩa của thẻ kia vẫn bị tính sai | Câu hỏi không cho biết đang hỏi thẻ nào | MNB-007 |
| Đánh dấu “Đã nhớ” không tính vào “Đã thuộc” | Giao diện đã giải thích trong nút thông tin. Đổi cách tính là đổi luật chấm | MNB-007 |
| Độ trễ nhập liệu khi soạn bộ thẻ rất lớn (600 thẻ) | `EditSet` render toàn bộ danh sách thẻ trong `Reorder.Group` | Khi tối ưu trình soạn |
| Ca Gravity có thể quá giờ khi máy tải nặng | Chạy với `--maxWorkers=4` | Khi sửa Gravity |
| Node 24.13 thấp hơn mức jsdom yêu cầu | Cần Node 24.15 trở lên, chủ dự án tự quyết định cập nhật | |

## Ngoài phạm vi hiện tại

Backend, đăng nhập, AI API, đồng bộ Google Drive, LaTeX, RAG, microservices.
