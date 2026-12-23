# Manabi

Manabi (学び, sự học) là ứng dụng học tập cá nhân, local-first. StudyKit là tên tạm trước MNB-001. Đọc README.md, STATUS.md và nhiệm vụ được chỉ định trong prompts/. Làm đúng một đợt mỗi lần. Báo cáo bằng tiếng Việt và phân biệt rõ đã chạy, chưa chạy, lỗi môi trường và lỗi sản phẩm.

- Thư mục gốc là repo Manabi. app/ là mã nguồn OpenQuiz để phát triển trực tiếp, dùng npm tại đó. Giữ app/LICENSE và ghi nguồn khi lấy thêm mã. Mốc gốc nằm ở upstream.json, đừng cập nhật hash chỉ để kiểm tra đạt.
- Ứng dụng một người dùng, ưu tiên điện thoại và laptop. Giữ React, Vite, Dexie cùng lockfile. Chưa cần backend, đăng nhập, AI, đồng bộ, dashboard hay thiết kế lại toàn bộ.
- Phân biệt thẻ từ vựng với câu hỏi có phương án cố định. Giữ thứ tự gốc, liên kết đáp án và lời giải khi đảo. Bảo toàn Unicode và dữ liệu học cũ. Không đổi tên database IndexedDB `openquiz` khi chưa có bước chuyển dữ liệu. Dùng profile trình duyệt tạm cho test.
- Tôn trọng thay đổi sẵn có. Không ghi đè công việc người dùng, không tự push, publish, deploy hoặc tạo remote trừ khi nhiệm vụ cho phép rõ. Repo GitHub ở chế độ công khai: không đưa tài liệu cá nhân, khóa, node_modules hay dist vào Git. Dùng .local/ cho log và ảnh tạm.
- Chuỗi giao diện đặt trong app/src/i18n/vi.ts, không ghi cứng trong component. Test tìm phần tử theo vai trò và tên tiếng Việt.
- Mã nhiệm vụ dùng tiền tố MNB. Lộ trình ở docs/ROADMAP.md, quyết định ở docs/DECISIONS.md. Kiến trúc và đường đi dữ liệu ở docs/ARCHITECTURE.md.
- Khi kết thúc, ghi trạng thái vào STATUS.md, liệt kê file thay đổi, lệnh kiểm tra, kết quả, lỗi còn lại và cách thử ngắn. Không gộp nhiều mốc vào cùng một lượt.
