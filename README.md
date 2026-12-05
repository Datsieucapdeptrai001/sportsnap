# SportSnap

Ứng dụng nhận diện **20 môn thể thao** qua hình ảnh (FastAPI backend + React/TypeScript frontend), thực hiện cho học phần **Thị giác máy tính & Ứng dụng (Đề tài số 16 · Nhóm 08 · DHKHMT19ATT · IUH)**.

Tính năng chính của bản hoàn thiện (Kaggle v4 · `run_id 14e750492fc9`):
- **Nhận diện ảnh đơn, chụp camera đa khung hình (mặc định Toàn khung, tùy chọn Cắt vuông) & phân loại hàng loạt (Bulk ZIP/CSV)** trên mô hình mặc định MobileNetV2 Kaggle v4 (`9,72 MB`, Test `96,60%`, 20 lớp sạch gồm `american football` và `soccer`).
- **So sánh trực tiếp 4 mô hình trên cùng một ảnh (`MobileNetV2`, `ResNet50`, `ResNet18`, `CNN_Scratch`)** và **giải thích trực quan Grad-CAM theo yêu cầu** (`/api/explain`, hỗ trợ tải ảnh PNG) kèm Top-3 xác suất và ngưỡng cảnh báo không chắc chắn (`0,60`).
- **Xem 3D tương tác (26 mô hình GLB tự dựng bằng Blender 5.2), Live Camera AR** (tỷ lệ `0.7×/1.0×/1.4×`, chụp ảnh AR PNG) và **20 Mini-Game AR** (gồm game 3D Three.js *Bóng rổ* & *Sút phạt đền Bóng đá* tải lười `React.lazy`, cùng 18 game Canvas có đường ngắm + thủ môn).
- **Trang Thống kê thực nghiệm (`/api/insights` & `/api/insights/extended`)**: so sánh 4 kiến trúc (`ResNet50 97,40%`, `MobileNetV2 96,60%`, `ResNet18 95,80%`, `CNN_Scratch 82,40%`), Group 5-Fold CV (`ResNet18`), Multi-seed 4 mô hình, `anh-ngoai`, DeepLabV3 Background Ablation, **Color Ablation (ảnh màu vs ảnh xám vs hoán đổi kênh R↔B)** và đối chiếu Grad-CAM 4 mô hình.
- **Giao diện Sáng / Tối gọn gàng (4 tab chính)**, lịch sử phiên quét cục bộ (trong RAM), Docker Compose và CI tự động (`233` backend pytest + `247` frontend unit tests).

## Run it

Yêu cầu: Python 3.12 và Node.js 24 (kèm npm). Các lệnh dưới đây dùng PowerShell,
bắt đầu từ thư mục gốc của dự án.

### Backend

```powershell
Copy-Item .env.example .env
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Nếu PowerShell không cho phép kích hoạt môi trường, dùng trực tiếp
`.\.venv\Scripts\python.exe -m pip install -r requirements.txt` và
`.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000`.

Hai tệp do nhóm cung cấp tại `backend/models/best_model.keras` và
`backend/models/labels.json` được theo dõi bằng Git, có sẵn khi clone repo.
Mỗi tệp phải nhỏ hơn 50 MB (50.000.000 byte); không sửa đổi, chuyển đổi hoặc huấn luyện lại.
Backend vẫn khởi động khi chưa có một trong hai tệp.

Kiểm tra tại [trạng thái API](http://localhost:8000/api/health).
Khi có mô hình hợp lệ, API trả `model_loaded: true` và số lớp đọc từ tệp nhãn.
Khi thiếu tệp, API trả HTTP 200:

```json
{"status":"ok","model_loaded":false,"num_classes":0,"preprocess":"mobilenet_v2","reason":"model_missing"}
```

Nếu tệp không đọc được, mô hình lỗi hoặc nhãn không hợp lệ, backend vẫn chạy và
trả `model_loaded: false, reason: "model_load_failed"`. Chi tiết lỗi chỉ có trong log backend.
`status: "ok"` cho biết API đang hoạt động; `model_loaded` cho biết mô hình đã sẵn sàng hay chưa.

`GET /api/classes` trả danh sách nhãn theo đúng thứ tự huấn luyện (danh sách rỗng
khi mô hình chưa sẵn sàng). Gửi một ảnh bằng trường multipart `file`:

```powershell
curl.exe -X POST http://localhost:8000/api/predict -F "file=@path/to/photo.jpg"
```

API nhận JPEG, PNG và WebP, mặc định tối đa 12 MB mỗi ảnh. Kết quả gồm `label`,
`confidence`, `top3`, `is_uncertain`, `threshold` và `latency_ms`.
`confidence < CONFIDENCE_THRESHOLD` (mặc định 0.60) trả `is_uncertain: true`.
`POST /api/scan` nhận từ 2 đến 6 khung hình trong các trường multipart `files`
lặp lại. Kết quả lấy trung bình toàn bộ vector xác suất, kèm `per_frame` và
`agreement` (tỷ lệ khung hình có nhãn đứng đầu trùng nhãn kết quả):

```powershell
curl.exe -X POST http://localhost:8000/api/scan -F "files=@path/to/frame-1.jpg" -F "files=@path/to/frame-2.jpg"
```

Thiếu hoặc thừa khung hình trả 400 `bad_request`. Một khung hình hỏng hoặc
không hợp lệ làm toàn bộ lượt quét thất bại; không bỏ qua khung hình lỗi.
Lỗi trả `{"error":{"code":"...","message":"..."}}` với thông báo tiếng Việt:
415 `unsupported_format`, 422 `invalid_image`, 413 `file_too_large`,
503 `model_not_loaded`; thiếu trường ảnh hoặc multipart không hợp lệ trả
400 `bad_request`. Lỗi suy luận trả 500 `internal_error`, không lộ chi tiết nội bộ.

Chỉ khi debug ở môi trường phát triển: đặt `DEBUG_SAVE_FRAMES=1` trong `.env`
và khởi động lại backend để lưu nguyên byte các frame `/api/scan` nhận được vào
`backend/debug_frames/` (đã được Git bỏ qua). Có thể đổi đường dẫn bằng
`DEBUG_FRAMES_DIR`, tính từ `BASE_DIR`. Mặc định tắt (`DEBUG_SAVE_FRAMES=0`);
ảnh debug được giữ lại để đối chiếu, xóa thủ công sau khi kiểm tra.

`.env` được đọc từ thư mục gốc dù chạy lệnh trong `backend/`. `BASE_DIR` mặc định
là thư mục gốc; các đường dẫn tương đối trong `.env` được tính từ `BASE_DIR`.
Giữ `PREPROCESS=mobilenet_v2` theo notebook huấn luyện. Các giới hạn mặc định nằm trong `.env.example`.
TensorFlow được cố định ở phiên bản `2.20.0` (`tensorflow-cpu` trên Linux/Docker,
`tensorflow` trên hệ điều hành khác); nếu cài đặt thất bại, dừng và báo lỗi.
Gói CPU được mô tả trong [hướng dẫn TensorFlow](https://www.tensorflow.org/install/pip).

### Frontend khi phát triển

Mở terminal thứ hai tại thư mục gốc, giữ backend đang chạy:

```powershell
cd frontend
npm ci
npm run dev
```

Mở [SportSnap](http://localhost:5173). Vite chuyển tiếp `/api` tới
`http://localhost:8000`. Trang Quét mở camera sau khi được cấp quyền, ưu tiên camera
sau với độ phân giải ưu tiên 1280×720, không thu âm. Bấm **Quét đa khung hình**
để đợi video có dữ liệu và warmup khoảng 500 ms, rồi chụp 4 khung hình cách nhau
khoảng 300 ms và gửi tới `/api/scan`. Mặc định mỗi frame giữ **Toàn khung** (scale cạnh dài
về tối đa 448 px, khớp phân phối resize toàn ảnh lúc huấn luyện) và có nút chuyển sang
**Cắt vuông** (448×448) nếu cần phóng vào trung tâm, nén JPEG chất lượng 0.95.
Để giữ toàn bộ payload dưới 1,5 MB (có chừa dung lượng cho multipart), ứng dụng lần
lượt giảm chất lượng xuống 0.90, 0.85, rồi giảm còn 3 hoặc tối thiểu 2 khung hình;
luôn giữ 448×448, nếu vẫn quá lớn sẽ báo lỗi trước khi gửi.
Kết quả hiển thị nhãn gốc từ API, độ tin cậy, ba dự đoán hàng đầu, độ đồng thuận
và cảnh báo màu hổ phách khi không chắc chắn.

Chọn **Thư viện** hoặc **Chọn ảnh từ thư viện** để gửi một ảnh tới `/api/predict`.
Có thể quay lại camera, chọn ảnh khác hoặc thử lại khi có lỗi. Camera dừng khi
hiện kết quả, chuyển sang thư viện, rời trang hoặc đưa ứng dụng xuống nền;
bấm mở lại camera để tiếp tục. Lỗi quyền truy cập, thiếu camera, kết nối không
an toàn, ảnh không hợp lệ, mô hình chưa sẵn sàng và lỗi mạng đều có thông báo tiếng Việt.
Giao diện sáng/tối theo hệ thống. Trang Phân tích hiển thị số liệu thí nghiệm đã cung cấp.

Trên Android Chrome và iOS Safari, mở ứng dụng qua HTTPS để dùng camera;
HTTP chỉ hỗ trợ camera khi chạy ở localhost. Địa chỉ HTTP LAN sẽ hiển thị hướng
dẫn dùng HTTPS hoặc chọn ảnh từ thư viện. Kiểm tra trên điện thoại: cấp/từ chối
quyền camera, quét bằng camera sau, xem tiến độ 4 khung hình, độ đồng thuận,
quay lại camera và chuyển sang chọn ảnh. Nút **Xem vùng AI chú ý** mở Grad-CAM theo yêu cầu.
AR dùng các GLB đã commit tại `frontend/public/models/`, không tải asset ngoài.

### Xem 3D và AR trên điện thoại (Slice 5)

Nút **Xem AR** hoạt động khi nhãn nằm trong manifest và kết quả chắc chắn
(`is_uncertain=false`), áp dụng cho ảnh đơn, kết quả camera và lightbox Bulk.
Kết quả chưa chắc chắn hoặc thiếu model sẽ vô hiệu hóa nút và giải thích bằng tiếng Việt.
Thư viện `@google/model-viewer` được nạp lazy khi cần overlay hoặc mở dialog,
dùng chung một lần import, không tải cùng trang Quét/Bulk.
Riêng kết quả camera từ `/api/scan` chắc chắn và có model trong manifest sẽ hiện
mô hình 3D nền trong suốt ngay trên video đang chạy, cùng khung camera; không đổi
màn hình, không tự mở dialog. Thẻ phía trên mô hình ghi tên Việt, nhãn API gốc và
độ tin cậy từ kết quả. Mô hình xuất hiện bằng scale/fade và tự xoay chậm; tắt xoay
khi tab trình duyệt ẩn hoặc người dùng yêu cầu giảm chuyển động.
Công tắc **Tự hiện AR sau khi quét** mặc định bật, dùng lại lựa chọn localStorage
hiện có; nếu lưu trữ bị chặn, lựa chọn vẫn có hiệu lực trong trang hiện tại.
Tắt công tắc ẩn overlay, bật lại hiện kết quả chắc chắn hiện tại. **Quét lại** xóa
kết quả/overlay và bắt đầu lượt quét mới trên cùng stream. Nút Quét ở ngoài
khung, không bị overlay che. Chưa chắc chắn/thiếu model không có overlay và giữ
chú thích kết quả hiện có. Ảnh đơn và Bulk vẫn mở AR thủ công bằng **Xem AR**.

Đây là **overlay trên camera**, không theo dõi mặt phẳng và không neo vật vào bàn.
Muốn AR neo bàn/sàn, chạm **AR thật**: trang dừng mọi track, pause video, gỡ
`srcObject`, tháo model-viewer overlay rồi chờ 400 ms cho hệ thống nhả camera.
Sau đó mở đúng `SportArDialog` dùng ở ảnh thư viện; người dùng chạm thêm
**Xem trong AR** bên trong dialog. Không tự gọi `activateAR()` sau khoảng chờ,
không gọi AR trên viewer trong suốt của overlay. Viewer overlay chỉ hiển thị 3D,
không khai báo `ar` hay `ar-modes`. Nút **Xem AR** dưới kết quả camera cũng đi qua
luồng nhả camera/tháo overlay này; ảnh thư viện và Bulk giữ luồng dialog thủ công.

Hai đường camera/ảnh thư viện dùng cùng component và `AR_VIEWER_ATTRIBUTES`,
không có khác biệt cấu hình viewer AR: `ar`, `ar-modes="webxr scene-viewer quick-look"`,
`ar-placement="floor"`, `ar-scale="auto"`, `camera-controls`, `shadow-intensity="1"`,
`environment-image="neutral"`, `loading="lazy"`. Cùng GLB theo manifest, cùng `ios-src`
(không có thì tạo USDZ lúc chạy), cùng auto-rotate tôn trọng giảm chuyển động và
cùng class/style của dialog. Android ưu tiên WebXR rồi Scene Viewer; iOS dùng Quick Look.
Camera và AR trên điện thoại cần HTTPS; thiết bị không hỗ trợ vẫn xem 3D trong dialog.
Overlay có thông báo tải/lỗi và **Thử lại**; không tải được model vẫn quét tiếp được.

Hiện/ẩn overlay và nhận kết quả không dừng hay cấp lại camera stream. Frame gửi
`/api/scan` vẫn được chụp từ chính phần tử video, không chụp DOM hay mô hình đè lên.
Quét lại/tắt overlay tháo trình xem 3D; unmount dọn listener, timer và scene qua
vòng đời model-viewer. Khi mở dialog AR, overlay bị unmount hoàn toàn trước khi
viewer dialog được mount. Đóng dialog bằng X/Escape hoặc quay lại trang sau AR
(visibilitychange/focus hay kết thúc WebXR) sẽ đóng/tháo dialog, chờ 400 ms dọn
viewer rồi tự mở lại camera. Kết quả đang giữ sẽ hiện lại overlay nếu công tắc bật.
Không mở camera ở tab đang ẩn; khi trở lại sẽ tiếp tục khôi phục. Có nút
**Quay lại camera** để hủy bước chuyển; nếu camera bị giữ hoặc quyền bị thu hồi,
hiện lỗi và nút mở lại, không quét khi camera đang dừng.
Chuyển chế độ/tab ứng dụng hoặc rời trang giải phóng camera và hủy timer còn chờ.
Dev console ghi từng bước stop camera, unmount overlay, open shared dialog,
unmount dialog, resume camera và `ar-status`; log không chạy trong production.

Bằng chứng trên S24: AR từ ảnh thư viện hoạt động, nhưng mở AR trực tiếp từ overlay
có thể làm ứng dụng Google crash dù Play Services for AR đã cập nhật. Khả năng cao
nhất là khác biệt vòng đời camera/viewer hoặc đường AR (overlay cũ ưu tiên Scene Viewer,
dialog ưu tiên WebXR). Chưa có log crash native để tách riêng nguyên nhân camera,
GPU hay Scene Viewer; không khẳng định nền trong suốt gây crash. Luồng mới dùng
chung dialog và không giữ hai viewer mounted đồng thời. Vẫn phải kiểm tra lại trên S24/iOS thật.

Dialog hiển thị tên môn tiếng Việt lớn, nhãn API gốc nhỏ bên dưới, độ tin cậy từ kết quả,
tiến độ tải thật, lỗi có nút **Thử lại**, mô hình 3D tự xoay (tắt khi giảm chuyển động)
và nút **Xem trong AR** với gợi ý **Chạm để đặt vật lên bàn**.
Ứng dụng không tự gọi `activateAR()`; phải chạm nút để vào AR.
Đóng bằng ESC hoặc nút X để trả focus về nút mở. Thiết bị không hỗ trợ AR vẫn xem 3D được.
Tên môn cũng nằm trong overlay của model-viewer, dùng được trong WebXR có DOM overlay.
Scene Viewer trên Android và Quick Look trên iOS là trình xem gốc, không mang theo
HTML/overlay của trang: tên môn được bảo đảm ở dialog trước khi vào AR, không bảo đảm
trong hai trình xem này. iOS dùng USDZ tạo lúc chạy từ GLB, có thể phải chờ lần đầu;
không thêm/sửa asset. Xem [giới hạn DOM và các chế độ AR của model-viewer](https://modelviewer.dev/examples/augmentedreality/).

### Trò chơi AR tương tác cho 20 môn (Interactive AR)

Người chơi có thể tương tác trực tiếp với cả 20 môn thể thao qua tab **"🎮 Chơi & xem AR"** trong dialog AR.

#### 1. Ba kiểu chơi chính
- **Chế độ vuốt (`shoot` - 7 môn: football, golf, hockey, field hockey, archery, polo, volleyball):**
  - Người chơi vuốt lên màn hình: hướng vuốt xác định góc ném/sút, tốc độ vuốt xác định lực/khoảng cách xa gần.
  - 8 lượt thực hiện. Mỗi lần trúng đích được tính điểm (+2; riêng bắn cung tính theo vòng 10/7/4); từ chuỗi trúng liên tiếp thứ 3 trở đi nhận thêm điểm thưởng chuỗi (+1).
- **Chế độ canh nhịp (`timing` - 5 môn: baseball, tennis, high jump, uneven bars, figure skating women):**
  - Con trỏ chuyển động qua lại; người chơi chạm khi con trỏ đi vào vùng xanh.
  - Phân cấp chuẩn xác: ngay giữa vùng = **HOÀN HẢO (+3)**, trong vùng = **TỐT (+1)**, ngoài vùng = **TRƯỢT**.
  - Vùng xanh tự động thu hẹp 8% sau mỗi lần thành công liên tiếp (tối thiểu 8%).
  - Môn **nhảy cao (high jump)** có xà hiển thị trực quan và nâng dần độ cao (bắt đầu từ 1.80 m, +0.05 m sau mỗi lần vượt xà thành công). Hỗ trợ phím Space / Enter trên bàn phím.
- **Chế độ chạm liên tục (`mash` - 7 môn: swimming, canoe slamon, rollerblade racing, roller derby, formula 1 racing, olympic wrestling, boxing):**
  - Đua tốc độ trong 10 giây (với 0.7 giây đếm lùi chuẩn bị). Người chơi chạm liên tục để đẩy thanh tiến độ về đích trước đối thủ.
  - Về đích trước đối thủ nhận 100 điểm + 10 điểm cho mỗi giây còn lại. Thua nhận điểm theo phần trăm quãng đường hoàn thành (tối đa 50 điểm). Hỗ trợ phím Space / Enter.
- **Bóng rổ 3D (`basketball`):**
  - Trò chơi chuyên biệt bằng Three.js mô phỏng vật lý 3D: vuốt để ném bóng với lực phóng 3D và backspin, va chạm bảng rổ, vành rổ, lưới, nảy sàn và hiệu ứng pháo hoa ăn mừng khi vào rổ.
  - Vòng đời Three.js bền vững: scene dựng 1 lần duy nhất, độ mờ sàn cập nhật qua ref khi bật/tắt camera mà không làm reset scene; dọn dẹp đầy đủ geometry/material/texture để tránh rò bộ nhớ.

#### 2. Cách chỉnh độ khó trong `frontend/src/lib/interactive-ar/games.ts`
Toàn bộ thông số game và luật chơi được định nghĩa thuần túy (pure data & pure functions) trong `frontend/src/lib/interactive-ar/games.ts`:
- **Chế độ `shoot`:**
  - `targetRadius`: bán kính vùng trúng (tỉ lệ theo chiều rộng màn hình, ví dụ `0.13` cho golf, `0.20` cho hockey).
  - `targetSpeed`: tốc độ di chuyển ngang của mục tiêu (chu kỳ quét/giây, `0` là đứng yên).
  - `rings`: bật tính điểm theo vòng tròn đồng tâm (cho bắn cung).
- **Chế độ `timing`:**
  - `zone`: độ rộng vùng xanh ban đầu (tỉ lệ 0..1 của thanh trượt, ví dụ `0.20` - `0.24`).
  - `sweepSpeed`: tốc độ con trỏ quét qua lại (chu kỳ/giây, ví dụ `0.70` - `0.85`).
- **Chế độ `mash`:**
  - `goal`: tổng số lượt chạm cần để về đích (ví dụ `35` - `48`).
  - `seconds`: thời gian tối đa (mặc định 10 giây).
  - `rival`: tốc độ đối thủ (lượt chạm/giây, ví dụ `3.1` - `4.4`).
  * Quy tắc cân bằng: tỉ lệ `goal / seconds <= 6` để người chơi bình thường có tỉ lệ thắng khoảng 40–60%.

#### 3. Cách thêm game cho môn mới
1. Mở `frontend/src/lib/interactive-ar/games.ts`, thêm cấu hình môn mới vào `SPORT_GAMES`:
   ```ts
   'new sport': {
     mode: 'shoot', // hoặc 'timing' | 'mash'
     title: 'Tên game tiếng Việt',
     hint: 'Gợi ý hướng dẫn ngắn gọn',
     icon: '🏸',
     prop: '🏸',
     accent: '#1e3a8a',
     targetKind: 'goal',
     targetRadius: 0.18,
     targetSpeed: 0.25,
   }
   ```
2. Thêm tên hiển thị tiếng Việt trong `frontend/src/lib/sport-names.ts` (nếu chưa có).
3. Chạy `npm test` để xác nhận test `every one of the 20 classes has an interactive game` và các kiểm tra ràng buộc đều vượt qua.
4. Giao diện tự động phân tách bundle bằng `lazy()` và hiển thị tab trò chơi tương ứng.

#### 4. Quản lý camera và bộ nhớ
- Hook `useCameraBackground` quản lý camera nền sau canvas/Three.js, tự động dừng mọi track khi unmount.
- Cơ chế handoff giữa màn hình Quét và Dialog sử dụng độ trễ `CAMERA_AR_RELEASE_MS` (400 ms) kèm cơ chế tự động thử lại 1 lần nếu thiết bị phần cứng chưa kịp giải phóng.
- Điểm kỷ lục được lưu riêng theo từng môn trong `localStorage` (`sportsnap.ar-best.<label>`).

Chạy backend và Vite theo phần Run it phía trên. Máy tính cần `cloudflared` đã cài;
mở terminal thứ ba và giữ lệnh này chạy:

```powershell
cloudflared tunnel --url http://localhost:5173
```

Lệnh in ra một URL HTTPS dạng `https://<hostname>.trycloudflare.com`.
Trong terminal Vite, dừng `npm run dev` bằng Ctrl+C rồi cho phép **đúng hostname đó**
và chạy lại (thay giá trị ví dụ dưới đây bằng hostname thực, không kèm `https://`):

```powershell
$env:__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS = 'my-sportsnap-test.trycloudflare.com'
npm run dev
```

Biến này tránh lỗi Vite "Blocked request" khi truy cập tunnel. Mở URL HTTPS trên
điện thoại; `/api` đi qua cùng tunnel tới proxy Vite rồi tới `http://localhost:8000`.
Không cần mở một tunnel riêng cho backend. GLB tại `/models/<file>.glb` cũng phải
truy cập được qua URL HTTPS này để trình xem AR gốc tải được.
Tham khảo [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
và [Vite allowed hosts](https://vite.dev/config/server-options#server-allowedhosts).

Các bước kiểm thử thủ công:

1. Dùng Chrome trên Samsung S24 Ultra/Android hoặc Safari trên iPhone/iPad,
   mở URL HTTPS; cho phép camera khi quét hoặc khi trình xem AR yêu cầu.
2. Chọn một ảnh thể thao rõ từ thư viện, đợi kết quả chắc chắn rồi bấm **Xem AR**.
   Với **Quét đa khung hình**, kiểm tra overlay ngay trên video còn chuyển động khi
   chắc chắn/có model, tên Việt, nhãn gốc và confidence; không có dialog tự mở.
   Thử tên Việt dài trên màn hình hẹp; kiểm tra nút Quét không bị che.
   Tắt/bật công tắc rồi tải lại trang để xác nhận đã nhớ lựa chọn. Bấm **Quét lại**,
   kiểm tra overlay mất, video vẫn chạy và quét được lượt mới. Thử kết quả chưa
   chắc chắn: không có overlay, chú thích vẫn có. Thử Grad-CAM, bảo đảm không tự mở AR.
   Thử thêm **Xem AR** trong lightbox Bulk (vẫn chỉ mở thủ công).
3. Từ overlay, chạm **AR thật**, kiểm tra video dừng và overlay mất trước khi dialog
   xuất hiện sau khoảng 400 ms. Đợi model trong dialog tải xong rồi chạm **Xem trong AR**.
   So sánh thuộc tính viewer dialog với đường ảnh thư viện: phải giống toàn bộ cấu hình.
   Kiểm tra X/Escape và quay về từ AR đều khôi phục camera/overlay, quét tiếp được.
   Thử **Quay lại camera** trong lúc chờ, chuyển tab, giảm chuyển động, mất quyền camera
   và mở/đóng AR nhiều lần; không để hai model-viewer mounted đồng thời.
   Thử thêm **Xem AR** dưới kết quả camera và ở ảnh thư viện. Dialog Android ưu tiên
   WebXR, sau đó Scene Viewer; iOS dùng Quick Look. Không khai báo `ios-src` nên
   model-viewer tự tạo USDZ từ GLB khi mở Quick Look, có thể cần chờ thêm lần đầu.
4. Hướng camera chậm về mặt bàn/sàn có đủ sáng, đặt vật, xoay và véo phóng/thu.
   Chín diorama mới có cạnh khoảng 0,35 m; 11 model cũ có kích thước khác nhau,
   có thể cần thu nhỏ. `ar-scale="auto"` cho phép đổi kích thước.
5. Trở lại trang, đóng dialog bằng X/ESC (nếu có bàn phím), kiểm tra focus về
   **Xem AR**. Trong Bulk, đóng AR phải giữ lightbox ảnh bên dưới còn mở.
6. Kiểm tra nút bị khóa và chú thích với kết quả chưa chắc chắn. Trên desktop
   không hỗ trợ AR, kiểm tra thông báo và khả năng xem 3D. Để thử lỗi tải, dùng
   DevTools chặn request GLB trước khi mở, bỏ chặn rồi bấm **Thử lại**.

Chưa thể xác nhận đặt vật thực tế bằng test node hay trình duyệt desktop; cần
thực hiện các bước trên trên điện thoại. Dừng tunnel bằng Ctrl+C sau khi thử.
Chi tiết iOS/Android theo [tài liệu AR chính thức của model-viewer](https://modelviewer.dev/examples/augmentedreality/).

### Grad-CAM và Phân tích (Slice 6)

Trong trang **Quét**, chọn ảnh rồi bấm **Xem vùng AI chú ý**. Dialog hiển thị ảnh gốc
và Grad-CAM, nhãn/độ tin cậy riêng của ảnh, trạng thái không chắc chắn và thanh trượt
độ hiển thị lớp phủ. Chờ tính xong hoặc thử lại khi lỗi; X, Escape hoặc nền dialog
để đóng và trả focus về nút mở. Không tự tính Grad-CAM trên mọi frame.
Với camera, frontend giữ đúng frame đã upload có nhãn trùng kết quả trung bình và
confidence cao nhất; nếu không frame nào trùng, lấy frame có confidence cao nhất.
Nhãn/confidence của frame có thể khác kết quả `/scan` trung bình nhiều frame, và dialog
giải thích rõ sự khác biệt này. Frame chỉ giữ trong bộ nhớ cho đến khi đổi ảnh/lượt quét.

`POST /api/explain` nhận multipart `file`, trả toàn bộ trường `Prediction` cùng
`overlay_png_base64` (PNG, không có tiền tố data URL). `/api/gradcam` là alias tương thích.
Nhãn luôn là top-1 của chính ảnh đó, kể cả khi `is_uncertain=true`.
Backend tái sử dụng `preprocess_image` và khóa model chung, chạy trong threadpool;
không thay đổi weights, labels hay tiền xử lý. Graph hai giai đoạn theo notebook:
input của MobileNetV2 lồng nhau → `out_relu`, rồi classifier head với `training=False`.
Fallback dùng Conv2D cuối và giữ các lớp BN/activation sau nó; không có lớp phù hợp
trả 501 `gradcam_unsupported`. Heatmap nội bộ có độ phân giải gốc của lớp đích
(7×7 với model hiện tại), chuẩn hóa [0,1]; bản đồ bằng 0 được xử lý an toàn.
Lớp phủ jet trộn 40% màu và 60% ảnh gốc, áp EXIF và giữ tỉ lệ; cạnh dài tối đa
448 px chỉ cho hiển thị, đảm bảo PNG base64 dưới 1.000.000 ký tự. Slider làm mờ
lớp phủ có sẵn trên ảnh gốc, không gửi request mới. Ảnh không được lưu bởi endpoint.
Lỗi loại ảnh, ảnh hỏng, quá dung lượng và model chưa nạp giống `/api/predict`.

Trang **Phân tích** đọc `/api/insights`: so sánh CNN_Scratch, MobileNetV2 và ResNet50,
thanh accuracy, ma trận nhầm lẫn có nhãn và các cặp nhầm nhiều nhất theo split.
Bảng/ma trận cuộn ngang trên mobile, có loading/lỗi/thử lại và thẻ hạn chế camera
chụp lại màn hình (SPEC §13). Giá trị `null` hiển thị **Chưa đo**; không giả số liệu.

Nguồn được copy nguyên trạng vào `backend/data/`: `summary.csv` (142 byte) và
`ket_qua_du_doan_tat_ca_anh.csv` (272.660 byte). Notebook chọn model theo validation;
MobileNetV2 có validation cao nhất duy nhất, nên CSV từng ảnh được gán cho model này.
Accuracy so sánh ba model lấy từ summary; macro-F1 và ma trận chỉ tính được cho
MobileNetV2 từ nhãn thực/prediction, theo đúng thứ tự `labels.json`.
Macro-F1 lấy trung bình trên toàn bộ nhãn; lớp không có mẫu có F1 bằng 0.
Tập train không phải ước lượng khả năng tổng quát hóa.
Không có phép đo tham số, dung lượng hay latency trong hai CSV nên giữ `null`;
macro-F1 của CNN_Scratch/ResNet50 cũng `null`. Không có ảnh gallery Grad-CAM nguồn
nên `gradcam_gallery=[]`, không có ablation đo được nên không thêm bảng này.

Tái tạo JSON và PNG ma trận test từ checkout, không cần notebook hay thư mục Downloads:

```powershell
.\backend\.venv\Scripts\python.exe backend/scripts/build_experiments.py
```

Script hỗ trợ `--summary`, `--predictions`, `--labels`, `--output`, dừng khi attribution
model không duy nhất, nhãn không khớp, đường dẫn ảnh trùng hoặc cờ đúng/sai mâu thuẫn.
`EXPERIMENTS_PATH`/`INSIGHTS_DIR` trong `.env` cấu hình đường dẫn API; đường dẫn tương đối
tính theo `BASE_DIR`. `/api/insights/files/cm.png` phục vụ PNG ma trận test; endpoint
chỉ nhận ảnh trực tiếp trong thư mục insights, chặn traversal. Dockerfile copy toàn
bộ backend và `.dockerignore` không loại `backend/data`, nên image chứa JSON/CSV/PNG.

Grad-CAM trong Bulk lightbox được để lại: frontend Bulk chỉ có JPEG hiển thị giới hạn
kích thước, không có byte ảnh gốc đã dùng suy luận; gửi lại JPEG có thể làm đổi nhãn.
Không thay đổi endpoint hay quy trình Bulk trong slice này.

Kiểm thử thủ công trên điện thoại qua HTTPS: mở ảnh gốc và ảnh EXIF xoay, thử dialog,
slider và đóng/mở lại; quét camera rồi xem giải thích frame; thử mất mạng và **Thử lại**;
trong Phân tích chuyển train/validation/test, cuộn ngang bảng/ma trận.
Đã kiểm tra viewport mobile trong trình duyệt desktop; vẫn cần điện thoại thật.

### Phân loại hàng loạt (Slice 4)

Mở tab **Phân loại hàng loạt**, kéo thả/chọn nhiều ảnh hoặc một ZIP rồi bấm **Bắt đầu**.
Trang hiển thị tiến độ tải lên, cập nhật job mỗi giây và thống kê nhãn, số ảnh không chắc chắn,
số tệp lỗi. Lưới hiển thị 24 thẻ/trang, 4–5 cột trên desktop, 2 cột trên điện thoại.
Thumbnail từ backend hoạt động cho cả ảnh chọn trực tiếp và ZIP. Bấm thẻ để xem ảnh lớn,
tên tệp, độ tin cậy và top-3; dùng mũi tên trái/phải để chuyển ảnh trong trang hiện tại,
Escape/nút đóng/bấm nền để đóng. Không tạo object URL cho thumbnail phía client.
Bấm chip đếm theo môn để lọc, bấm lại để bỏ lọc; chọn sắp xếp theo độ tin cậy hoặc tên tệp,
kết hợp **Chỉ không chắc chắn**. Bộ lọc chạy trên toàn bộ job trước khi phân trang.
Thanh lọc, **Tải ZIP**, **Xóa tệp tạm**/**Hủy** dính khi cuộn. Thay bộ lọc sẽ về trang đầu.
Chuyển tab dừng polling, quay lại tiếp tục theo dõi cùng job. Lỗi mạng có nút **Thử lại**.
**Hủy** dừng job và xóa ảnh tạm; batch model đang chạy sẽ được bỏ kết quả khi kết thúc.
Sau khi xong có thể bấm **Xóa tệp tạm** để dọn ngay: trang giữ trạng thái **Đã hoàn tất**
và báo **Đã xóa tệp tạm**, đồng thời bỏ nút tải ZIP. Backend cũng giữ trạng thái `done`/`error`
khi dọn job đã xong và trả `files_removed:true`; chỉ job đang chờ/chạy mới chuyển `cancelled`.

`POST /api/bulk` nhận multipart `files` (hoặc `files[]`), trả HTTP 202 `{job_id}`.
Gửi nhiều ảnh hoặc đúng một `.zip`; đường dẫn trong ZIP được lấy basename, không giải nén
theo đường dẫn gốc. Tệp không hỗ trợ/hỏng/quá lớn được giữ trong `loi/`, không làm hỏng job.
`GET /api/bulk/{job_id}` trả `queued|running|done|error|cancelled`, `processed`, `total`,
`counts`, `uncertain`, `errors`, `files_removed`. Trang kết quả đọc endpoint phân trang riêng:

```text
GET /api/bulk/{job_id}/results?label=polo&uncertain=false&sort=confidence_desc&offset=0&limit=24
GET /api/bulk/{job_id}/thumb/{index}
GET /api/bulk/{job_id}/image/{index}
```

`results` trả `items`, `total` sau lọc, `offset`, `limit`, và `summary` toàn job.
Mỗi item có `index` ổn định theo thứ tự tệp đầu vào, không phụ thuộc lọc/sắp xếp/tên trùng.
`label` trống lấy tất cả; `uncertain=true` chỉ lấy ảnh không chắc chắn;
`sort=confidence_desc|confidence_asc|filename`. Mặc định 24 kết quả/trang, tối đa 100;
`offset` không âm. Tham số không hợp lệ trả 400 tiếng Việt. Dòng lỗi không có confidence
nằm cuối cả hai kiểu sắp xếp độ tin cậy.
Thumbnail là JPEG cạnh dài tối đa 256 px; ảnh xem lớn lấy từ ảnh gốc, xuất JPEG tối đa
2.048 px, giữ tỉ lệ và hướng EXIF. Các bản xem được tạo lười/cache trong thư mục job,
không sửa ảnh gốc tải về ZIP hoặc tiền xử lý model. Header ảnh là `Cache-Control: private, no-store`.
Index không tồn tại/ảnh lỗi trả 404 `image_not_found`; job hết hạn trả 410 `job_expired`.
Trạng thái lỗi là `error` theo SPEC §5. `GET /api/bulk/{job_id}/download` chỉ cho tải khi
`done`; trước đó trả 409 `job_not_ready`. `DELETE /api/bulk/{job_id}` hủy và dọn tệp.

ZIP kết quả có thư mục theo nhãn đã slugify, `chua_chac_chan/` cho ảnh có confidence < 0.60,
`loi/` cho tệp lỗi, cùng `report.csv` UTF-8 BOM với các cột theo SPEC §7:
`filename,predicted,confidence,top2,top2_confidence,folder,error`.
Lỗi từng tệp là `unsupported_format`, `corrupt` hoặc `too_large`.
Tên tệp được làm sạch và chống trùng bằng `_2`, `_3`; ô CSV bắt đầu bằng `= + - @`
(kể cả sau khoảng trắng) được thêm dấu `'` để tránh công thức ngoài ý muốn.

Cấu hình trong `.env.example` (khởi động lại backend sau khi đổi):

| Biến | Mặc định | Ý nghĩa |
|---|---:|---|
| `MAX_BULK_FILES` | 2000 | Tối đa số tệp/job, kể cả tệp lỗi trong ZIP |
| `MAX_UPLOAD_MB` | 12 | Dung lượng mỗi ảnh; quá giới hạn đi vào `loi/` |
| `BULK_BATCH_SIZE` | 32 | Số ảnh/batch, tối đa 32 |
| `BULK_MAX_ACTIVE_JOBS` | 2 | Tổng số job đang chờ/chạy, kể cả đang upload |
| `BULK_TTL_SECONDS` | 1800 | Giữ job 30 phút sau done/error/cancelled |
| `BULK_CLEANUP_INTERVAL_SECONDS` | 60 | Chu kỳ dọn job hết hạn |
| `BULK_TEMP_DIR` | `backend/tmp/bulk` | Thư mục tạm, tính từ `BASE_DIR`, được Git bỏ qua |
| `BULK_RESULTS_PAGE_SIZE` | 24 | Limit mặc định của API results |
| `BULK_RESULTS_MAX_LIMIT` | 100 | Limit tối đa của API results |
| `BULK_THUMB_MAX_SIDE` | 256 | Cạnh dài thumbnail JPEG, không vượt 256 px |
| `BULK_IMAGE_MAX_SIDE` | 2048 | Cạnh dài ảnh xem lớn JPEG |
| `BULK_PREVIEW_JPEG_QUALITY` | 85 | Chất lượng JPEG cho bản xem |

Một worker xử lý lần lượt các job; khóa model dùng chung với `/predict` và `/scan`.
Không giữ cả bộ ảnh trong RAM; ảnh upload và ZIP kết quả nằm trên đĩa.
Vượt số tệp trả 413 `too_many_files` và hủy toàn bộ lượt gửi. Job đang chạy/chờ không hết hạn;
job hết TTL trả 410 `job_expired`, mã không tồn tại trả 404 `job_not_found`.
Job lưu trong bộ nhớ của một process, mất khi backend khởi động lại; shutdown bình thường
dọn ảnh tạm. Dùng một process Uvicorn, không thêm `--workers`.

Tự thử một thư mục ảnh bằng PowerShell từ thư mục gốc (backend đang chạy ở cổng 8000):

```powershell
$imageFolder = 'D:\photos'  # Change to your photo folder.
$inputZip = Join-Path $env:TEMP ("sportsnap-" + [guid]::NewGuid() + ".zip")
Compress-Archive -LiteralPath (Get-ChildItem -LiteralPath $imageFolder -File).FullName -DestinationPath $inputZip
try {
    $job = curl.exe --fail-with-body -sS http://localhost:8000/api/bulk -F "files=@$inputZip" | ConvertFrom-Json
    if (-not $job.job_id) { throw 'Không tạo được lượt phân loại.' }
    do {
        Start-Sleep -Seconds 1
        $state = Invoke-RestMethod "http://localhost:8000/api/bulk/$($job.job_id)"
        Write-Host "$($state.status): $($state.processed)/$($state.total)"
    } while ($state.status -in @('queued', 'running'))
    if ($state.status -ne 'done') { throw 'Phân loại chưa hoàn tất. Kiểm tra trạng thái job.' }
    curl.exe --fail-with-body -o "sportsnap_result_$($job.job_id).zip" "http://localhost:8000/api/bulk/$($job.job_id)/download"
} finally {
    Remove-Item -LiteralPath $inputZip -ErrorAction SilentlyContinue
}
```

### Chạy bản build trên một cổng

```powershell
cd frontend
npm run build
cd ../backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
```

Build frontend trước khi khởi động backend (hoặc khởi động lại backend sau khi build).
FastAPI phục vụ `frontend/dist` tại [trang chủ](http://localhost:8000/),
đồng thời giữ API tại `/api`. Khi chưa build frontend, API vẫn chạy bình thường.

### Kiểm tra

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
cd ../frontend
npx tsc --noEmit
npm run build
npm test

# Chạy kiểm thử tự động E2E cho 20 môn AR và vòng đời camera (Playwright)
npx playwright install chromium
npm run test:e2e
```

Bộ kiểm tra E2E tự động (`npm run test:e2e`) gồm 26 kịch bản trên Playwright giả lập thiết bị di động Pixel 7 (hỗ trợ cảm ứng, video stream giả lập và mock API), kiểm tra toàn bộ 20 môn thể thao tương tác AR và 6 trường hợp kiểm thử vòng đời camera (mở camera nền, đóng dialog nhả track, bật/tắt camera không mất ván, từ chối quyền chỉ hỏi 1 lần, thử lại camera bận, và handoff camera giữa màn Quét với dialog AR). Kết quả đo được lưu tự động vào `frontend/e2e-report/results.json`.

Bộ kiểm tra xác nhận trạng thái, suy luận, tiền xử lý, EXIF, ngưỡng không chắc chắn,
định dạng ảnh, ảnh hỏng, giới hạn dung lượng, CORS và phục vụ frontend.
Các kiểm tra đa khung hình xác nhận trung bình xác suất (khác bỏ phiếu đa số),
độ đồng thuận, ngưỡng không chắc chắn, giới hạn 2–6 khung hình và các lỗi API.
`npm test` kiểm tra chụp/cancel, khoảng cách khung hình, từng bước giảm dung lượng,
thông báo lỗi camera, gọi API và bộ kiểm tra nền canvas hiện có.
Các test AR kiểm tra bật/tắt nút theo đủ 20 nhãn manifest và `is_uncertain`, đường
dẫn GLB thật, nhãn không có model, nạp thư viện lazy/dùng chung/thử lại và tiến độ tải.
Test node kiểm tra logic overlay chắc chắn/không chắc chắn, model có/không,
công tắc và quét lại xóa kết quả (bật lại không hồi sinh kết quả cũ); ánh xạ
tên Việt khớp đủ 20 nhãn, lưu/đọc lựa chọn và xử lý lỗi localStorage.
Test chuyển AR kiểm tra stop track/pause/gỡ srcObject → xác nhận unmount overlay →
chờ 400 ms → mở dialog; đóng/tháo dialog rồi mới khôi phục camera. Kiểm tra trùng
sự kiện focus/visibility, hủy bước chuyển, tab ẩn, unmount, stream cũ trả về muộn
và bộ thuộc tính AR dùng chung với ảnh thư viện.
Các kiểm tra bulk xác nhận batch 32/32/6, 300 tệp hỗn hợp, ZIP/CSV, tệp lỗi,
giới hạn số tệp, hủy job, TTL, tên tệp an toàn, CSV injection và dọn tệp.
Frontend kiểm tra polling 1 giây, dừng/hủy polling, bộ lọc, tiến độ upload và lỗi API bulk,
query lọc/phân trang, chuyển ảnh lightbox theo index và phân biệt xóa tệp tạm với hủy phân loại.
Backend còn kiểm tra lọc polo ngoài nhóm kết quả đầu, sort/phân trang trên toàn job,
thumbnail ZIP, tỉ lệ/kích thước JPEG, chống traversal và dọn cache cùng job.
Polling gọi timer qua hàm bọc để tránh lỗi trình duyệt `Illegal invocation` do sai receiver.
Golden test là điều kiện bắt buộc: cần hai tệp mô hình gốc và bộ ảnh trong
`backend/tests/golden/`; thiếu dữ liệu sẽ báo lỗi thay vì bỏ qua.
Bộ golden ban đầu gồm tám ảnh mẫu tổng hợp với kết quả thực từ mô hình,
được cho phép dùng làm mốc hồi quy khi chưa có ảnh xuất từ notebook.
Bộ này chưa xác nhận độ chính xác trên ảnh thể thao hoặc tính tương đương với
notebook. Xem `backend/tests/golden/README.md` để tạo bộ ứng viên từ dữ liệu kiểm thử.
Nếu mô hình bị thiếu khỏi checkout, vẫn chạy backend như trên; có thể kiểm tra riêng
phần không cần mô hình bằng `python -m pytest -q --ignore=tests/golden`.

## Chạy bằng Docker

Yêu cầu Docker Engine/Docker Desktop đang chạy với Linux containers và Docker Compose.
Chạy từ thư mục gốc (chỉ sao chép `.env` nếu chưa có để giữ cấu hình hiện tại):

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up --build
```

Mở [SportSnap](http://localhost:8000) và [trạng thái API](http://localhost:8000/api/health).
Dockerfile build frontend bằng Node.js 24 rồi copy `dist` cùng backend/model vào
image Python 3.12 slim. FastAPI phục vụ cả giao diện và API trên cổng 8000,
chạy bằng user `sportsnap` (UID/GID 10001), một process Uvicorn.
HEALTHCHECK gọi `/api/health` và chỉ healthy khi API chạy và model đã nạp.

Compose đọc `.env`; các đường dẫn model, labels, frontend và Bulk được cố định
theo cây `/app` trong container, không dùng đường dẫn tuyệt đối của máy host.
Bulk dùng tmpfs riêng, mặc định tối đa `BULK_TMPFS_SIZE=2g`; dung lượng sử dụng
tiêu thụ bộ nhớ host. Tăng giới hạn trong `.env` nếu host đủ bộ nhớ và job lớn
cần nhiều chỗ cho ảnh gốc, cache và ZIP. Khởi động lại container làm mất toàn bộ
job trong bộ nhớ và tệp Bulk; tải kết quả trước khi dừng. Không bật lưu frame debug
trong bản deploy. Compose tự khởi động lại với `restart: unless-stopped`.
Camera và AR trên điện thoại vẫn cần HTTPS ở host deploy.

```powershell
docker compose ps
docker compose logs --tail 100 sportsnap
curl.exe --fail-with-body http://localhost:8000/api/health
curl.exe --fail-with-body http://localhost:8000/api/predict -F "file=@backend/tests/golden/red_gradient.png"
docker compose down
```

Ảnh golden nằm ở checkout để kiểm thử, không được copy vào image runtime.
Golden `red_gradient.png` phải khớp nhãn/confidence trong `expected.json` (sai số tối đa 0,01).
Muốn chạy không qua Compose:

```powershell
docker build -t sportsnap:local .
docker run --rm -p 8000:8000 --env-file .env --tmpfs /app/backend/tmp/bulk:uid=10001,gid=10001,mode=0700,size=2g sportsnap:local
```

Khi dùng `docker run`, giữ đường dẫn tương đối theo `.env.example`; nếu cần đặt
`BASE_DIR` thì dùng `/app`, không dùng đường dẫn máy host.

## Đóng góp

1. Tạo nhánh từ nhánh chính, ví dụ `git switch -c codex/slice-7-delivery`.
2. Đọc `AGENTS.md` và `SPEC.md`, chỉ làm một slice; giữ nguyên model, labels và tiền xử lý.
3. Chạy `pytest -q` trong backend, rồi `npm ci`, `npm test`, `npx tsc --noEmit`
   và `npm run build` trong frontend. Commit theo mẫu `slice N: <summary>`.
4. Đẩy nhánh lên repo GitHub của nhóm và mở Pull Request. CI phải xanh trước khi merge;
   workflow chạy trên cả `push` và `pull_request`, cache pip/npm, gồm golden gate.

`.env`, môi trường ảo, dependencies, build, cache và ảnh tạm được bỏ qua bằng Git/Docker.
Chỉ hai artifact classifier đã nêu được đưa vào Git; không đưa dataset hoặc export khác lên repo.

## Deploy tóm tắt

1. Tạo repo GitHub, thêm remote và push mã nguồn; bật GitHub Actions nếu repo yêu cầu.
   Các thao tác này do chủ repo thực hiện, không nằm trong phần chuẩn bị cục bộ.
2. Trên host hỗ trợ Docker/Linux, checkout commit đã qua CI và build từ `Dockerfile`
   với build context ở thư mục gốc. Image đã chứa frontend, model và labels.
3. Cấu hình biến môi trường theo `.env.example`, giữ đường dẫn trong container và cổng 8000;
   với Compose dùng `docker compose up --build -d`. Dùng một instance/process vì job
   Bulk lưu trong bộ nhớ; cấp đủ RAM cho TensorFlow và tmpfs.
4. Cho host/reverse proxy chuyển HTTPS tới cổng 8000, kiểm tra `/`, `/api/health`
   (`model_loaded: true`) và gửi thử một ảnh tới `/api/predict` trước khi demo.

Xem [SPEC.md](SPEC.md) và [AGENTS.md](AGENTS.md) để biết phạm vi từng slice.

## Smart Photo Library (Phase 0 — Audit & Spike)

Giai đoạn mở rộng chạy cục bộ trên CPU (`ResNet50` mặc định qua `.env`, giữ `models/` và `datasets/` chỉ đọc):

- Kiểm toán kiến trúc & quyết định kỹ thuật: xem [docs/AUDIT.md](docs/AUDIT.md) và [docs/DECISIONS.md](docs/DECISIONS.md).
- Kiểm tra độ khớp phục vụ trên 100 ảnh test chuẩn (`sports-classification/test`):
  ```powershell
  .\backend\.venv\Scripts\python.exe scripts\parity_check.py
  ```
- Benchmark CLIP (`fastembed` ONNX Runtime vs `open_clip` PyTorch CPU):
  ```powershell
  .\backend\.venv\Scripts\python.exe scripts\spike_clip.py --backend fastembed
  ```
- Khởi tạo SQLite (`data/library.db`) và đăng ký phiên bản `v1` vào `data/models_registry/v1/` mà không chạm vào `models/`:
  ```powershell
  .\backend\.venv\Scripts\python.exe -c "from sportsnap_lib.config import LibrarySettings; from sportsnap_lib.db import init_db; from sportsnap_lib.registry import ensure_initial_version; s=LibrarySettings(); c=init_db(s.db_path); print(ensure_initial_version(c, s).version)"
  ```

## Kết quả thực nghiệm Kaggle v3 & Thí nghiệm giải thích

Toàn bộ số liệu hiển thị trên trang **Phân tích** được đọc trực tiếp từ `backend/data/experiments.json`, `backend/data/kaggle_experiment_summary.json`, `backend/data/ablation_per_class.csv` và `backend/data/color_ablation.json` (bộ dữ liệu sạch `6.900` ảnh: `6.000 train / 300 valid / 500 test + 100 anh-ngoai`, `0` cặp rò rỉ pHash).

| Mô hình | Val Acc | Test Acc (`n=500`) | Ảnh ngoài Top-1 / Top-5 (`n=100`) | Color Ablation: Ảnh xám (`-đ.p.t`) | Color Ablation: Đổi kênh R↔B (`-đ.p.t`) |
|---|---:|---:|---:|---:|---:|
| **ResNet50** | `98,00%` | `97,80%` *(98,00% local eval)* | `96,0%` / `100,0%` | `89,80%` (`-8,20`) | `88,40%` (`-9,60`) |
| **MobileNetV2** *(chọn theo Val · deploy 9,27 MB)* | `98,67%` | `96,60%` | `92,0%` / `99,0%` | `82,40%` (`-14,20`) | `82,60%` (`-14,00`) |
| **CNN_Scratch** | `87,67%` | `83,40%` *(84,40% local eval)* | `67,0%` / `88,0%` | `23,00%` (`-61,40`) | `39,60%` (`-44,80`) |

- **Ensemble (MobileNetV2 + ResNet50):** Test Accuracy **`98,60%`**; **Stratified 5-Fold CV (ResNet50, `n=6.800`):** **`97,63% ± 0,33%`** (OOF Macro-F1 `0,98`).
- **DeepLabV3 Background Ablation (MobileNetV2, `n=800`):** Ảnh gốc `97,12%` → Chỉ còn nền `57,50%`, Chỉ còn người `59,00%` (tỷ lệ năng lượng Grad-CAM nằm trong vùng người trung bình `39,19%`).
- **Tái lập bảng thực nghiệm và thí nghiệm Color Ablation cục bộ:**
  ```powershell
  .\backend\.venv\Scripts\python.exe backend\scripts\build_experiments.py
  .\backend\.venv\Scripts\python.exe backend\scripts\run_color_ablation.py
  ```

## Cấu trúc đóng gói nộp đồ án môn học (`.RAR`)

Thư mục chuẩn bị nộp đặt tại `DHKHMT19ATT_Nhom08_XayDungUngDungPhanLoaiMonTheThaoQuaHinhAnhBangCNN/`:

```text
DHKHMT19ATT_Nhom08_XayDungUngDungPhanLoaiMonTheThaoQuaHinhAnhBangCNN.rar
├── DHKHMT19ATT_Nhom08_XayDungUngDungPhanLoaiMonTheThaoQuaHinhAnhBangCNN.docx  (bổ sung bản Word cuối + .pdf nếu nộp kèm)
├── DHKHMT19ATT_Nhom08_XayDungUngDungPhanLoaiMonTheThaoQuaHinhAnhBangCNN.pptx  (bổ sung slide thuyết trình)
└── Source_code/
    ├── notebook.ipynb          (80 cells, 52 code cells đã chạy đầy đủ output & biểu đồ, gồm Mục 12.9 Color Ablation)
    └── link_colab.txt          (link GitHub & Kaggle — nhớ bật chế độ công khai trước khi nộp)
```

Sau khi đặt đủ file `.docx` và `.pptx` vào thư mục trên, đóng gói `.RAR` bằng WinRAR CLI từ thư mục gốc dự án:

```powershell
& "C:\Program Files\WinRAR\Rar.exe" a -r -ep1 DHKHMT19ATT_Nhom08_XayDungUngDungPhanLoaiMonTheThaoQuaHinhAnhBangCNN.rar DHKHMT19ATT_Nhom08_XayDungUngDungPhanLoaiMonTheThaoQuaHinhAnhBangCNN
```

