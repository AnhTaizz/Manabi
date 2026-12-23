# Manabi Question Bank Schema v1 (`manabi-question-bank`)

Tài liệu đặc tả định dạng dữ liệu Ngân hàng câu hỏi cho Manabi (MNB-003 / MNB-004). Dùng trực tiếp cho ChatGPT, Claude, Gemini hoặc người dùng tạo/chuyển đổi đề thi.

## 1. Cấu trúc JSON chuẩn (Schema v1)

```json
{
  "format": "manabi-question-bank",
  "schemaVersion": 1,
  "id": "data-eng-01",
  "title": "Ôn tập Data Engineering & Xác suất",
  "description": "Ngân hàng câu hỏi mẫu gồm 1 đáp án, nhiều đáp án, đúng/sai và công thức KaTeX.",
  "subject": "Khoa học dữ liệu",
  "tags": ["SQL", "Xác suất", "Tiếng Nhật"],
  "questions": [
    {
      "id": "q1",
      "originalIndex": 1,
      "type": "single_choice",
      "prompt": "Trong SQL, mệnh đề nào lọc nhóm sau khi tổng hợp?",
      "options": [
        { "id": "opt-0", "content": "WHERE" },
        { "id": "opt-1", "content": "HAVING" },
        { "id": "opt-2", "content": "ORDER BY" },
        { "id": "opt-3", "content": "FROM" }
      ],
      "correctOptionIds": ["opt-1"],
      "explanation": "HAVING lọc nhóm sau GROUP BY; WHERE lọc từng dòng trước khi nhóm.",
      "chapter": "Chương 1: SQL",
      "difficulty": "easy",
      "tags": ["sql"],
      "source": "Giáo trình CSDL",
      "lockOptionOrder": false
    }
  ]
}
```

## 2. Quy tắc bắt buộc

- **`schemaVersion`**: bắt buộc là `1`.
- **`questions[].id`**: duy nhất trong cùng một ngân hàng đề. Không được trùng.
- **`questions[].originalIndex`**: số nguyên dương bắt đầu từ `1`, giữ đúng thứ tự đề gốc.
- **`questions[].type`**: một trong ba giá trị:
  - `single_choice`: chọn 1 đáp án đúng (`correctOptionIds.length === 1`).
  - `multiple_choice`: chọn nhiều đáp án đúng (`correctOptionIds.length >= 1`). Chấm đúng khi chọn khớp hoàn toàn tập đáp án đúng (thiếu hoặc thừa đều tính sai).
  - `true_false`: Đúng / Sai (`options.length >= 2`, `correctOptionIds.length === 1`).
- **`options[].id`**: định danh ổn định nội bộ (ví dụ `opt-0`, `opt-1`, `opt-2`, `opt-3`), **không dùng chữ cái vị trí A/B/C/D làm định danh** để đảo phương án không làm sai đáp án.
- **`correctOptionIds`**: mảng ID phương án đúng. Nếu câu hỏi chưa xác định được đáp án, để `[]` — Manabi sẽ cảnh báo rõ và không đưa câu đó vào chấm điểm (không tự bịa đáp án, không âm thầm xóa câu).
- **`lockOptionOrder`**: đặt `true` cho câu có phương án tham chiếu vị trí như `"Cả A và B"`, `"Tất cả các phương án trên"`. Manabi cũng tự nhận diện các cụm từ này để khóa đảo thứ tự.
- **Công thức toán (KaTeX):** dùng `$...$` hoặc `\(...\)` cho công thức inline, `$$...$$` hoặc `\[...\]` cho công thức block. Dùng `\$` cho ký hiệu tiền tệ.
- **Unicode & nhiều dòng:** giữ nguyên tiếng Việt, tiếng Anh, tiếng Nhật và ký tự xuống dòng `\n`.

## 3. Tương thích định dạng `samples/exam.json` cũ

Manabi tự động nhận diện và chuyển đổi định dạng `version: 1` với `options: string[]` và `answer: number` (chỉ số bắt đầu từ `0`). Chỉ số ngoài phạm vi hoặc ID trùng sẽ bị từ chối khi kiểm tra.

## 4. Định dạng CSV / TSV

Hỗ trợ RFC-4180 (UTF-8 BOM, CRLF/LF, dấu phẩy trong ngoặc kép `"..."`, xuống dòng trong ô, `""` để escape ngoặc kép).

Các cột hỗ trợ (header không phân biệt hoa thường):
- `id` (tùy chọn, tự sinh `q1`, `q2`... nếu bỏ trống)
- `type` (`single_choice`, `multiple_choice`, `true_false`; mặc định `single_choice`)
- `prompt` (bắt buộc)
- `option_a`, `option_b`, `option_c`, `option_d` (có thể thêm `option_e`, `option_f`)
- `correct` (chữ cái `A`/`B`/`C`/`D` hoặc nhiều đáp án `A;C` / `A,C`, hoặc chỉ số 0-based `0`/`1`, hoặc `opt-0`)
- `explanation`, `chapter`, `difficulty`, `tags` (ngăn cách bằng `;`), `source`, `lock_order` (`true`/`false`)
