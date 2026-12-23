# Trạng thái Manabi

**MNB-002.1 đã hoàn tất trên nhánh `feat/mnb-002-manabi-localization`, sẵn sàng để chủ dự án duyệt trước khi merge.** Chưa push, chưa merge, chưa bắt đầu MNB-003. Lộ trình xem [docs/ROADMAP.md](docs/ROADMAP.md).

## MNB-002.1: ổn định UX, hiệu năng dữ liệu lớn và nghiệm thu cuối

Đợt này gồm phần triển khai FIX-01 đến FIX-07 (do Claude Code thực hiện) và phần tiếp quản xác minh, điều tra hiệu năng trang Thống kê, tối ưu truy vấn IndexedDB, review UX độc lập và đóng gói nghiệm thu (do Gemini Neon Orchestrator thực hiện trong MNB-002.1-R1).

- **FIX-01:** Chặn bấm đúp nút Thoát mở nhầm Tạo bộ thẻ ở cả 7 chế độ học (`app/src/lib/repeatClick.ts`, `useExitStudy.ts`, `ModeChrome.tsx`), kiểm chứng chuột và cảm ứng 0/28 lỗi.
- **FIX-02:** Nhấn Back khi mở hộp Nhập dữ liệu sẽ đóng hộp thoại trước; giữ nội dung, tùy chọn và trạng thái hoàn tác theo từng bộ thẻ qua Back/Forward/Escape/tải lại (`ImportModal.tsx`, `EditSet.tsx`, `draft.ts`).
- **FIX-03:** Hoàn tác xóa thẻ trong trình soạn (`EditSet.tsx`, `draft.ts`), khôi phục nguyên vẹn nội dung, vị trí, ID, gắn sao và hỗ trợ xóa nhiều thẻ liên tiếp; đồng thời giữ nguyên xuống dòng cho thẻ nhiều dòng (`Input.tsx`).
- **FIX-04:** Xác định nguyên nhân ảnh MNB-002 hiện `en-US` ở định nghĩa bộ tiếng Nhật (do fixture `.local/mnb002/lib.mjs` và bộ đoán cũ chỉ xem thuật ngữ tiếng Nhật). Bổ sung `app/src/lib/language.ts`, giữ lựa chọn thủ công qua `Draft.chosen`, chỉ gợi ý không tự ghi đè cho bộ cũ, chuẩn hóa mã giọng `ja_JP` → `ja-jp` trong `tts.ts`.
- **FIX-05:** Thu gọn giải thích “Đã thuộc” vào nút thông tin có `aria-expanded`/`aria-controls` (giảm vị trí nút Thẻ ghi nhớ trên 390 px từ 421 px xuống 311 px); hiện thanh “Bài kiểm tra đang làm dở” kèm nút **Làm tiếp** khi trạng thái thực sự khôi phục được (`SetDetail.tsx`, `testSession.ts`).
- **FIX-06:** Bảo toàn vị trí học trong Thẻ ghi nhớ khi bật/tắt Trộn thẻ hoặc bấm **Từ đầu** (hiện nút **Về thẻ N**, tương thích khóa vị trí cũ của MNB-002); bấm **Bổ sung** cuộn và focus thẳng tới trường thiếu đầu tiên (`Flashcards.tsx`, `place.ts`, `EditSet.tsx`).
- **FIX-07:** Tinh chỉnh bố cục cho màn hình thấp và xoay ngang (`320x568`, `390x844`, `844x390`, `683x384`, `390x480`, `844x200`) với biến thể `short:`/`tiny:` (`index.css`, `Modal.tsx`, `ImportModal.tsx`, `FlipCard.tsx`, `Flashcards.tsx`).
- **Hiệu năng 10.005 thẻ & trang Thống kê:** Loại bỏ 2 lần đọc thừa toàn bộ bảng `sets` (`db.sets.toArray()`) khi mở Trang chủ và chuyển trang (`AppShell.tsx` dùng `hasAnySets()`, `BackupBanner.tsx` dùng `getBackupSummary()` qua index `createdAt`), đổi nhóm tiến độ trong `Stats.tsx` từ O(S×P) sang `Map` O(P+M). Kết quả đo trên 100 bộ / 10.005 thẻ / 2.652 tiến độ: Trang chủ **424 ms**, Thư viện 100 bộ **446 ms**, Mở Thống kê **570 ms** (0 long task).

## Kết quả kiểm tra ngày 2026-12-23

Môi trường: Windows 11 Home, Node 24.13.0, npm 11.6.2, Chrome 159 (`CHROMIUM_PATH`), profile trình duyệt tạm.

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run lint` | Đạt (0 cảnh báo, 0 lỗi, 120 tệp) |
| `npm.cmd test -- --maxWorkers=4` | Đạt **251/251** trong **31** tệp (tăng +27 test so với 224 của MNB-002) |
| `npm.cmd run build` | Đạt (`tsc -b && vite build`, 1.29s; JS chính 632,57 kB / gzip 195,63 kB) |
| `node tools/verify.mjs --samples-only` | Đạt (english 8 thẻ, japanese 8 thẻ, exam.json 4 câu) |
| `node tools/browser.mjs journey mobile persistence modes flows share` | Đạt **6/6** nhóm (`mobile` đạt 9/9 cấu hình điện thoại và màn thấp; lần chạy đầu `iPhone 12 landscape` lệch 3 px do animation mở modal, chạy lại đạt sạch) |
| `node tools/sample-browser.mjs` | Đạt **16/16** thẻ sau khi tải lại và lật |
| Tương thích MNB-002 → MNB-002.1 (`compat.mjs`) | Đạt 100%: 2 bộ, 16 thẻ, 1 thư mục, 11 tiến độ, 1 kỷ lục, bản nháp cũ và vị trí cũ đọc nguyên vẹn, sao lưu/khôi phục khớp hoàn toàn |
| Dữ liệu lớn 100 bộ / 10.005 thẻ / 2.652 tiến độ | Đạt, 0 lỗi trang, 0 tràn ngang (1366 & 360), Thống kê median **570 ms** |
| Independent UX Review (AI Design Toolkit, chỉ đọc) | 0 lỗi Critical, 0 lỗi High, 1 Medium (viewport cực thấp giả lập `844×200`), 2 Low |

**Chưa chạy:** điện thoại thật (iOS Safari, Android Chrome với bàn phím ảo và cử chỉ vuốt Back thật), trình đọc màn hình, bộ gõ IME tiếng Việt/Nhật thật.

**Lỗi môi trường:** jsdom cảnh báo cần Node 24.15+; không tải được Chromium của Playwright nên dùng Chrome có sẵn qua `CHROMIUM_PATH`.

**Lỗi sản phẩm còn lại:** không có lỗi mức Critical/High. Các mục Medium/Low và tồn đọng dài hạn nằm ở [docs/ROADMAP.md](docs/ROADMAP.md).

## Cách thử ngắn

1. Mở `http://127.0.0.1:5173` (hoặc nhấp đúp `START-WINDOWS.cmd`).
2. Tạo bộ thẻ mới, mở **Nhập dữ liệu**, dán `samples/japanese.tsv` → kiểm tra tự chọn `Tiếng Nhật` / `Tiếng Việt`; nhấn Back khi đang mở hộp nhập để kiểm tra không mất nội dung.
3. Trong trình soạn, xóa một thẻ rồi bấm **Hoàn tác** ở thanh nổi phía dưới.
4. Vào trang bộ thẻ, bấm biểu tượng thông tin `(i)` cạnh thanh tiến độ để mở/đóng giải thích; làm dở 1 câu **Kiểm tra** rồi quay lại trang bộ thẻ để thấy nút **Làm tiếp**.
5. Vào **Thẻ ghi nhớ**, đi tới thẻ thứ 3, bấm **Từ đầu** rồi bấm **Về thẻ 3** (sau >0,7 giây); thử bấm đúp nút **Thoát**.

## Các mốc trước

- **MNB-002** (`7b42dfe`): Đổi nhận diện Manabi, Việt hóa toàn bộ, phông Be Vietnam Pro, bỏ trang giới thiệu, 224/224 unit test.
- **MNB-001** (`9ca186c`): Khởi tạo repo từ OpenQuiz, xác minh baseline 193/193 unit test và 124/124 file gốc.
