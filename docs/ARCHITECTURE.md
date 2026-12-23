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

1. Người dùng dán văn bản vào `components/ImportModal.tsx`, `lib/parseImport.ts` tách thành cặp thuật ngữ và định nghĩa.
2. `routes/EditSet.tsx` giữ bản nháp, `store/sets.ts` lưu cả bộ thẻ vào IndexedDB qua Dexie (`lib/db.ts`).
3. Các chế độ học đọc bộ thẻ, ghi tiến độ vào bảng `progress` theo khóa `[setId+termId]` và điểm cao vào `modeStats`.
4. Chế độ Test gọi `lib/buildTest.ts` để sinh câu hỏi. Phương án sai lấy ngẫu nhiên từ các thẻ khác trong bộ.
5. Câu trả lời viết được chấm bởi `lib/grade.ts`, dùng chung cho mọi chế độ.

Database tên `openquiz`, phiên bản 1, gồm các bảng `sets`, `folders`, `progress`, `modeStats`, `settings`. Đổi tên database sẽ làm dữ liệu cũ biến mất khỏi ứng dụng nếu không có bước chuyển.

## Giới hạn cần biết

- Mô hình hiện chỉ có thẻ hai mặt (`Term`). Chưa có câu hỏi với phương án cố định, đáp án và lời giải. Đây là phần việc của MNB-003.
- `lib/buildTest.ts` không loại phương án trùng chữ khi hai thẻ có cùng nghĩa. Bộ dưới bốn thẻ không sinh được câu trắc nghiệm và chuyển sang dạng khác.
- `lib/grade.ts` bỏ dấu Latin trước khi so sánh, nên “ma” được chấm đúng cho “má” kể cả khi tắt dung sai lỗi gõ. Dấu tiếng Nhật như “か” và “が” vẫn được phân biệt.
