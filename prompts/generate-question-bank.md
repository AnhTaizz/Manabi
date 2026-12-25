# Prompt mẫu: Tạo Ngân hàng Câu hỏi chuẩn Manabi (JSON v1)

Sao chép prompt dưới đây và dán cùng tài liệu học tập của bạn vào ChatGPT, Claude hoặc Gemini:

```text
Hãy đóng vai chuyên gia biên soạn câu hỏi ôn thi đại học. Dựa trên tài liệu tôi cung cấp bên dưới, hãy tạo một tệp JSON ngân hàng câu hỏi đúng chuẩn Manabi Question Bank Schema v1.

QUY TẮC BẮT BUỘC:
1. Chỉ xuất duy nhất một khối JSON hợp lệ (không giải thích thừa bên ngoài).
2. Bám sát nội dung học thuật trong tài liệu, không bịa đặt số liệu hoặc kiến thức sai lệch.
3. Không tự bịa đáp án nếu tài liệu không đủ cơ sở; nếu chưa xác định được đáp án, để `"correctOptionIds": []` và ghi chú trong `"explanation"`.
4. Giữ nguyên Unicode (tiếng Việt, tiếng Anh, tiếng Nhật) và định dạng công thức toán bằng KaTeX (`$...$` inline, `$$...$$` block; trong JSON nhớ escape dấu gạch chéo ngược thành `\\`).
5. Dùng ID phương án ổn định (`opt-0`, `opt-1`, `opt-2`, `opt-3`), không dùng chữ A/B/C/D làm ID.
6. Nếu câu hỏi có phương án tham chiếu vị trí ("Cả A và B", "Tất cả các phương án trên"), đặt `"lockOptionOrder": true`.
7. Kiểm tra lại toàn bộ JSON trước khi trả về: không trùng `id` câu hỏi, không trùng `id` phương án, `single_choice` và `true_false` chỉ có đúng 1 phần tử trong `correctOptionIds`, mọi ID trong `correctOptionIds` phải tồn tại trong `options`.

CẤU TRÚC JSON BẮT BUỘC:
{
  "format": "manabi-question-bank",
  "schemaVersion": 1,
  "title": "<Tên ngân hàng đề>",
  "description": "<Mô tả ngắn>",
  "subject": "<Tên môn học>",
  "tags": ["<tag1>", "<tag2>"],
  "questions": [
    {
      "id": "q1",
      "originalIndex": 1,
      "type": "single_choice",
      "prompt": "<Nội dung câu hỏi>",
      "options": [
        { "id": "opt-0", "content": "<Phương án 1>" },
        { "id": "opt-1", "content": "<Phương án 2>" },
        { "id": "opt-2", "content": "<Phương án 3>" },
        { "id": "opt-3", "content": "<Phương án 4>" }
      ],
      "correctOptionIds": ["opt-1"],
      "explanation": "<Giải thích ngắn gọn tại sao đúng>",
      "chapter": "<Tên chương>",
      "difficulty": "easy | medium | hard",
      "lockOptionOrder": false
    }
  ]
}

[DÁN TÀI LIỆU HOẶC YÊU CẦU CHỦ ĐỀ CỦA BẠN TẠI ĐÂY]
```
