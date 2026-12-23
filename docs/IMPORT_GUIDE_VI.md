# Hướng dẫn Nhập Ngân hàng Đề vào Manabi

Tài liệu hướng dẫn nhập câu hỏi trắc nghiệm từ **JSON**, **CSV**, **TSV** hoặc dùng **ChatGPT / Claude / Gemini** để chuyển đổi đề thi sang định dạng Manabi.

## 1. Cách nhập nhanh (3 bước)

1. Mở **Thư viện** → chọn **Nhập ngân hàng đề** (hoặc truy cập `/banks/import`).
2. Chọn tệp `.json`, `.csv`, `.tsv` từ máy, kéo thả vào khung, hoặc dán trực tiếp nội dung vào ô nhập.
3. Bấm **Kiểm tra & Xem trước** → kiểm tra số câu hợp lệ, lỗi và cảnh báo → bấm **Lưu ngân hàng**.

## 2. Các định dạng được hỗ trợ

- **JSON chuẩn Manabi v1 (`manabi-question-bank`):** khuyến nghị cho đề có nhiều đáp án (`multiple_choice`), đúng/sai (`true_false`), lời giải, chương, thẻ tag và công thức toán KaTeX. Xem chi tiết tại [QUESTION_SCHEMA.md](QUESTION_SCHEMA.md) và tệp mẫu `samples/question-bank-v1.json`.
- **JSON `exam.json` cũ (`version: 1`):** tự động chuyển đổi (`options: string[]`, `answer` bắt đầu từ `0`).
- **CSV / TSV:** hỗ trợ RFC-4180 (UTF-8 BOM, dấu phẩy trong ngoặc kép `"..."`, xuống dòng trong ô, `""` để escape ngoặc kép). Xem `samples/question-bank-v1.csv` và `samples/question-bank-v1.tsv`.

## 3. Công thức toán (KaTeX)

- Công thức trong dòng: `$P(A \mid B) = \frac{P(B \mid A)P(A)}{P(B)}$` hoặc `\(...\)`.
- Công thức riêng dòng: `$$\sum_{i=1}^{n} x_i$$` hoặc `\[...\]`.
- Ký hiệu tiền tệ: viết `\$100` để không bị hiểu nhầm là công thức.
- Công thức lỗi cú pháp sẽ hiển thị lại dạng văn bản gốc, không làm sập ứng dụng.

## 4. Câu chưa có đáp án & Câu khóa thứ tự phương án

- **Chưa có đáp án (`correctOptionIds: []`):** Manabi báo cảnh báo màu vàng, vẫn lưu câu hỏi để bạn bổ sung sau, nhưng **không đưa vào chấm điểm** khi luyện tập hay thi thử.
- **Khóa thứ tự phương án:** câu có phương án như `"Cả A và B"`, `"Tất cả các phương án trên"` sẽ tự động được khóa thứ tự khi bật tính năng đảo phương án.

## 5. Dùng AI (ChatGPT, Claude, Gemini) tạo đề chuẩn

Sử dụng các prompt mẫu có sẵn trong thư mục `prompts/`:
- `prompts/generate-question-bank.md` — tạo ngân hàng câu hỏi mới từ giáo trình/slide.
- `prompts/convert-exam-to-manabi.md` — chuyển đổi đề thi PDF/Word/ảnh có sẵn sang JSON Manabi.
- `prompts/generate-flashcards.md` — tạo bộ thẻ từ vựng TSV chuẩn cho Manabi.
