# Zalo Kết Bạn

Ứng dụng Electron chạy trên máy tính, dùng để gửi lời mời kết bạn Zalo tự động theo một danh
sách số điện thoại, chia đều cho nhiều nick, rồi chăm sóc khách sau khi họ đồng ý kết bạn.

## Chạy ứng dụng

```bash
npm install
npm start          # mở ứng dụng
npm run dev        # mở kèm DevTools
npm run build      # đóng gói bản cài đặt cho Windows
```

Yêu cầu Node.js 18 trở lên. Không cần trình biên dịch C++ vì cơ sở dữ liệu dùng bản SQLite
biên dịch sang WebAssembly.

## Quy trình một số điện thoại đi qua

| Bước | Trạng thái | Việc hệ thống làm |
|------|------------|-------------------|
| 1 | `pending` | Tra số điện thoại trên Zalo để lấy tài khoản tương ứng. Không có Zalo thì chuyển sang `no_zalo` và tạo cảnh báo. |
| 2 | `invited` | Gửi lời mời kết bạn kèm lời nhắn, giãn cách ngẫu nhiên giữa hai lần gửi. |
| 3 | `accepted` | Khách bấm đồng ý. Phát hiện qua sự kiện thời gian thực, đồng thời có vòng kiểm tra định kỳ dự phòng. |
| 4 | `messaged` | Gửi tin nhắn kèm ảnh hoặc video sau khoảng chờ đã đặt. |
| 4b | `direct_sent` | Quá số ngày chờ mà khách chưa đồng ý: thu hồi lời mời rồi nhắn thẳng. |
| — | `failed` | Thử lại hết số lần cho phép vẫn lỗi, ghi cảnh báo để người dùng xử lý tay. |

Nếu khách đã là bạn từ trước, hệ thống bỏ qua bước gửi lời mời và chuyển thẳng sang bước 4.

## Chạy thử trước khi chạy hàng loạt

Trang **Chạy thử** cho phép thử nguyên luồng trên một số điện thoại thật rồi xem kết quả từng
bước, kèm thời gian mỗi bước và gợi ý xử lý khi lỗi:

1. Kiểm tra nick Zalo đang kết nối.
2. Tra số điện thoại trên Zalo, hiện tên và ID tìm được.
3. Đọc trạng thái kết bạn hiện tại (chưa quen, đang chờ đồng ý, hay đã là bạn).
4. Gửi lời mời kết bạn thật, rồi hỏi lại Zalo để xác nhận lời mời đã đi.
5. Gửi tin nhắn thử kèm ảnh hoặc video.
6. Thu hồi lời mời để trả về trạng thái ban đầu.

Ba bước có tác động thật (mời, nhắn, thu hồi) là các công tắc bật/tắt riêng, và luôn có một bước
xác nhận nêu rõ việc sắp làm trước khi chạy. Tắt hết thì lần thử chỉ tra cứu và đọc trạng thái,
không gửi gì. Ô **Lấy nội dung từ chiến dịch** nạp sẵn kịch bản của một chiến dịch có thật, nên
bạn thử đúng nội dung sẽ gửi cho khách. Tin nhắn thử cũng được lưu vào hộp **Hội thoại**.

Nên thử bằng số điện thoại của chính bạn hoặc đồng nghiệp để không làm phiền khách hàng.

## Cách chống khoá nick

- **Phân bổ nhiều nick.** Số điện thoại mới được giao cho nick đang giữ ít mục tiêu nhất, nên
  tải luôn cân bằng kể cả khi thêm nick giữa chừng.
- **Giãn cách ngẫu nhiên.** Sau mỗi thao tác, nick nghỉ một khoảng ngẫu nhiên trong phạm vi
  bạn đặt (mặc định 30–90 giây).
- **Hạn mức ngày.** Mỗi nick chỉ gửi tối đa một số lời mời nhất định mỗi ngày, tự đặt lại lúc
  sang ngày mới.
- **Khung giờ chạy.** Ngoài khung giờ đã đặt, bộ lập lịch đứng yên.
- **Tự lùi khi lỗi.** Gửi lỗi thì chờ rồi thử lại, mỗi lần sau chờ gấp đôi lần trước. Riêng lỗi
  bị Zalo giới hạn thì cho cả nick nghỉ 45 phút và hiện cảnh báo.

## Cấu trúc mã nguồn

```
src/main/                 tiến trình chính (Node)
  index.js                khởi động ứng dụng, cửa sổ, vòng đời
  db.js                   lược đồ SQLite và các hàm truy vấn
  ipc.js                  toàn bộ handler mà giao diện gọi tới
  import.js               đọc Excel, chuẩn hoá số điện thoại
  logger.js               nhật ký và cảnh báo
  zalo/client.js          đăng nhập QR, giữ phiên, lắng nghe tin nhắn
  engine/scheduler.js     vòng lặp phân bổ, giãn cách, thử lại
src/renderer/             giao diện (HTML + CSS + JavaScript thuần)
  index.html              khung trang
  styles.css              hệ thống thiết kế
  js/ui.js                tiện ích dùng chung: icon, modal, toast, định dạng
  js/app.js               thanh điều hướng và định tuyến
  js/pages/*.js           từng trang một tệp
```

Giao diện không dùng framework và không cần bước build, nên sửa file rồi mở lại ứng dụng là thấy
thay đổi ngay.

## Cập nhật phần mềm

Ứng dụng đã cài trên máy tự kiểm tra bản mới lúc khởi động và sáu giờ một lần. Khi có bản mới,
một thanh thông báo hiện ngay phía trên cửa sổ với nút tải về; tải xong thì bấm
**Cài đặt & khởi động lại** là xong. Trang **Cài đặt** cũng có nút kiểm tra thủ công.

Phía người phát hành, quy trình chỉ gồm hai bước:

```bash
# 1. Tăng số phiên bản trong package.json, ví dụ 0.1.0 -> 0.1.1
# 2. Đẩy lên nhánh main
git add -A && git commit -m "feat: mo ta thay doi" && git push
```

GitHub Actions sẽ tự đóng gói bản cài Windows và phát hành thành một GitHub Release mang tên
`v<phiên bản>`. Mọi máy đã cài sẽ thấy thông báo cập nhật sau đó.

Lưu ý quan trọng: **phải tăng số phiên bản trong `package.json`**, vì ứng dụng so sánh phiên bản
để biết có bản mới hay không. Đẩy code mà giữ nguyên số phiên bản thì máy người dùng không báo gì.

Muốn đóng gói thủ công trên máy mình, chạy `npm run build`; bản cài nằm trong thư mục `dist/`.

## Dữ liệu lưu ở đâu

Toàn bộ dữ liệu nằm trong một tệp SQLite tại thư mục dữ liệu ứng dụng, xem đường dẫn chính xác ở
trang **Cài đặt**. Tệp này chứa phiên đăng nhập Zalo nên cần giữ kín; sao lưu thư mục đó là sao
lưu toàn bộ tài khoản, danh sách và lịch sử tin nhắn.

## Nhập danh sách số điện thoại

Hỗ trợ file `.xlsx` và dán trực tiếp. Khi đọc Excel, ứng dụng tự tìm cột có tiêu đề dạng
"SĐT", "Số điện thoại", "Phone"; nếu file không có tiêu đề thì lấy cột đầu tiên. Các cột tên và
ghi chú cũng được nhận tự động. Số được chuẩn hoá về dạng `0xxxxxxxxx`, chấp nhận cả `+84`, `84`
và các dấu phân cách như khoảng trắng hoặc dấu chấm.

## Hội thoại

Mọi tin nhắn hệ thống gửi đi và mọi tin khách trả lời đều được lưu lại. Trang **Hội thoại** hiển
thị danh sách cuộc trò chuyện kèm số tin chưa đọc, nội dung đầy đủ hai chiều, và ô soạn tin để
bạn nhắn lại cho khách kèm ảnh hoặc video. Phím tắt gửi nhanh là `Ctrl + Enter`.

## Giới hạn và rủi ro

Ứng dụng dùng thư viện `zca-js`, là API Zalo không chính thức dựa trên việc mô phỏng Zalo Web.
Zalo không cho phép tự động hoá tài khoản cá nhân, nên tài khoản có thể bị hạn chế hoặc khoá.
Hãy đặt hạn mức thấp, giãn cách rộng, viết nội dung tự nhiên, và chỉ liên hệ những người đã đồng
ý nhận thông tin từ bạn.

Một điểm cần biết: việc nhắn tin cho người chưa kết bạn phụ thuộc vào cài đặt riêng tư của từng
người nhận. Khi Zalo từ chối, hệ thống thử lại theo lịch rồi ghi cảnh báo thay vì âm thầm bỏ qua.
