# Mở Link

Web tiếng Việt giúp tìm URL đích từ link rút gọn và xem từng bước chuyển hướng HTTP.

## Chạy nhanh

Cần Node.js 20 trở lên. Không cần cài thêm thư viện.

```sh
npm start
```

Mở **http://localhost:3000**, dán link và bấm **Tìm URL gốc**.

```sh
npm run dev  # tự khởi động lại server khi chỉnh sửa
npm test     # kiểm tra xử lý URL và chuyển hướng
```

Có thể đổi cổng bằng biến môi trường `PORT` (mặc định `3000`). Có thể triển khai trên máy chủ Node.js hoặc Netlify theo hướng dẫn bên dưới.

## Deploy lên Netlify

Dự án đã có `netlify.toml` và `netlify/functions/resolve.js`. Netlify phục vụ giao diện từ `public`, còn Function xử lý `/api/resolve` bằng cùng mã kiểm tra link trong `resolver.js`. Không cần database, API key hoặc biến môi trường riêng.

### Qua GitHub

1. Đưa toàn bộ dự án lên một repository GitHub, bao gồm `netlify.toml`, `netlify/functions/resolve.js` và `resolver.js` ở thư mục gốc.
2. Đăng nhập https://app.netlify.com/, chọn **Add new project → Import an existing project**, kết nối GitHub và chọn repository.
3. Dùng cấu hình sau (đã khai báo trong `netlify.toml`):

| Thiết lập | Giá trị |
| --- | --- |
| Base directory | Để trống nếu dự án nằm ở gốc repository |
| Build command | `npm test` |
| Publish directory | `public` |
| Functions directory | `netlify/functions` |
| Node.js | `22` |

4. Bấm **Deploy**. Khi hoàn tất, mở URL `https://ten-du-an.netlify.app` và thử link TikTok mẫu.
5. Những lần sau, push code lên nhánh đã kết nối để Netlify tự deploy lại.

### Qua CLI nếu chưa đưa code lên GitHub

Chạy trong thư mục gốc dự án:

```sh
npx netlify-cli login
npx netlify-cli deploy --build --prod
```

Nếu được hỏi, chọn tạo project mới hoặc liên kết project hiện có trong tài khoản Netlify. Lệnh cuối sẽ công khai website lên production.

Không chỉ kéo thả thư mục `public` lên Netlify Drop: thao tác đó chỉ đưa giao diện lên, thiếu Function xử lý link. Netlify không dùng `npm start` để chạy server này; phần API được triển khai bằng Function.

Function có cấu hình giới hạn 20 yêu cầu/60 giây theo IP và tên miền, được Netlify thực thi. Giới hạn đồng thời trong `server.js` chỉ áp dụng khi tự chạy Node.js, không phải giới hạn toàn cục cho Functions. Bộ test kiểm tra handler tại máy local; sau deploy vẫn cần thử URL trên Netlify vì website đích có thể phản hồi khác với IP của Netlify.

Tài liệu chính thức: [Netlify Functions](https://docs.netlify.com/build/functions/get-started/), [các cách deploy](https://docs.netlify.com/deploy/create-deploys/), [giới hạn tần suất](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/).

## Tính năng

- Theo dõi HTTP 301, 302, 303, 307, 308, tối đa 10 lần.
- Hiển thị URL cuối, mã HTTP mỗi bước, thời gian kiểm tra.
- Sao chép URL, mở liên kết và điền link TikTok mẫu.
- Giao diện tương thích điện thoại, có trạng thái đang tải và thông báo lỗi.
- Không lưu lịch sử URL. Chặn địa chỉ mạng nội bộ, ghim DNS đã kiểm tra, giới hạn thời gian và tần suất yêu cầu.

## Giới hạn

Chỉ theo dõi chuyển hướng HTTP; không chạy JavaScript, không xử lý meta refresh, đăng nhập, CAPTCHA hoặc cookie. TikTok và các dịch vụ khác có thể chặn truy cập tự động hoặc trả kết quả tùy vị trí máy chủ. URL đích không phải kết luận về độ an toàn của website.

Giới hạn mặc định: 20 yêu cầu/phút cho mỗi địa chỉ IP trực tiếp, tối đa 20 lượt kiểm tra đồng thời. Khi chạy sau reverse proxy, hãy cấu hình giới hạn theo IP người dùng tại proxy; ứng dụng không tự tin cậy header `X-Forwarded-For`.

## API

`POST /api/resolve`, `Content-Type: application/json`

```json
{ "url": "https://vt.tiktok.com/ZSG2dtKwt/" }
```

Kết quả gồm `originalUrl`, `finalUrl`, `redirectCount`, `durationMs`, `chain` và `warning` nếu trang đích trả lỗi HTTP.
