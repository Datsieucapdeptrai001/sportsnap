# Checklist kiểm thử thủ công AR trên điện thoại thật qua HTTPS

Tài liệu này dùng để xác nhận tính năng đặt mô hình 3D vào không gian thật (**WebXR / Scene Viewer** trên Android Chrome và **Quick Look** trên iPhone Safari) mà kiểm thử tự động trên máy tính không thể thay thế (`SPEC.md` §8 Slice 5).

## 1. Chuẩn bị môi trường HTTPS (Cloudflare Quick Tunnel)

Mở 3 cửa sổ PowerShell tại thư mục gốc `d:\tgmt`:

1. **Terminal 1 — Backend thật:**
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
   ```
2. **Terminal 2 — Tạo đường hầm HTTPS:**
   ```powershell
   cloudflared tunnel --url http://localhost:5173
   ```
   Ghi lại tên miền `https://<hostname>.trycloudflare.com` (chỉ lấy phần `<hostname>.trycloudflare.com`).
3. **Terminal 3 — Frontend Vite (hoặc dùng bản build trên cổng 8000):**
   ```powershell
   cd frontend
   $env:__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS = '<hostname>.trycloudflare.com'
   npm run dev
   ```
   *(Nếu muốn chạy gọn một cổng, chỉ cần build `npm run build` rồi trỏ `cloudflared tunnel --url http://localhost:8000` — không cần terminal Vite.)*

---

## 2. Phiếu kiểm thử bắt buộc trước buổi demo

| # | Kịch bản kiểm thử | Android Chrome (WebXR / Scene Viewer) | iPhone Safari (Quick Look USDZ) | Kỳ vọng đạt |
|---|---|---|---|---|
| 1 | **Mở trang & bố cục Mobile** | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | Thanh điều hướng 4 tab nằm cố định dưới đáy màn hình; không che logo `SportSnap`; chế độ Sáng và Tối đều dễ đọc. |
| 2 | **Luồng chưa chắc chắn (`< 60%`)** | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | Tải ảnh mẫu **Bóng rổ** (`51,2%`) hoặc ảnh mờ: hiện rõ **Chưa chắc chắn**, không mở sẵn mô hình sai, hiện đủ 3 gợi ý; chọn đúng môn → mở mô hình 3D & mở khóa nút AR. |
| 3 | **Quét Camera đa khung hình + Overlay 3D** | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | Cấp quyền camera sau, bấm **Quét đa khung hình** (4 frame); khi `>= 60%` mô hình 3D xoay mượt trên video; bấm **Chụp ảnh AR** lưu được PNG; tắt/bật công tắc AR hoạt động. |
| 4 | **Đặt mô hình lên bàn/sàn thật (Native AR)** | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | Từ overlay hoặc ảnh thư viện, bấm **Mở AR không gian thực** / **Xem trong AR** → camera web nhả sạch trước khi vào AR → quét mặt bàn/sàn đủ sáng → chạm đặt mô hình → xoay & véo 2 ngón phóng to/thu nhỏ (`ar-scale="auto"`). *(Lưu ý: iOS tạo USDZ lúc chạy lần đầu có thể chờ 2–5 giây.)* |
| 5 | **Thoát AR quay lại trang** | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | Thoát WebXR / Scene Viewer / Quick Look về lại trình duyệt → camera tự khôi phục bình thường, quét tiếp lượt mới không bị treo camera. |
| 6 | **Mini-game Bóng rổ 3D & Bóng đá 3D sau nhiều lượt xem 3D** | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | Bấm xem lần lượt 6–8 môn 3D ở thanh danh sách môn → mở **Ném bóng rổ 3D AR** → đóng → mở lại 3 lần liên tiếp → sân 3D hiển thị đầy đủ, vuốt ném ghi điểm được; bật/tắt camera nền trong **Sút phạt đền 3D AR** không làm mất sân hay reset điểm. |
| 7 | **Từ chối quyền camera** | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | Từ chối quyền camera → hiện thông báo tiếng Việt thân thiện, vẫn chọn ảnh thư viện và chơi mini-game ở chế độ nền ảo bình thường. |

## 3. Ghi nhận thiết bị thử nghiệm

- **Android (model / phiên bản Chrome / ARCore):** `...`
- **iPhone (model / phiên bản iOS / Safari):** `...`
- **Ngày kiểm thử & commit:** `...`
- **Ghi chú lỗi nếu có:** `...`
