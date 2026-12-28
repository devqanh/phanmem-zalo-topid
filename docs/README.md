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
| 3b | `invited` | Quá số ngày ở **Thu hồi lời mời sau** mà khách chưa đồng ý: huỷ lời mời để nhường chỗ cho số khác. Số này vẫn chờ đến bước 4b. |
| 4b | `direct_sent` | Quá số ngày chờ mà khách chưa đồng ý: thu hồi lời mời rồi nhắn thẳng. |
| — | `failed` | Thử lại hết số lần cho phép vẫn lỗi, ghi cảnh báo để người dùng xử lý tay. |

Nếu khách đã là bạn từ trước, hệ thống bỏ qua bước gửi lời mời và chuyển thẳng sang bước 4.

## Chạy thử trước khi chạy hàng loạt

Trang **Chạy thử** kiểm tra nguyên kịch bản của một chiến dịch trên một số điện thoại thật, rồi
cho bấm chạy chiến dịch ngay nếu kết quả tốt. Chọn chiến dịch, chọn nick, nhập một số để thử;
nội dung và tệp đính kèm lấy nguyên văn từ chiến dịch, không phải nhập lại.

Các bước chạy và kết quả hiện theo thời gian thực, kèm thời gian mỗi bước và gợi ý xử lý khi lỗi:

1. Kiểm tra kịch bản: thiếu nội dung hay mất tệp ảnh/video trên máy đều bị chặn ngay từ đây.
2. Kiểm tra nick Zalo đang kết nối.
3. Tra số điện thoại trên Zalo, hiện tên và ID tìm được.
4. Đọc trạng thái kết bạn hiện tại (chưa quen, đang chờ đồng ý, hay đã là bạn).
5. Gửi lời mời kết bạn bằng đúng lời nhắn của chiến dịch, rồi hỏi lại Zalo để xác nhận đã đi.
6. Gửi thử tin nhắn của chiến dịch, chọn tin sau khi kết bạn hoặc tin nhắn thẳng.
7. Thu hồi lời mời để trả về trạng thái ban đầu.

Ba bước có tác động thật (mời, nhắn, thu hồi) là các công tắc riêng và luôn có bước xác nhận nêu
rõ việc sắp làm. Tắt hết thì lần thử chỉ kiểm tra kịch bản, tra số và đọc trạng thái, không gửi gì.
Khi mọi bước đều tốt, nút **Bắt đầu chạy chiến dịch** hiện ngay trong phần kết quả. Trang chi tiết
chiến dịch cũng có nút **Chạy thử** dẫn thẳng sang đây.

Tin nhắn thử được lưu vào hộp **Hội thoại**. Nên thử bằng số của chính bạn hoặc đồng nghiệp.

## Sửa chiến dịch khi đang chạy

Bộ lập lịch đọc lại cấu hình chiến dịch ở mỗi nhịp mười giây, nên mọi thay đổi có hiệu lực ngay
từ lượt gửi tiếp theo, không cần dừng rồi chạy lại. Cụ thể:

| Thay đổi khi đang chạy | Hiệu lực |
|---|---|
| Sửa lời nhắn kèm lời mời | Lượt gửi tiếp theo dùng nội dung mới |
| Sửa tin nhắn sau khi kết bạn, đổi ảnh hoặc video | Lượt gửi tiếp theo dùng nội dung mới |
| Thêm số điện thoại | Được chia cho các nick và gửi ngay |
| Bật hoặc tắt một nick | Có hiệu lực ngay, số chưa gửi được chia lại |
| Đổi số ngày chờ | Áp dụng cho cả những số đã mời từ trước |
| Đổi giãn cách, hạn mức, khung giờ | Có hiệu lực ngay |
| Bấm tạm dừng | Ngừng ngay trong nhịp kế tiếp |

Hai điểm cần nhớ:

Nội dung chỉ có hiệu lực **sau khi bấm Lưu cấu hình**. Khi có thay đổi chưa lưu, nút đổi màu và
hiện dòng chữ "Có thay đổi chưa lưu" để khỏi quên. Riêng các công tắc chọn nick thì lưu ngay khi
bấm, không cần bấm Lưu.

Giảm **số ngày chờ** sẽ làm hàng loạt số đã mời từ trước lập tức đến hạn nhắn thẳng. Nếu không
muốn gửi dồn, hãy giảm từ từ.

Thêm số vào một chiến dịch **đã chạy xong** thì chiến dịch tự chuyển về tạm dừng và phần mềm nhắc
bấm Chạy chiến dịch. Phần mềm không tự gửi lại, vì gửi tin cho khách là việc phải do bạn quyết định.

## Chọn nick cho từng chiến dịch

Mỗi chiến dịch có một danh sách nick riêng, đặt ở thẻ **Nick chạy chiến dịch này** trong trang
chi tiết. Chỉ những nick được bật mới nhận số điện thoại của chiến dịch đó, nên bạn chia được
nick này chạy nhóm khách A, nick kia chạy nhóm khách B. Chiến dịch tạo mới mặc định dùng mọi nick
đang bật; nick thêm vào sau không tự tham gia chiến dịch cũ, phải bật tay. Ngoại lệ duy nhất là
chiến dịch đang không có nick nào: nick mới đăng nhập sẽ tự vào, vì chiến dịch rỗng thì không chạy
được nên thêm vào chỉ có lợi.

Khi bỏ một nick khỏi chiến dịch, những số **chưa gửi lời mời** của nick đó được trả về và chia
lại cho các nick còn lại. Những số **đã gửi lời mời hoặc đã kết bạn thì vẫn do chính nick cũ chăm
tiếp**, không chuyển sang nick khác. Lý do: lời mời kết bạn thuộc về đúng tài khoản đã gửi nó, nếu
để nick khác nhắn tiếp thì tin nhắn sẽ đến từ một người mà khách chưa từng kết bạn. Giao diện báo
rõ còn bao nhiêu số đang ở tình trạng này.

Chiến dịch không có nick nào đang kết nối thì không bấm chạy được, và phần mềm nói rõ là do chưa
chọn nick hay do chưa có nick nào đăng nhập.

Hạn mức mỗi ngày lấy mức chặt hơn giữa hạn mức của nick và hạn mức của chiến dịch. Một nick dùng
cho nhiều chiến dịch vẫn chỉ gửi tối đa bằng hạn mức của chính nó trong một ngày, vì số lượt gửi
được đếm theo nick chứ không theo chiến dịch.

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
- **Hết chỗ gửi lời mời (mã 223).** Zalo giới hạn số lời mời đang chờ trả lời của mỗi nick.
  Gặp mã này, hệ thống **không tính là lỗi của số điện thoại**: số đó ở nguyên trong hàng đợi,
  riêng việc gửi lời mời của nick tạm ngưng 30 phút. Trong lúc đó nick vẫn thu hồi lời mời cũ,
  nhắn tin và trả lời khách bình thường. Thu hồi được một chỗ là mở lại việc gửi ngay.
- **Phân biệt lỗi của nick và lỗi của số.** Zalo trả về mã 216 *User không hợp lệ* khi số đó
  không có tài khoản Zalo, không phải khi nick bị hạn chế. Gặp mã này, hệ thống đánh dấu số
  đó là `no_zalo` (không thử lại nữa vì có thử cũng vậy), cho nick nghỉ đúng 1 phút rồi chạy tiếp.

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

## Đóng gói

```bash
npm run build     # tạo bản cài Windows trong thư mục release/
```

Bản cài nằm ở `release/zalo-ketban-<phiên bản>-setup.exe`.

Dự án dùng `electron-builder` từ phiên bản 26 trở lên. Nhánh 25.x có lỗi bỏ sót một số thư viện
con khi đóng vào `app.asar`, khiến bản cài chạy lên là báo `Cannot find module`. Nếu sau này cần
hạ phiên bản công cụ đóng gói, hãy kiểm tra lại số gói trong `app.asar` trước khi phát hành.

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

Quy trình tách đóng gói và tải lên thành hai bước, và kiểm tra `latest.yml` cùng tệp cài đặt có
mặt trước khi phát hành. Thiếu một trong hai thì workflow dừng và không tạo bản phát hành, vì một
bản phát hành rỗng sẽ làm mọi máy đã cài báo lỗi khi kiểm tra cập nhật.

Lưu ý quan trọng: **phải tăng số phiên bản trong `package.json`**, vì ứng dụng so sánh phiên bản
để biết có bản mới hay không. Đẩy code mà giữ nguyên số phiên bản thì máy người dùng không báo gì.

Muốn đóng gói thủ công trên máy mình, chạy `npm run build`; bản cài nằm trong thư mục `dist/`.

## Biểu tượng ứng dụng

Biểu tượng được vẽ bằng SVG tại `build/icon.svg`: nền bo tròn chuyển sắc chàm sang lam giống
thanh bên, bên trên là bong bóng tin nhắn trắng với dấu cộng mang nghĩa kết bạn.

```bash
npm run icon      # vẽ lại icon.ico và icon.png từ icon.svg
```

Lệnh này vẽ SVG một lần ở 512 điểm ảnh rồi thu nhỏ thành bảy kích thước từ 16 tới 256 và đóng
thành một tệp `.ico` duy nhất, nên biểu tượng sắc nét ở cả thanh tiêu đề lẫn thanh tác vụ. Sửa
`icon.svg` xong nhớ chạy lại lệnh này rồi đóng gói lại.

Ứng dụng cũng khai báo App User Model ID. Thiếu khai báo này Windows coi cửa sổ là một tiến trình
Electron chung chung, hiển thị sai biểu tượng trên thanh tác vụ và không cho ghim.

## Kiểm thử

```bash
npm test            # chạy cả bốn bộ bên dưới
npm run test:assignment   # chọn nick cho chiến dịch và cách chia số
npm run test:live   # sửa nội dung hoặc thêm số khi chiến dịch đang chạy
npm run test:perf   # thời gian phản hồi của mọi API và mọi trang
npm run test:engine # các tác vụ chạy nền: vòng lặp lập lịch, phân bổ, tin nhắn đến
npm run test:concurrency  # tin nhắn đến xen vào giữa lúc đang nhập danh sách
npm run test:layout # quét tràn layout trên mọi trang ở bốn bề rộng cửa sổ
```

Mỗi bộ tự dựng một cơ sở dữ liệu tạm với hơn mười nghìn số điện thoại, năm nghìn tin nhắn và
nhiều tài khoản, chạy xong thì xoá, nên không đụng tới dữ liệu thật của bạn. Bộ nào phát hiện
vấn đề sẽ thoát với mã lỗi khác không.

Hai ngưỡng đang dùng: API quá 150 mili giây hoặc trang vẽ quá 600 mili giây thì bị đánh dấu là
chậm; đặt lại được bằng biến môi trường `SLOW_MS` và `SLOW_PAGE_MS`. Bộ layout kiểm ở các bề rộng 1100, 1280, 1460 và 1920 điểm ảnh, báo lỗi khi bảng rộng hơn
khung chứa, phần tử lòi ra ngoài màn hình, hoặc nút chồng lên nhau.

Một bài học rút ra khi dựng bộ kiểm thử này: mỗi lệnh ghi riêng lẻ vào SQLite tốn khoảng năm mili
giây vì phải đồng bộ đĩa. Mọi vòng lặp có ghi dữ liệu đều phải bọc trong `db.txSync`, nếu không
vài nghìn dòng sẽ làm ứng dụng đứng hàng phút.

## Dữ liệu lưu ở đâu

Toàn bộ dữ liệu nằm trong một tệp SQLite tại thư mục dữ liệu ứng dụng, xem đường dẫn chính xác ở
trang **Cài đặt**. Tệp này chứa phiên đăng nhập Zalo nên cần giữ kín; sao lưu thư mục đó là sao
lưu toàn bộ tài khoản, danh sách và lịch sử tin nhắn.

## Nhập danh sách số điện thoại

Hỗ trợ file `.xlsx` và dán trực tiếp. Khi đọc Excel, ứng dụng tự tìm cột có tiêu đề dạng
"SĐT", "Số điện thoại", "Phone"; nếu file không có tiêu đề thì lấy cột đầu tiên. Các cột tên và
ghi chú cũng được nhận tự động. Số được chuẩn hoá về dạng `0xxxxxxxxx`, chấp nhận cả `+84`, `84`
và các dấu phân cách như khoảng trắng hoặc dấu chấm.

## Danh sách lớn

Danh sách số điện thoại và hàng đợi đều phân trang, mặc định 50 dòng mỗi trang và cho chọn tới
200. Bộ lọc trạng thái cùng ô tìm kiếm chạy trên toàn bộ danh sách chứ không chỉ trang đang xem.

Việc nhập danh sách chạy theo từng lô bốn trăm dòng, mỗi lô là một giao dịch SQLite, và chia số
cho các nick cũng gộp vào một giao dịch. Nhờ vậy nhập hai nghìn số mất khoảng nửa giây thay vì
vài phút. Trong lúc nhập có thanh tiến độ, và số nào đã có trong chiến dịch sẽ được bỏ qua chứ
không tạo trùng.

Lý do chia lô thay vì gộp tất cả vào một giao dịch: giữa các lô ứng dụng nhường lại vòng lặp để
giao diện không đứng, mà giữ một giao dịch mở qua lúc đó sẽ khiến tin nhắn Zalo đến giữa chừng
ghi lẫn vào giao dịch nhập.

## Khách nhắn tin trước khi đồng ý kết bạn

Khách chủ động nhắn nghĩa là họ đang quan tâm và kênh hội thoại đã mở, nên chờ hết số ngày rồi
mới gửi là quá muộn. Chiến dịch có tuỳ chọn **Khách nhắn tin trước khi đồng ý kết bạn thì gửi nội
dung ngay**, mặc định bật. Khi khách nhắn, số đó được đẩy lên đầu hàng đợi và gửi ở lượt kế tiếp,
kể cả ngoài khung giờ chạy, vì đây là đáp lại khách chứ không phải chủ động nhắn người lạ. Lời mời
kết bạn không bị thu hồi, khách vẫn có thể bấm đồng ý sau khi đọc.

Chọn được gửi nội dung ở mục 2 hay mục 3. Gửi xong thì số đó chuyển sang đã gửi tin nên hệ thống
không gửi lại lần nữa.

Với những khách đã nhắn từ trước khi có tính năng này, khung chat có nút **Kịch bản**: chọn chiến
dịch, chọn nội dung, xem trước rồi gửi. Gửi tay xong cũng đánh dấu để hệ thống không gửi trùng.

Danh sách hội thoại hiển thị nhãn **Bạn bè** hoặc **Chưa là bạn** cho từng khách, suy ra từ trạng
thái của số đó trong chiến dịch nên luôn khớp thực tế.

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
