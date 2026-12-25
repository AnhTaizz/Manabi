# Quyết định dự án

Thêm mục mới ở cuối. Khi thay đổi một quyết định, ghi mục mới và dẫn lại mục cũ.

| # | Ngày | Quyết định | Lý do |
|---|---|---|---|
| D-01 | 2026-12-23 | Tên chính thức là Manabi, thay cho StudyKit. Mã nhiệm vụ đổi từ SK sang MNB. | Chốt tên trước khi công khai repo. Giữ prompts/SK-002.md để truy vết. |
| D-02 | 2026-12-23 | Phát triển trực tiếp trên mã OpenQuiz trong app/, không fork và không dùng submodule. | Một repo, một lịch sử. Nguồn gốc đối chiếu qua upstream.json và commit khởi tạo. |
| D-03 | 2026-12-23 | Giữ tên database `openquiz` và tên OpenQuiz trong giao diện ở MNB-001. | Tránh mất dữ liệu học và tránh trộn việc đổi nhận diện vào bước xác minh baseline. |
| D-04 | 2026-12-23 | Chưa làm backend, đăng nhập, AI, đồng bộ. | Ưu tiên có sản phẩm học được hằng ngày trước. |
| D-05 | 2026-12-23 | Hai kiểm thử điểm số so với `toLocaleString()` thay vì chuỗi en-US ghi cứng. | Ứng dụng định dạng số theo ngôn ngữ hệ thống, máy tiếng Việt hiển thị 5.300 thay vì 5,300. |
| D-06 | 2026-12-23 | Commit dùng email noreply của GitHub, đặt trong cấu hình Git của riêng repo. | Repo công khai, tránh lộ email cá nhân. |
| D-07 | 2026-12-23 | Giao diện dùng tên Manabi và chỉ có tiếng Việt. Vẫn giữ database `openquiz`, các định dạng `openquiz-library`, `openquiz-set` và khóa bản ghi. Thay phần giao diện của D-03. | Bộ thẻ, tiến độ và tệp sao lưu cũ dùng tiếp được, không cần bước chuyển dữ liệu. |
| D-08 | 2026-12-23 | Mọi chuỗi giao diện nằm trong `app/src/i18n/vi.ts`, không dùng thư viện i18n. | Chỉ có một ngôn ngữ. TypeScript đã báo khi thiếu khóa. |
| D-09 | 2026-12-23 | Dùng phông Be Vietnam Pro đóng gói sẵn, thay Poppins. Chữ Nhật dùng phông của hệ điều hành. | Poppins không có chữ tiếng Việt. Phông Nhật đóng gói sẽ nặng thêm nhiều MB. |
| D-10 | 2026-12-23 | Địa chỉ `/` mở thẳng trang học, bỏ trang giới thiệu. `/home` chuyển về `/`. | Ứng dụng cá nhân, phiên học ngắn, không cần thuyết phục người dùng. |
| D-11 | 2026-12-23 | “Đã thuộc” chỉ tính câu trả lời đúng. “Đã nhớ” khi lật thẻ được đếm riêng. | Không đổi luật chấm và xếp lịch ở mốc này. Người học vẫn thấy cả hai con số. |
| D-12 | 2026-12-23 | Thẻ thiếu một mặt được lưu nhưng không đưa vào các chế độ học và không tính vào tiến độ. | Trước đó chúng tạo thẻ trắng và phương án trống. |
| D-13 | 2026-12-23 | Bản nháp và bài kiểm tra đang làm nằm trong sessionStorage, vị trí thẻ đang học nằm trong localStorage. | Đây là trạng thái tạm của một trình duyệt, không thuộc thư viện và không vào tệp sao lưu. |
| D-14 | 2026-12-23 | Tách riêng `QuestionBank` / `Question` khỏi `StudySet` / `Term`, dùng chung `folders` và tìm kiếm Thư viện. | Ngân hàng đề thi cần lưu nguyên phương án, đáp án cố định, nhiều đáp án và lời giải; không ép thành flashcard. |
| D-15 | 2026-12-23 | Nâng cấp Dexie lên phiên bản 2 trên cùng database `openquiz`, thêm 5 bảng cho Question Bank và Exam Engine. | Bảo toàn 100% flashcard, tiến độ, thư mục và cài đặt từ MNB-001/002/002.1 mà không cần di chuyển thủ công. |
| D-16 | 2026-12-23 | Lưu phiên luyện tập/thi thử (`examSessions`) trong IndexedDB kèm snapshot câu hỏi, `deadlineAt` tuyệt đối, `revision` đa tab và nộp bài idempotent. | Khôi phục được sau đóng trình duyệt/offline, đồng hồ chính xác khi tab nền bị giảm nhịp, sửa ngân hàng không làm sai đề đang làm và tránh ghi trùng kết quả. |
| D-17 | 2026-12-23 | Tự động khóa thứ tự phương án khi phát hiện tham chiếu vị trí (“Cả A và B”, “Tất cả các phương án trên”) hoặc `lockOptionOrder: true`. | Tránh đảo phương án mù quáng làm sai ý nghĩa đề gốc. |
| D-18 | 2026-12-23 | Đóng gói KaTeX cục bộ (`trust: false`), không dùng CDN. | Hỗ trợ công thức toán offline và an toàn XSS với dữ liệu nhập từ bên ngoài. |
| D-19 | 2026-12-23 | Đổi tên tệp tự động sao lưu thư mục từ `openquiz-backup.json` sang `manabi-backup.json`. | Bảo vệ bản sao lưu v2 có chứa ngân hàng đề khỏi bị bản `main` cũ ghi đè bằng bản chỉ có flashcard. |
| D-20 | 2026-12-23 | Hiển thị màn hình `DatabaseProblem` khi nâng cấp DB bị `blocked` hoặc `failed`, không xóa/hạ cấp DB. | Giữ an toàn tuyệt đối dữ liệu cục bộ và hướng dẫn người dùng đóng tab cũ hoặc thử lại. |
| D-21 | 2026-12-23 | Khôi phục bản sao lưu theo nguyên tắc không phá hủy (không mở lại phiên thi đã nộp, không ghi đè revision mới hơn). | Tránh mất bài thi vừa nộp hoặc bị nhân bản lịch sử khi khôi phục tệp sao lưu cũ hơn. |
| D-22 | 2026-12-23 | Tuần tự hóa autosave bài thi qua `useSessionSaver` (`waitForIdle` trước khi nộp). | Loại bỏ race condition nhảy ngược câu hỏi và tự xung đột revision khi bấm chọn đáp án rồi nộp ngay. |
| D-23 | 2026-12-25 | Câu từng sai chỉ rời danh sách "cần ôn" sau 2 lần đúng liên tiếp. Bỏ trống không tính. Số lần đúng liên tiếp lưu ở trường không bắt buộc `correctStreak` của `questionProgress`, không tăng phiên bản database. | Một lần đúng có thể do đoán. Dữ liệu và bản sao lưu cũ dùng tiếp được: thiếu trường này thì xét theo lần trả lời gần nhất. |
| D-24 | 2026-12-25 | Chương hoặc môn có dưới 5 câu trả lời ghi "chưa đủ dữ liệu", không xếp hạng yếu mạnh. | Tỷ lệ đúng tính trên vài câu dễ gây hiểu sai. |
| D-25 | 2026-12-25 | Chấm câu tự viết theo ngôn ngữ: tiếng Việt tính cả dấu (từ một âm tiết sai dấu là sai, đáp án dài hơn chỉ được nhắc khi bật bỏ qua lỗi gõ), tiếng Nhật không bỏ qua lỗi nào, ngôn ngữ khác giữ như cũ. “hòa” và “hoà” là một. | Trong tiếng Việt và tiếng Nhật, sai một dấu hay một kana thường thành từ khác. |
| D-26 | 2026-12-25 | Thêm trường không bắt buộc `reading` vào thẻ, không tăng phiên bản database. Kana trong ô này được tính là đáp án đúng cho kanji; phiên âm tiếng Anh thì không. Liên kết chia sẻ để cách đọc ở khóa riêng `r`. | Dữ liệu cũ và liên kết cũ dùng tiếp được; bản cũ vẫn mở được liên kết mới, chỉ thiếu cách đọc. |
| D-27 | 2026-12-25 | Ôn ngắt quãng bằng các mốc cố định 1, 3, 7, 14, 30, 60, 120 ngày. Thẻ chỉ tiến một mốc khi đến hạn và tự nhớ được; sai thì hẹn ngày mai và đi lại từ đầu; ôn trễ mà vẫn nhớ thì hẹn ít nhất bằng số ngày đã nghỉ. Chưa dùng FSRS. | Nghiên cứu ủng hộ giãn cách và tự nhớ lại, không cho thấy khoảng tăng dần hơn khoảng đều; chọn tăng dần để bớt lượt ôn. Mốc cố định dễ hiểu và kiểm tra được bằng tay. Mỗi thẻ giữ nhật ký ngắn để sau này đổi thuật toán. |
| D-28 | 2026-12-25 | Chỉ câu tự viết và nút “Đã nhớ” khi lật thẻ đẩy lịch của thẻ. Chọn phương án, nối cặp thì không, nhưng sai vẫn kéo lịch về. Nghe và viết, Gravity chỉ tạo lịch cho thẻ mới. Câu hỏi trong ngân hàng đề thì chọn đúng được đẩy lịch. | Nhận ra đáp án dễ hơn tự nhớ. Nghe và viết hay Gravity có thể sai vì gõ chậm hoặc sai chính tả. Câu hỏi có phương án cố định không có cách hỏi khác. |
| D-29 | 2026-12-25 | Lịch ôn nằm ở trường không bắt buộc `review` của `progress` và `questionProgress`, tính theo ngày trên máy, không tăng phiên bản database. Dữ liệu cũ được suy lịch từ mức thuộc và lần học gần nhất. | Dữ liệu và bản sao lưu cũ dùng tiếp được, thẻ cũ không cùng đến hạn một ngày. |
| D-30 | 2026-12-25 | “Đã thuộc” giữ cách tính cũ, tách khỏi lịch ôn. Số thẻ mỗi buổi (mặc định 20) là cỡ một buổi, không phải trần mỗi ngày. | Không đổi con số người học đang thấy (D-11). Đặt trần thấp hơn số thẻ đến hạn thì thẻ sẽ dồn lại mãi. |
| D-31 | 2026-12-25 | Hai thẻ có cùng mặt hỏi: gõ đáp án của thẻ nào cũng được tính đúng cho thẻ đang hỏi, và luôn hiện đáp án của thẻ đang hỏi. | Câu hỏi không cho biết đang hỏi thẻ nào. |
