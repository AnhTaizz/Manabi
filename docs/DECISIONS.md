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
