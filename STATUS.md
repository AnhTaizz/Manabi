# Trạng thái Manabi

**MNB-008 (sửa các lỗi nhỏ còn lại) đã xong trên nhánh `feat/mnb-008-small-fixes`, chờ chủ dự án duyệt.** Chưa push. MNB-007 đã merge vào `main` (`68aca4c`, PR #5). MNB-006 đã merge vào `main` (`b345b1b`, PR #4). Chưa deploy. Lộ trình xem [docs/ROADMAP.md](docs/ROADMAP.md).

## MNB-008, ngày 2026-12-25

Yêu cầu đã duyệt ở [prompts/MNB-008.md](prompts/MNB-008.md).

- **Nhập CSV:** nhận dấu phẩy, dấu chấm phẩy, ngoặc kép, ô nhiều dòng và dòng tiêu đề, gồm cả tệp CSV do Manabi xuất ra (dấu sao không được khôi phục).
- **Khối mã:** chỉ lấy phần bên trong và liệt kê các dòng bị bỏ.
- **Romaji:** được nhận làm cách đọc của từ tiếng Nhật. Có cả kana thì giữ kana và báo đã bỏ romaji. Gõ romaji không được tính là đúng.
- **Soạn bộ thẻ lớn:** khi gõ chỉ vẽ lại thẻ đang sửa. Kéo thả, bản nháp và hoàn tác giữ như cũ.
- **Dọn dẹp:** chuỗi của trang nhập ngân hàng đề đã chuyển vào `vi.ts`. Các test hay quá giờ được chờ lâu hơn.

**Dữ liệu:** không đổi cấu trúc, không thêm thư viện, bộ thẻ đã lưu giữ nguyên.

**Độ trễ khi gõ** (trung vị mỗi phím, bản build trên Chrome, laptop của dự án):

| Số thẻ | Trước | Sau |
|---|---|---|
| 50 | 16 ms | 8 ms |
| 200 | 36 ms | 11 ms |
| 600 | 95 ms | 21 ms, phím chậm nhất 49 ms |

**File chính:** `lib/parseImport.ts`, `lib/reading.ts`, `lib/draft.ts`, `components/ImportModal.tsx`, `routes/EditSet.tsx`, `routes/ImportBank.tsx`, `i18n/vi.ts`, `test/setup.ts` (đều trong `app/src/`), `app/vite.config.ts`, cùng `app/e2e/editor.mjs` và các tệp test.

Kết quả trên commit mã `dfdd1a6`:

| Kiểm tra | Kết quả | Chi tiết |
|---|---|---|
| `npx oxlint --deny-warnings`, `npx tsc -b`, `npx vite build` | Đạt | 0 cảnh báo lint |
| `npx vitest run --shard=1/2` và `2/2`, `--maxWorkers=2` | Đạt | 500/500 test, 55 tệp |
| `node tools/browser.mjs` (journey, persistence, modes, flows, share, mobile) | Đạt | 6/6 nhóm, chạy lần lượt |
| `node tools/sample-browser.mjs`, `node tools/verify.mjs --samples-only` | Đạt | |
| `node app/e2e/exam.mjs`, `language.mjs`, `review.mjs` | Đạt | 7/7, 6/6 và 9/9 kịch bản |
| `node app/e2e/editor.mjs` (mới) | Đạt | 8/8 kịch bản, gồm `390` và `844×200` |

**Test cũ đã đổi:** không đổi điều kiện kiểm tra nào, chỉ nới thời gian chờ. Giới hạn mỗi test từ 5 lên 30 giây, chờ phần tử từ 1 lên 5 giây, riêng test khôi phục sao lưu trong `campaign01.closeout.test.tsx` chờ tới 15 giây. Bốn tệp test chậm nhất chạy khi cả 12 nhân CPU đều bận: trước khi nới hỏng 5 test, sau khi nới đạt 30/30.

**Đã gặp khi kiểm tra:** kịch bản romaji mới hỏng một lần do tìm nhầm dòng hướng dẫn đang ẩn, đã sửa kịch bản và chạy lại đạt. Một lượt chạy khi CPU đầy tải không nạp được cả bốn tệp test và chưa rõ nguyên nhân; hai lượt sau không gặp lại.

**Chưa chạy:** iPhone và Android thật, trình đọc màn hình, phóng to 200%.

**Còn lại:** dòng CSV có ô đầu trống thì nghĩa rơi vào ô thuật ngữ và được báo là thiếu một mặt, giống cách dán bảng trước đây. Đồng hồ thi thử vẫn dựa vào giờ máy (D-34).

**Thử nhanh:** trong `app/` chạy `npm.cmd run build` rồi `npm.cmd run preview`. Tạo bộ thẻ, mở "Nhập dữ liệu", dán nội dung một tệp CSV rồi bấm "Chuyển thành thẻ".

## MNB-007, ngày 2026-12-25

Yêu cầu đã duyệt và nghiên cứu tham khảo ở [prompts/MNB-007.md](prompts/MNB-007.md).

- **Lịch ôn cho thẻ:** nhớ đúng khi đến hạn thì hẹn lại sau 1, 3, 7, 14, 30, 60 rồi 120 ngày. Sai thì hẹn ngày mai và đi lại từ đầu. Học dồn trong một buổi không đẩy lịch đi xa.
- **Chỉ tự nhớ mới đẩy lịch:** câu tự viết và nút "Đã nhớ" được tính. Chọn phương án và nối cặp thì không. Nghe và viết, Gravity chỉ tạo lịch cho thẻ mới; Ghép cặp không ghi lịch.
- **Ôn hôm nay:** trang chủ báo số thẻ đến hạn từ mọi bộ. Buổi ôn trộn các bộ, tự viết hoặc lật thẻ, thẻ quên được hỏi lại tới khi đúng. Mỗi buổi 10, 20 hoặc 50 thẻ, xong thì ôn tiếp được.
- **Câu hỏi thi:** cùng các mốc ngày. Trang ngân hàng đề có nút "Ôn N câu đến hạn", luyện tập và thi thử có bộ lọc "Đến hạn ôn". Danh sách "câu sai" giữ luật đúng 2 lần liên tiếp.
- **Hai thẻ cùng mặt hỏi:** gõ đáp án của thẻ nào cũng được tính đúng, và vẫn hiện đáp án của thẻ đang hỏi.

**Dữ liệu:** thêm trường không bắt buộc `review` vào `progress` và `questionProgress`, thêm cài đặt `reviewSize` và `reviewBy`, không tăng phiên bản database. Thẻ và câu đã học từ trước được suy lịch từ lần học gần nhất. Trên Chrome, dữ liệu và tệp sao lưu dùng qua lại được với bản `main`. Nếu quay về bản `main` để học, lịch ôn đã lưu không được cập nhật trong thời gian đó.

**File chính:** `lib/schedule.ts`, `lib/scheduler.ts`, `lib/review.ts`, `lib/grade.ts`, `lib/buildTest.ts`, `lib/examEngine.ts`, `lib/backup.ts`, `store/progress.ts`, `store/review.ts`, `store/examSessions.ts`, `routes/` (`Review`, `Home`, `Settings`, `BankDetail`, `exam/QuestionScope`, các chế độ trong `modes/`), `components/` (`study/WrittenAnswer`, `study/ModeChrome`, `layout/AppShell`), `i18n/vi.ts` (đều trong `app/src/`), cùng `app/e2e/review.mjs` và các tệp test.

Kết quả trên commit mã `4bc6f94`:

| Kiểm tra | Kết quả | Chi tiết |
|---|---|---|
| `npx oxlint --deny-warnings`, `npx tsc -b`, `npx vite build` | Đạt | 0 cảnh báo lint |
| `npx vitest run --shard=1/2` và `2/2`, `--maxWorkers=2` | Đạt | 485/485 test, 55 tệp; không đổi assertion cũ nào |
| `node tools/browser.mjs` (journey, persistence, modes, flows, share, mobile) | Đạt | 6/6 nhóm, chạy lần lượt |
| `node tools/sample-browser.mjs`, `node tools/verify.mjs --samples-only` | Đạt | |
| `node app/e2e/exam.mjs`, `node app/e2e/language.mjs` | Đạt | 7/7 và 6/6 kịch bản |
| `node app/e2e/review.mjs` (mới) | Đạt | 9/9 kịch bản, dời ngày trong trình duyệt |
| Dữ liệu và sao lưu qua lại với bản `main` trên Chrome | Đạt | |

**Đã gặp khi kiểm tra:** hai lỗi trong buổi ôn, đã sửa và có test: một lần lưu hỏng làm các câu sau không được lưu, và đổi cách ôn ngay sau khi trả lời sai làm thẻ không còn bị tính là quên.

**Chưa chạy:** iPhone và Android thật, trình đọc màn hình, phóng to 200%. Việc dùng qua nhiều ngày mới được thử bằng cách dời ngày trong trình duyệt.

**Giới hạn:** các mốc ngày là lựa chọn hợp lý dựa trên nghiên cứu, không phải con số tối ưu cho từng người. Mới tham khảo tóm tắt các bài nghiên cứu, chưa đọc toàn văn.

**Thử nhanh:** trong `app/` chạy `npm.cmd run build` rồi `npm.cmd run preview`. Bộ thẻ đã học trước hôm nay sẽ hiện ở "Ôn hôm nay" trên trang chủ. Bộ thẻ mới thì học hôm nay, ngày mai mở lại.

## MNB-006, ngày 2026-12-25

Yêu cầu đã duyệt ở [prompts/MNB-006.md](prompts/MNB-006.md).

- **Chấm tiếng Việt:** dấu được tính. "ma" cho "má", "nghỉ" cho "nghĩ" là sai; "trường hoc" cho "trường học" chỉ được nhắc khi bật bỏ qua lỗi gõ. "hòa" và "hoà" được coi là một; "toàn" không còn được tính đúng cho "an toàn".
- **Chấm tiếng Nhật:** không bỏ qua lỗi kana; hiểu （）, 【】, 「、」 và chữ toàn khổ. Tiếng Anh giữ như cũ.
- **Cách đọc:** ô không bắt buộc cho mỗi thẻ, nhập được từ bảng ba cột, hiện sau khi trả lời hoặc lật thẻ, tìm kiếm được, có trong sao lưu, chia sẻ, JSON và CSV. Gõ kana được tính đúng cho kanji; Nghe và viết có lựa chọn "Phải viết đúng kanji".
- **Phương án không trùng:** Học và Kiểm tra không còn đưa ra hai phương án giống nhau hoặc cùng đúng. Ghép cặp và câu nối cặp nhận một trong hai thẻ giống chữ.
- **Giọng đọc:** báo khi máy không có giọng của ngôn ngữ thuật ngữ; thẻ tiếng Nhật có cách đọc thì đọc theo kana.
- **Việc tồn đọng:** trang bộ thẻ báo khi còn nội dung soạn dở; cảnh báo nhập dữ liệu luôn trong tầm nhìn ở `844×200`.

**Dữ liệu:** thêm trường không bắt buộc `reading` và cài đặt `kanjiOnly`, không tăng phiên bản database. Đã thử qua lại với bản `main` trên Chrome: mở dữ liệu cũ, khôi phục tệp cũ, quay về bản `main` đều được. Riêng bản `main` khi khôi phục tệp sao lưu mới sẽ bỏ mất cách đọc.

**Test cũ đã đổi:** một assertion trong `parseImport.test.ts`. Bảng có cột kana trước đây bị dồn vào định nghĩa ("がっこう · Trường học"), giờ kana vào ô cách đọc. Cách dồn cũ vẫn giữ và vẫn có test cho các cột khác.

**File chính:** `lib/grade.ts`, `lib/reading.ts`, `lib/buildTest.ts`, `lib/parseImport.ts`, `lib/tts.ts`, `lib/backup.ts`, `lib/shareLink.ts`, `lib/exportSet.ts`, `lib/testSession.ts`, `store/sets.ts`, `components/study/` (`Reading`, `WrittenAnswer`), `components/ui/Modal.tsx`, `components/ImportModal.tsx`, `hooks/useNoVoice.ts`, `routes/` (`EditSet`, `SetDetail`, `SharedSet`, các chế độ trong `modes/`), `i18n/vi.ts` (đều trong `app/src/`), cùng `app/e2e/language.mjs` và các tệp test.

Kết quả trên commit mã `1bdde37`:

| Kiểm tra | Kết quả | Chi tiết |
|---|---|---|
| `npx oxlint --deny-warnings`, `npx tsc -b`, `npx vite build` | Đạt | 0 cảnh báo lint |
| `npx vitest run --shard=1/2` và `2/2`, `--maxWorkers=2` | Đạt | 432/432 test, 52 tệp |
| `node tools/browser.mjs` (journey, persistence, modes, flows, share, mobile) | Đạt | 6/6 nhóm, chạy lần lượt |
| `node tools/sample-browser.mjs`, `node tools/verify.mjs --samples-only` | Đạt | |
| `node app/e2e/exam.mjs` | Đạt | 7/7 kịch bản |
| `node app/e2e/language.mjs` (mới) | Đạt | 6/6 kịch bản |
| Dữ liệu và sao lưu qua lại với bản `main` trên Chrome | Đạt | Chạy trước commit `1bdde37`, commit này chỉ đổi bố cục hộp thoại |

**Đã gặp khi kiểm tra:** nhóm `mobile` hỏng một lần vì cảnh báo ghim cố định che ô nhập ở `844×200`; đã sửa ở `1bdde37` và chạy lại toàn bộ. Một lượt test đơn vị trước đó có bốn test quá giờ khi máy chạy song song build và Chrome; chạy riêng thì đạt.

**Chưa chạy:** iPhone và Android thật, bàn phím tiếng Nhật thật, giọng đọc thật (test dùng giọng giả lập), trình đọc màn hình, phóng to 200%.

**Còn lại (Low):** đã sửa cả hai. Hai thẻ cùng thuật ngữ khác nghĩa ở MNB-007, cột romaji ở MNB-008.

**Thử nhanh:** trong `app/` chạy `npm.cmd run build` rồi `npm.cmd run preview`. Tạo bộ thẻ, dán bảng ba cột (ví dụ 学校, がっこう, Trường học), vào Luyện viết, đổi "Trả lời bằng" sang Thuật ngữ rồi gõ がっこう.

## MNB-005, ngày 2026-12-25

Yêu cầu đã duyệt ở [prompts/MNB-005.md](prompts/MNB-005.md).

- **Danh sách cần ôn:** câu từng sai chỉ rời danh sách sau 2 lần đúng liên tiếp; sai lại thì đếm lại; bỏ trống không tính. Trang ngân hàng đề có nút "Ôn N câu sai".
- **Lọc kết hợp:** luyện tập và thi thử chọn được phạm vi hoặc chương cùng với trạng thái (chưa làm, cần ôn, đánh dấu), hiện ngay số câu phù hợp.
- **Thống kê:** theo chương ở trang ngân hàng đề, theo môn ở trang Thống kê. Dưới 5 câu trả lời thì ghi "chưa đủ dữ liệu" và không xếp hạng.
- **Bài kiểm tra từ bộ thẻ:** nút "Làm lại N câu sai" (gồm cả câu bỏ trống); báo khi bài làm dở bị bỏ do bộ thẻ đã thay đổi.
- **Việc nhỏ:** phần trăm dùng dấu phẩy; các ô chọn còn dưới 16 px trên điện thoại đã sửa; chuỗi của các màn hình luyện tập, thi thử, kết quả và ngân hàng đề đã chuyển vào `vi.ts`.
- **Lỗi tìm thấy khi kiểm tra, đã sửa:** tên chương, tên môn hoặc tiêu đề dài không có dấu cách làm trang xem trước khi nhập và Thư viện rộng hơn màn hình 390 px. Ở trang xem trước, nút "Lưu ngân hàng" vì vậy không bấm được.

**Dữ liệu:** thêm trường không bắt buộc `correctStreak` vào `questionProgress`, không tăng phiên bản database. Trên Chrome, dữ liệu và tệp sao lưu tạo bằng bản `main` mở và khôi phục được ở bản mới, và bản `main` vẫn mở được dữ liệu sau khi dùng bản mới.

**File chính:** `lib/review.ts`, `lib/bankStats.ts`, `lib/examEngine.ts`, `lib/backup.ts`, `lib/buildTest.ts`, `lib/testSession.ts`, `lib/format.ts`, `store/examSessions.ts`, `routes/exam/` (`QuestionScope`, `Practice`, `MockExam`, `ExamResult`), `routes/` (`BankDetail`, `Stats`, `ImportBank`, `Library`, `Home`, `modes/Test`), `components/TopicProgress.tsx`, `components/ui/Input.tsx`, `i18n/vi.ts` (đều trong `app/src/`), cùng `app/e2e/exam.mjs` và các tệp test.

Kết quả trên commit mã `42fcba6`:

| Kiểm tra | Kết quả | Chi tiết |
|---|---|---|
| `npx oxlint --deny-warnings`, `npx tsc -b`, `npx vite build` | Đạt | 0 cảnh báo lint |
| `npx vitest run --shard=1/2` và `2/2`, `--maxWorkers=2` | Đạt | 370/370 test, 49 tệp |
| `node tools/browser.mjs` (journey, persistence, modes, flows, share, mobile) | Đạt | 6/6 nhóm, chạy lần lượt |
| `node tools/sample-browser.mjs`, `node tools/verify.mjs --samples-only` | Đạt | |
| `node app/e2e/exam.mjs` | Đạt | 7/7 kịch bản; kịch bản mới kiểm tra số thống kê, bộ lọc, quy tắc 2 lần đúng, tràn ngang và cỡ chữ ô nhập ở 390 px |
| Dữ liệu và sao lưu cũ trên Chrome | Đạt | Nâng cấp, khôi phục, quay lui |

**Chưa chạy:** iPhone và Android thật, trình đọc màn hình, phóng to 200%.

**Môi trường:** một lượt chạy cả bộ với 4 tiến trình bị dừng giữa chừng khi máy còn khoảng 1 GB RAM; một lượt khác có test `Match` quá hạn 5 giây, chạy riêng đạt 7/7. Vì vậy bộ test được chia đôi, mỗi phần 2 tiến trình.

**Còn lại (Low):** đồng hồ thi dựa vào giờ của máy; F5 đúng khoảnh khắc bấm có thể mất đáp án đó; trang nhập ngân hàng đề (`ImportBank.tsx`) còn chuỗi ghi cứng.

**Thử nhanh:** trong `app/` chạy `npm.cmd run build` rồi `npm.cmd run preview`. Nhập `samples/question-bank-v1.json`, thi thử và cố ý sai vài câu, về trang ngân hàng đề bấm "Ôn N câu sai" hai lượt liền, trả lời đúng hết: danh sách sẽ trống.

## Campaign 01.1: kiểm tra độc lập lần cuối, ngày 2026-12-25

Mốc kiểm tra là `350cb8e` (sau Closeout). Tại mốc đó 330/330 unit test đều đạt, nhưng vẫn còn 18 lỗi: 0 Critical, 0 High, 11 Medium, 7 Low. Cả 18 đã sửa. 15 lỗi có test hoặc phép đo hỏng trước khi sửa; 3 lỗi Low (đánh dấu *) chỉ xác nhận bằng cách đọc mã.

**Phiên thi và luyện tập** (`useSessionSaver.ts`, `Practice.tsx`, `MockExam.tsx`, `Input.tsx`, `examEngine.ts`)

- Medium: rời màn hình khi lần lưu trước chưa xong thì mất thao tác cuối. Chỉ tái hiện được khi IndexedDB ghi chậm.
- Medium: hết giờ đúng lúc lần nộp tay gặp xung đột thì bài không tự nộp nữa cho đến khi tải lại trang.
- Medium: phím tắt luyện tập vẫn chọn đáp án phía sau hộp thoại đang mở.
- Medium: sau "Làm lại câu sai", bấm "Làm phiên mới" luôn báo không có câu hợp lệ.
- Medium: luyện tập nộp lỗi mà không báo gì.
- Medium: ô "Từ câu / Đến câu" tự đổi số trong lúc đang gõ.
- Medium: phương án đang chọn chỉ thể hiện bằng màu, trình đọc màn hình không biết.
- Low: thi thử không nói có câu bị bỏ ra; nộp tay lỗi lại báo "Hết giờ"; câu đã bỏ chọn vẫn tính là đã làm*; tạo phiên làm lại bị lỗi mà không báo*.

**Ngân hàng đề và nhập liệu** (`BankDetail.tsx`, `ImportBank.tsx`)

- Medium: câu hỏi mới tự đặt đáp án đúng là A; đáp án trỏ vào ô trống thì bị bỏ âm thầm.
- Medium: chọn lại đúng tệp vừa sửa thì không có gì xảy ra.
- Medium: trên điện thoại, nút "Lưu ngân hàng" nằm dưới thanh điều hướng, bấm vào sẽ sang "Thống kê".
- Low: lịch sử chỉ mở được 5 lượt gần nhất; ô dán dữ liệu làm iPhone tự phóng to; đặt lại tiến độ xong vẫn hiện "Đang làm dở"*.

**Công thức** (`MathText.tsx`, `index.css`)

- Medium: phân số và ma trận dài làm trang ngân hàng và trang xem trước rộng hơn màn hình điện thoại khoảng 165–212 px. Giờ chúng cuộn ngang trong dòng của mình.

**Test:** `audit.test.tsx` (12 test mới); `exam.mjs` so điểm chính xác thay vì khớp một phần ("0 / 10" từng khớp cả "10 / 10") và thêm một kịch bản 390 px; hai test trong `campaign01.closeout.test.tsx` từng hỏng vì quá 5 giây khi máy bận nên có hạn riêng 20 giây, assertion giữ nguyên.

Kết quả trên commit mã `457965b`:

| Kiểm tra | Kết quả | Chi tiết |
|---|---|---|
| `npm.cmd run lint` | Đạt | 0 cảnh báo |
| `npm.cmd test -- --maxWorkers=4` | Đạt | 342/342 test, 46 tệp |
| `npm.cmd run build` (chạy riêng `tsc -b` và `vite build`) | Đạt | |
| `node tools/verify.mjs --samples-only` | Đạt | 8, 8 thẻ và 4 câu |
| `node tools/browser.mjs journey persistence modes flows share` | Đạt | |
| `node tools/browser.mjs mobile` | Đạt khi chạy riêng | 2 lần liên tiếp đạt. Trước đó 2 lần hỏng: một lần quá 30 giây khi mở trang, một lần tiến trình trang của Chrome bị sập |
| `node tools/sample-browser.mjs` | Đạt | 16/16 thẻ |
| `node app/e2e/exam.mjs` | Đạt | 6/6 kịch bản |
| Nâng cấp và quay lui database trên Chrome | Đạt | DB-01 đến DB-06 |
| Phiên thi trên Chrome (F5, hai tab, hết giờ, chấm đề đã đảo) | Đạt | |

**Chưa chạy:** iPhone và Android thật, trình đọc màn hình, phóng to 200%.

**Môi trường:** Chrome trên máy này thỉnh thoảng sập hoặc treo khi chạy kiểm tra (gặp cả ở `350cb8e`), chưa rõ nguyên nhân.

**Còn lại (Low) lúc đó:** xem mục MNB-005 ở trên.

**Quay lui về `main`:** `main` mở và ghi được database v2, thẻ từ vựng giữ nguyên. Tuy vậy `main` không thấy ngân hàng đề: tệp sao lưu xuất từ `main` không có ngân hàng, và "xóa toàn bộ" ở `main` không xóa ngân hàng. Hãy xuất bản sao lưu ở bản mới trước khi quay lui.

**Thử nhanh:** trong `app/` chạy `npm.cmd run build` rồi `npm.cmd run preview`. Nhập `samples/question-bank-v1.json`, thi thử, tải lại trang giữa chừng, nộp bài, rồi "Làm lại câu sai".

## Campaign 01 Closeout (CLOSE-01, CLOSE-02, CLOSE-03)

- **CLOSE-01 (`examSessions.ts`, `Practice.tsx`):** Thay nhánh merge lọc `answered()` bằng `mergeSessionAnswers()` thống nhất cho cả `replace` và `merge`, giữ nguyên đáp án bỏ chọn có chủ đích (`[]`) cùng `answerTimestamps` tương ứng, đồng thời bảo toàn tuyệt đối quy tắc deadline R02 (bỏ chọn sau deadline bị từ chối) và tương thích phiên cũ chưa có `answerTimestamps`.
- **CLOSE-02 (`backup.ts`, `Settings.tsx`):** Tái sử dụng chung `computeRestoreImpact()` trong `inspectBackup()` cho cả luồng khôi phục đầy đủ và khôi phục một phần; khi người dùng chọn `"Chỉ khôi phục phần hợp lệ"`, hiển thị modal xác nhận tác động ghi đè (ngân hàng hỏng giữ nguyên, ngân hàng/bộ thẻ hợp lệ bị thay thế & cảnh báo bản cũ hơn), hủy không sửa DB, xác nhận mới chạy transaction nguyên tử.
- **CLOSE-03 (`app/e2e/exam.mjs`, raw UTF-8 logs):** Thay bộ chọn `.first()`/`.last()` bằng bộ chọn ngữ nghĩa theo vùng hiển thị (`aside`, `header`) và chạy trọn bộ **14/14** kiểm thử hồi quy tuần tự ngay lượt đầu trên commit mã nguồn cuối (`c555607`), lưu đầy đủ 14 tệp raw log UTF-8 kèm `TEST_RUNS.json`.

## Kết quả kiểm tra của Closeout ngày 2026-12-24 (Commit mã nguồn `c555607`)

| Kiểm tra | Kết quả | Exit Code | Chi tiết |
|---|---|---:|---|
| `npm.cmd run lint` | **PASS** | 0 | 0 cảnh báo, 0 lỗi (150 tệp) |
| `npx.cmd tsc -b --noEmit` | **PASS** | 0 | 0 lỗi |
| `npm.cmd test -- --maxWorkers=4` | **PASS** | 0 | **330/330** trong **45** tệp (+6 test mới CLOSE-01/CLOSE-02) |
| `npm.cmd run build` | **PASS** | 0 | `tsc -b && vite build` |
| `node tools/verify.mjs --samples-only` | **PASS** | 0 | english 8, japanese 8, exam 4 |
| `node tools/browser.mjs` (6 nhóm tuần tự) | **PASS** | 0 | `journey`, `mobile`, `persistence`, `modes`, `flows`, `share` (6/6 PASS ngay lượt đầu) |
| `node tools/sample-browser.mjs` | **PASS** | 0 | 16/16 thẻ |
| `node app/e2e/exam.mjs` | **PASS** | 0 | 5/5 kịch bản |
| DB Migration Chrome thực tế (DB-01..DB-06) | **PASS** | 0 | 6/6 kịch bản |

**Chưa chạy:** thiết bị di động thật (iOS Safari, Android Chrome), trình đọc màn hình (NVDA/VoiceOver), zoom 200% thủ công.
