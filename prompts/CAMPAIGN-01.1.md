# CAMPAIGN 01.1: kiểm tra độc lập mã nguồn, dữ liệu và độ tin cậy khi thi

- **Nhánh:** `feat/mnb-003-004-question-bank-exam`
- **Mốc bắt đầu:** `fd035cf` (bản Campaign 01 đầu tiên). **Mốc được kiểm tra lại:** `350cb8e` (sau 01.1-R1, 01.2 và Closeout)
- **Mục tiêu:** không mặc định mã có sẵn là đúng hay sai; tìm lỗi thật bằng bằng chứng, sửa lỗi Critical, High, Medium trong phạm vi, viết test chống tái phát, rồi khuyến nghị có nên merge hay không.
- **Giới hạn:** chỉ commit cục bộ. Không push, merge, deploy, không đổi lịch sử Git, không dùng dữ liệu thật, không thêm tính năng ngoài phạm vi.

## Diễn biến

1. Đợt đầu trên `fd035cf`: sáu lượt kiểm tra chỉ đọc (database, sao lưu, chấm điểm, phiên thi, nhập liệu, giao diện) cộng thử nâng cấp và quay lui database trên Chrome thật. Phần sửa của đợt này được 01.1-R1 tiếp nhận và commit.
2. Đợt cuối trên `350cb8e`: đọc lại toàn bộ mã đã thay đổi, viết test mô tả hành vi đúng cho từng nghi vấn và chạy trước khi sửa. Sau đó kiểm tra giao diện trên bản production ở bốn cỡ màn hình. Kết quả: 18 lỗi còn sót (11 Medium, 7 Low), dù 330/330 test cũ đều đạt.
3. Sửa 18 lỗi đó, chạy lại toàn bộ kiểm tra. Kết quả nằm trong [STATUS.md](../STATUS.md).
