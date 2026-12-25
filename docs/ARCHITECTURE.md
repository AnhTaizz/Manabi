# Kiến trúc Manabi

Tài liệu này mô tả repo và đường đi dữ liệu. Chi tiết bên trong ứng dụng (chế độ học, giao diện, PWA) xem [app/ARCHITECTURE.md](../app/ARCHITECTURE.md) của OpenQuiz.

## Cấu trúc repo

| Đường dẫn | Vai trò |
|---|---|
| app/ | Ứng dụng React, TypeScript, Vite, Tailwind, Zustand, Dexie, PWA |
| tools/ | Kiểm tra nguồn gốc và chạy kiểm thử trình duyệt trên Windows |
| samples/ | Hai bộ thẻ TSV và một đề JSON tự tạo |
| prompts/ | Đề bài từng mốc |
| upstream.json | Hash 124 file gốc của OpenQuiz |

## Đường đi dữ liệu

1. Người dùng dán văn bản vào `components/ImportModal.tsx`, `lib/parseImport.ts` tách thành cặp thuật ngữ và định nghĩa. `tidyPaste` đổi bảng Markdown, danh sách đánh số, CSV và khối mã sang dạng cột khi người dùng chọn, kèm danh sách dòng bị bỏ.
2. `routes/EditSet.tsx` giữ bản nháp (`lib/draft.ts`). Mỗi hàng tự theo dõi thẻ của nó nên khi gõ chỉ thẻ đó được vẽ lại; danh sách chỉ vẽ lại khi thêm, xóa hoặc đổi thứ tự. Khi lưu, `store/sets.ts` lưu cả bộ thẻ vào IndexedDB qua Dexie (`lib/db.ts`).
3. Các chế độ học đọc bộ thẻ qua `hooks/useStudySet.ts`, nơi thẻ thiếu một mặt bị loại ra, rồi ghi tiến độ vào bảng `progress` theo khóa `[setId+termId]` và điểm cao vào `modeStats`.
4. Chế độ Test gọi `lib/buildTest.ts` để sinh câu hỏi. Phương án sai lấy ngẫu nhiên từ các thẻ khác trong bộ.
5. Câu trả lời viết được chấm bởi `lib/grade.ts`, dùng chung cho mọi chế độ.
6. `store/activity.ts` gộp bộ thẻ, tiến độ và lần học gần nhất cho trang chủ và thư viện.

Database tên `openquiz`, phiên bản 2 (nâng cấp tương thích ngược từ phiên bản 1), gồm:
- Bảng Flashcards (v1): `sets`, `folders`, `progress`, `modeStats`, `settings`.
- Bảng Question Bank & Exam Engine (v2): `questionBanks`, `questions` (khóa `[bankId+id]`), `examSessions`, `examAttempts`, `questionProgress` (khóa `[bankId+questionId]`).
- Lịch ôn ngắt quãng: luật nằm trong `lib/schedule.ts` (hàm thuần, tính theo ngày trên máy), lưu ở trường không bắt buộc `review` của `progress` và `questionProgress`. `store/progress.ts` và `store/examSessions.ts` cập nhật khi ghi kết quả; `store/review.ts` gom thẻ đến hạn từ mọi bộ cho trang chủ và trang `/review`.
- Danh sách cần ôn tính trong `lib/review.ts`, thống kê theo chương và môn trong `lib/bankStats.ts`. Cả hai tính lại từ `questionProgress` mỗi lần mở trang, không lưu bảng riêng.

Đổi tên database sẽ làm dữ liệu cũ biến mất khỏi ứng dụng nếu không có bước chuyển. Bản sao lưu `openquiz-library` (v2) chứa cả Flashcard lẫn Question Bank và vẫn khôi phục được tệp v1 cũ.

Trạng thái tạm nằm ngoài database và không có trong tệp sao lưu:

| Khóa | Nơi lưu | Nội dung |
|---|---|---|
| `manabi-draft:<id>` | sessionStorage | Bộ thẻ đang soạn, chưa lưu |
| `manabi-test:<id>` | sessionStorage | Bài kiểm tra đang làm, bị bỏ khi thẻ trong bộ thay đổi |
| `manabi-place:<id>` | localStorage | Thẻ đang học trong Thẻ ghi nhớ |

## Giao diện

- Chuỗi hiển thị nằm trong `app/src/i18n/vi.ts`. Component đọc từ `t`, không ghi cứng chữ.
- Màu, phông và kích thước chung nằm trong `app/src/index.css` và `app/src/fonts.css`. Phông Be Vietnam Pro đi kèm ứng dụng.
- Tìm kiếm bỏ dấu tiếng Việt qua `lib/search.ts` nhưng vẫn phân biệt “か” và “が”.

## Giới hạn cần biết

- Thẻ có hai mặt và một ô `reading` không bắt buộc (`Term`). Cách đọc thuộc về mặt tiếng Nhật, nếu không có thì thuộc thuật ngữ (`lib/reading.ts`).
- Bộ dưới bốn thẻ không sinh được câu trắc nghiệm và chuyển sang dạng khác. Phương án trùng chữ, hoặc cũng là đáp án đúng, bị loại nên một câu có thể có dưới bốn phương án.
- `lib/grade.ts` chấm theo ngôn ngữ của đáp án: tiếng Việt tính cả dấu, tiếng Nhật không bỏ qua lỗi kana, các ngôn ngữ khác vẫn bỏ dấu Latin. Bộ thẻ đặt sai ngôn ngữ thì xét theo chữ trong đáp án.
- Khi dán ba cột, cột thứ hai hoặc thứ ba được nhận là cách đọc nếu phần lớn là kana hoặc phiên âm. Romaji được nhận khi bảng có từ hai dòng, thuật ngữ là tiếng Nhật và cột đó không có ô trống; nếu không thì nằm trong định nghĩa.
