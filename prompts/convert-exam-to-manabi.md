# Prompt mẫu: Chuyển đổi Đề thi có sẵn sang JSON Manabi v1

Sao chép prompt dưới đây và dán kèm đề thi gốc (văn bản/PDF/ảnh) vào ChatGPT, Claude hoặc Gemini:

```text
Hãy chuyển đổi nguyên văn ngân hàng đề thi tôi cung cấp bên dưới sang định dạng JSON Manabi Question Bank Schema v1.

QUY TẮC BẢO TOÀN BẮT BUỘC:
1. BẢO TOÀN NGUYÊN VĂN nội dung câu hỏi, số liệu, công thức, chữ tiếng Việt/Anh/Nhật và thứ tự câu (`originalIndex` từ 1 đến N) cũng như thứ tự phương án gốc.
2. KHÔNG tự sửa câu chữ học thuật, KHÔNG tự thay đổi số liệu, KHÔNG tự xóa câu trùng lặp.
3. KHÔNG tự bịa đáp án. Nếu đề gốc không có đáp án cho một câu nào đó, đặt `"correctOptionIds": []` và liệt kê rõ các câu thiếu đáp án ở cuối (hoặc ghi chú trong `explanation`).
4. Dùng `"type": "single_choice"` cho câu 1 đáp án, `"multiple_choice"` cho câu nhiều đáp án, `"true_false"` cho câu Đúng/Sai.
5. Dùng ID phương án ổn định `opt-0`, `opt-1`, `opt-2`, `opt-3`...; đặt `"lockOptionOrder": true` nếu câu có phương án kiểu "Cả A và B" hoặc "Tất cả các phương án trên".
6. Giữ công thức toán ở dạng KaTeX (`$...$` hoặc `$$...$$`, escape `\\` trong JSON).
7. Kiểm tra schema trước khi bàn giao: JSON hợp lệ, không trùng `id`, mọi `correctOptionIds` nằm trong `options`, không có phương án rỗng.

Trả về JSON theo chuẩn `manabi-question-bank` (`schemaVersion: 1`).

[DÁN NỘI DUNG ĐỀ THI GỐC TẠI ĐÂY]
```
