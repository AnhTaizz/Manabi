# Prompt mẫu: Tạo Bộ thẻ Từ vựng (Flashcards TSV) cho Manabi

Sao chép prompt dưới đây vào ChatGPT, Claude hoặc Gemini để tạo danh sách dán trực tiếp vào hộp **Nhập dữ liệu** của Manabi:

```text
Hãy tạo danh sách thẻ học từ vựng theo định dạng TSV (mỗi dòng 1 thẻ, cột 1 là Thuật ngữ, cột 2 là Định nghĩa, cột 3 là Cách đọc nếu có, ngăn cách bởi đúng 1 ký tự Tab).

QUY TẮC:
1. Chỉ xuất khối văn bản TSV thuần, không đánh số thứ tự, không dùng bảng Markdown, không thêm lời mở đầu/kết thúc.
2. Giữ nguyên Unicode tiếng Việt, tiếng Anh và tiếng Nhật (Kanji/Kana).
3. Không để trống thuật ngữ hoặc định nghĩa.
4. Định nghĩa ngắn gọn, chính xác, không tự bịa nghĩa.
5. Cách đọc của từ tiếng Nhật viết toàn bộ bằng kana. Phiên âm tiếng Anh viết giữa hai dấu gạch chéo, ví dụ /skuːl/. Bỏ cột này nếu không chắc.

[NHẬP CHỦ ĐỀ HOẶC DANH SÁCH TỪ VỰNG TẠI ĐÂY]
```
