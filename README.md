# Rạp "38%" — sảnh chờ + chiếu phim tương tác

Buổi chiếu phim tình huống **38%** cho CIO Team Day, chạy trên **3 màn hình** cùng một server:

| Màn hình | Địa chỉ | Ai dùng |
|---|---|---|
| **Máy chiếu** | `/screen?key=…` | Laptop xuất ra máy chiếu. Không có nút nào (trừ một cú bấm "Bật máy chiếu" để trình duyệt cho phát âm thanh). |
| **Bảng điều khiển** | `/host?key=…` | Moderator, trên màn laptop. Mọi nút + sửa trực tiếp. |
| **Điện thoại** | `/` (quét QR trên máy chiếu) | Khán giả: chọn đồ, chọn ghế, thả cảm xúc, bình chọn. |

Rạp dựng bằng **chính engine của phim** (three.js + nét mực + nhân vật toon dạng thẻ 2D, bảng màu và font Baloo 2 / Be Vietnam Pro), nên sảnh chờ và phim là một "thế giới".

## Buổi chiếu diễn ra thế nào

1. **Sảnh chờ** — máy chiếu nhìn từ sân khấu xuống khán phòng 5 hàng × 5 ghế (A gần sân khấu nhất), bảng QR bên trái. Ai quét mã: nhập tên → **phòng thay đồ** (tóc, màu tóc, áo, quần / chân váy, giày, kính, cà vạt / thẻ nhân viên, dáng, khuôn mặt, biểu cảm, màu da) → **chọn ghế**. Nhân vật của họ "bật" vào đúng ghế trên máy chiếu, có tên trên đầu. Thả emoji thì emoji bay lên từ ghế đó và mặt nhân vật đổi theo.
2. Moderator bấm **Bắt đầu** → camera bay vòng ra sau khán phòng, đèn tắt dần, **màn nhung mở ra**.
3. **Đèn follow-spot** chiếu vào MC bước ra từ cánh gà trái. MC đọc **luật chơi** (7 câu, có giọng, phụ đề kiểu phim, điện thoại hiện cùng câu đó). Câu tự chuyển khi nói xong.
4. MC đi vào cánh gà phải, camera **lao vào màn chiếu**, phim bắt đầu.
5. Hết đoạn có lựa chọn: phim dừng ở khung lựa chọn của chính phim, điện thoại **rung** và hiện các lựa chọn, máy chiếu đếm phiếu trực tiếp dưới từng thẻ + đồng hồ. Đổi ý được tới khi hết giờ. Ai online cũng chọn rồi thì đồng hồ rút còn 4 giây.
6. **Kết quả**: thẻ thắng sáng lên, băng rôn "Cả rạp chọn C" (hoà thì "số phận" quay chọn). 5 giây sau chiếu nhánh thắng.
7. Hết phim: đèn rạp bật lại, màn khép, thẻ tổng kết (đường đi + mỗi lựa chọn được bao nhiêu phiếu). Điện thoại hiện bạn chọn gì so với cả rạp.

Moderator có thể chen vào bất cứ lúc nào: nút lớn **"đi tiếp"** (hoặc phím Space / →) luôn làm đúng việc của bước hiện tại; ngoài ra có tạm dừng / tua phim, +15 giây, chốt thay kết quả, nhảy thẳng tới đoạn phim hoặc màn bình chọn bất kỳ (để xem các kết thúc khác), sửa lời MC trực tiếp, đổi chỗ / đổi tên / mời ra từng người.

## Chạy trên máy (LAN)

```powershell
npm install
npm run dev
```

Server in ra 3 đường dẫn. Điện thoại phải cùng Wi-Fi với laptop. Nếu mã QR chỉ sai địa chỉ (laptop có nhiều card mạng / VPN), bấm vào ô **Link vào (QR)** trên bảng điều khiển để sửa.

- `HOST_KEY=…` đặt mã điều khiển cố định (không đặt thì mỗi lần chạy sinh mã mới).
- `--port=5181` đổi cổng.
- Tập dượt không cần người: `npm run crowd -- 18` (18 khán giả giả, tự thả cảm xúc; thêm `--vote` để tự bầu).

## Deploy lên Render

Giống repo Game-Info-Session: một web service Node, không database, file `render.yaml` có sẵn.

1. Đẩy thư mục này lên một repo GitHub (6 file phim trong `public/film/` ~144 MB, mỗi file < 100 MB nên GitHub nhận).
2. Render → **New → Blueprint** → chọn repo → đặt `HOST_KEY` (mã riêng, không dùng `demo38` của bản chạy thử). Tuỳ chọn `ELEVENLABS_API_KEY` để nút "Thu giọng" hoạt động.
   Key chỉ nằm trong phần Environment của Render: không có trong repo, server dùng nó để gọi ElevenLabs và không bao giờ gửi xuống trình duyệt.
   Nút "Thu giọng" chỉ thu câu đang có trong lời MC (≤ 400 ký tự), mỗi lần một câu, không thu lại câu đã thu, tối đa `RECORD_MAX` câu mỗi lần server chạy (mặc định 30, đặt `0` để tắt hẳn).
3. Mở `https://<tên-app>.onrender.com/host?key=<HOST_KEY>`.

Gói free **ngủ sau 15 phút không ai truy cập** và mất ~1 phút để dậy, đồng thời **quên hết người chơi**. Mở trang máy chiếu ít nhất 5 phút trước giờ chiếu và để nguyên (kết nối của nó giữ server thức). Nếu server lỡ khởi động lại giữa chừng, điện thoại tự vào lại với tên, đồ và ghế cũ.

## Ngày chiếu: checklist

- [ ] Laptop cắm máy chiếu ở chế độ **mở rộng màn hình** (Extend). Kéo cửa sổ `/screen` sang máy chiếu, bấm **▶ Bật máy chiếu** (trang tự vào toàn màn hình). `/host` để trên màn laptop.
- [ ] Bảng điều khiển phải hiện: *Máy chiếu: đã nối* · *Âm thanh: bật* · *Phim nạp sẵn: 6/6*. Phim được tải hết vào bộ nhớ máy chiếu ngay khi mở trang. Mạng hội trường chậm thì ở màn "Bật máy chiếu" bấm **Chọn thư mục phim** và trỏ vào thư mục có 6 file `F38-*.mp4` trên laptop.
- [ ] Laptop yếu: thêm `&q=low` vào đường dẫn máy chiếu (render 3D nửa độ phân giải, phim vẫn 1080p).
- [ ] Âm lượng: phim và giọng MC cùng chuẩn -16 LUFS.

## Cấu trúc

```
server.js            HTTP + Server-Sent Events, không dependency lúc chạy
lib/show.js          máy trạng thái của buổi chiếu (test: npm test)
shared/show.js       cây truyện, 2 màn lựa chọn, 25 ghế, lời MC, thời lượng từng màn
shared/looks.js      các lựa chọn trang phục + làm sạch dữ liệu từ điện thoại
client/engine/       engine toon của phim (bản sao; toon.ts thêm chân váy)
client/screen/       máy chiếu: theater.ts (rạp 3D), paint.ts (texture vẽ tay), main.ts (đạo diễn)
client/phone/        điện thoại
client/host/         bảng điều khiển
public/film/         6 đoạn phim 1080p
public/audio/        giọng MC (npm run mc-voice tạo lại bằng ElevenLabs)
```
