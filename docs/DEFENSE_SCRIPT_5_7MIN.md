# Kịch bản trình bày bảo vệ đồ án SportSnap (5–7 phút)

> **Mục tiêu:** Trình diễn đầy đủ luồng nhận diện ảnh 20 môn thể thao, giải thích mô hình bằng Grad-CAM, đối sánh trực tiếp **4 kiến trúc** (`MobileNetV2`, `ResNet50`, `ResNet18`, `CNN_Scratch`), xử lý ca khó `< 60%`, phân loại hàng loạt & Kho ảnh tìm kiếm CLIP, thống kê thực nghiệm Kaggle v4 (`run_id 14e750492fc9`) và trải nghiệm 3D trực quan.
>
> **Cấu hình khuyến nghị trước khi lên trình chiếu:**
> - Giao diện mở mặc định ở **chế độ sáng** (phù hợp máy chiếu hội đồng).
> - Đảm bảo máy chủ FastAPI (`http://127.0.0.1:8000`) đã khởi động sẵn và mở tab **`Phân loại & Giải thích`**.

---

## Tổng quan phân bổ thời gian (6 phút chuẩn · 4 tab chính)

| Bước | Nội dung thao tác trên web | Thời lượng |
|---|---|---:|
| **0. Mở đầu** | Giới thiệu bài toán SportSnap (20 môn thể thao, 1 cổng FastAPI + React, 4 tab gọn gàng) | `0:30` |
| **1. Tải/chọn 1 ảnh** | Bấm 1 ảnh mẫu rõ nét (vd: `Bóng rổ`) → xem tên môn, % tin cậy, Top-3 & badge mô hình | `0:40` |
| **2. Bật Grad-CAM** | Bấm **Bật Grad-CAM · Vùng AI chú ý** ở cột trái → kéo độ đậm / tải PNG → giải thích vùng đỏ | `0:45` |
| **3. Đối chiếu 4 mô hình** | Bấm **So sánh 4 mô hình** (hoặc đổi trong dropdown `MobileNetV2`, `ResNet50`, `ResNet18`, `CNN_Scratch`) | `1:10` |
| **4. Ảnh khó `< 60%`** | Bấm **Ảnh khó (<60%)** → xem cảnh báo ngưỡng an toàn, 3 gợi ý nhanh & nút Cắt gọn ảnh | `0:45` |
| **5. Hàng loạt & Kho ảnh** | Mở tab **Hàng loạt & Kho ảnh** → phân loại nhiều ảnh/ZIP, tìm kiếm ngữ nghĩa CLIP & Grad-CAM trong Kho ảnh | `0:50` |
| **6. Thống kê thực nghiệm** | Mở tab **Thống kê thực nghiệm** → 4 ô Accuracy v4, bảng 4 mô hình, **Ablation màu**, Group 5-Fold `ResNet18`, ma trận nhầm lẫn & 12 ảnh Grad-CAM 4 mô hình | `1:00` |
| **7. Trò chơi 3D *(nếu còn giờ)*** | Bấm **Xem luật / Trải nghiệm 3D** → thao tác nhanh → bấm **← Quay lại kết quả** | `0:30` |

---

## Chi tiết từng bước & lời dẫn thuyết trình

### Bước 1 — Tải / chọn 1 ảnh → Kết quả + % + Top-3 (`0:00 – 1:10`)
- **Thao tác:** Tại tab **`Phân loại & Giải thích`**, bấm trực tiếp 1 ảnh mẫu ở cột trái (khuyến nghị **`Bóng rổ`** hoặc tải ảnh từ máy / dán `Ctrl+V`).
- **Quan sát trên màn hình (bố cục 2 cột):**
  - Cột trái hiển thị ảnh đầu vào.
  - Cột phải hiển thị ngay kết quả lớn (**`Bóng rổ`**), độ tin cậy **`> 90%`**, badge mô hình đang dùng (`MobileNetV2`), thanh ngưỡng an toàn `60%`, và danh sách **Top-3 dự đoán của mô hình**.
- **Lời dẫn gợi ý:**
  > *"Thưa quý thầy/cô, em xin demo hệ thống SportSnap nhận diện 20 môn thể thao. Khi chọn một bức ảnh, mô hình mặc định `MobileNetV2` trả kết quả tức thì ở cột phải gồm tên môn, phần trăm tin cậy và Top-3 xác suất cao nhất."*

---

### Bước 2 — Bật Grad-CAM, giải thích AI nhìn vào đâu (`1:10 – 1:55`)
- **Thao tác:** Bấm nút **`Bật Grad-CAM · Vùng AI chú ý`** ngay dưới ảnh ở cột trái (kéo nhẹ thanh trượt độ đậm hoặc bấm **`Tải PNG`** nếu cần lưu ảnh minh họa).
- **Quan sát trên màn hình:** Lớp bản đồ nhiệt phủ trực tiếp lên ảnh ở cột trái kèm chú thích **`"Vùng đỏ là nơi AI chú ý"`**.
- **Lời dẫn gợi ý:**
  > *"Để chứng minh mô hình không đoán bừa theo hậu cảnh, em bật Grad-CAM ngay tại cột trái. Như thầy/cô thấy, vùng đỏ tập trung đúng vào vận động viên, quả bóng rổ và bảng rổ — đây là căn cứ trực quan giúp giải thích quyết định của mạng CNN."*
  > *(Lưu ý thêm: ở chế độ camera trực tiếp, hệ thống mặc định chụp **Toàn khung** giống phân phối lúc huấn luyện để không cắt mất chủ thể, và chỉ tính Grad-CAM theo yêu cầu khi người dùng bấm nút để bảo đảm tốc độ).*

---

### Bước 3 — So sánh trực tiếp 4 mô hình: `MobileNetV2`, `ResNet50`, `ResNet18`, `CNN_Scratch` (`1:55 – 3:05`)
- **Thao tác:**
  1. Bấm nút **`So sánh 4 mô hình`** ngay dưới thẻ kết quả để chạy song song cả 4 kiến trúc chính trên cùng bức ảnh và xem tỷ lệ đồng thuận (vd: `4/4 mô hình đồng thuận`) cùng độ trễ `ms` của từng mô hình.
  2. Hoặc chọn trực tiếp ở ô **`Mô hình AI đang dùng`** (đã gom gọn nhóm 4 mô hình chính) để đổi giữa **`CNN Scratch`**, **`ResNet18`**, **`ResNet50`** và **`MobileNetV2`** rồi bật lại Grad-CAM so sánh vùng chú ý.
- **Lời dẫn gợi ý về 4 kiến trúc (giải trình đầy đủ `ResNet18` & `ResNet50`):**
  > *"Bản Kaggle v4 của nhóm đã cài đặt và đối chiếu đủ cả **4 kiến trúc**: `CNN_Scratch` tự xây dựng (`82,40%`), `ResNet18` chuyển đổi trọng số ImageNet torchvision sang Keras (`95,80%`, chạy CPU nhanh nhất nhóm chuyển giao với `101,4 ms`, đạt `95,78% ± 0,81%` trên Group 5-Fold), `MobileNetV2` (`96,60%` test, `97,67%` validation) và `ResNet50` (`97,40%` test, `96%` trên ảnh ngoài thực tế).*
  > *Tuy `ResNet50` đạt độ chính xác cao nhất, nó nặng `233 MB` và mất `~274 ms`/ảnh trên CPU; nên trên web nhóm triển khai mặc định `MobileNetV2` chỉ `9,72 MB` (nhẹ hơn 24 lần), nhanh gần gấp đôi (`~142 ms`) mà chỉ chênh `0,8%` Test Accuracy — đồng thời vẫn cho phép người dùng chọn sang `ResNet50` hoặc `ResNet18` ngay trên giao diện."*

---

### Bước 4 — Xử lý ảnh khó dưới ngưỡng an toàn `< 60%` (`3:05 – 3:50`)
- **Thao tác:**
  1. Bấm nút **`Thử ảnh khó (AI chưa chắc dưới 60%)`** ở dưới bộ 6 ảnh mẫu (`Khúc côn cầu trên cỏ` góc cận).
  2. Chỉ vào khung cảnh báo màu hổ phách: **`"AI chưa chắc, bạn giúp chọn môn đúng nhé"`** kèm **3 nút gợi ý nhanh**, nút **`Cắt gọn ảnh`** và **`Đổi môn`**.
  3. Bấm chọn 1 gợi ý đúng (hoặc bấm **So sánh 4 mô hình** để thấy `ResNet50` xử lý ca khó tốt hơn `CNN_Scratch`) rồi khôi phục lại nếu muốn.
- **Lời dẫn gợi ý:**
  > *"Khi độ tin cậy dưới ngưỡng an toàn `60%`, thay vì ép trả về một nhãn tự tin sai, hệ thống chủ động cảnh báo và đưa ra 3 gợi ý xác suất cao nhất cùng công cụ cắt gọn chủ thể để người dùng chọn đúng môn cần tra cứu luật hay xem mô hình 3D."*

---

### Bước 5 — Phân loại hàng loạt & lọc/tìm kiếm trong Kho ảnh (`3:50 – 4:40`)
- **Thao tác:**
  1. Chọn tab **`Hàng loạt & Kho ảnh`**.
  2. Giới thiệu nhanh sub-tab **`Hàng loạt`** (kéo thả nhiều ảnh / tệp ZIP, phân loại nền, lọc theo môn / ảnh chưa chắc chắn và xuất ZIP + `report.csv`).
  3. Chuyển sang sub-tab **`Kho ảnh`**, thử gõ từ khóa tìm kiếm ngữ nghĩa CLIP (vd `"bắn cung"` hoặc `"bóng đá trên sân cỏ"`), bấm vào 1 ảnh chi tiết và bật **`Grad-CAM · Vùng AI chú ý`** ngay trong cửa sổ chi tiết.
- **Lời dẫn gợi ý:**
  > *"Với nhu cầu xử lý nhiều ảnh sự kiện, tab `Hàng loạt & Kho ảnh` cho phép phân loại hàng loạt theo lô, lưu vào Kho ảnh để tìm kiếm theo mô tả tiếng Việt bằng CLIP, lọc ảnh trùng lặp, và xem trực tiếp Grad-CAM cho từng ảnh trong kho."*

---

### Bước 6 — Trang Thống kê thực nghiệm: Bảng 4 mô hình, Ablation màu & 5-Fold (`4:40 – 5:40`)
- **Thao tác:** Mở tab **`Thống kê thực nghiệm`** và cuộn qua các khối chính:
  1. **4 ô Accuracy lớn ở đầu trang:** nhấn mạnh `ResNet50` (`97,40%`), `MobileNetV2` (`96,60%`, `9,72 MB` — mô hình web mặc định), `ResNet18` (`95,80%`) và `CNN_Scratch` (`82,40%`).
  2. **Bảng đối chiếu 4 mô hình:** đầy đủ `Test Accuracy`, `Val Accuracy`, `Macro-F1`, `Tham số`, `Dung lượng`, `Độ trễ CPU`.
  3. **Thí nghiệm mở rộng Kaggle v4:** Group 5-Fold CV (`ResNet18`: `95,78% ± 0,81%`), Multi-seed 4 mô hình, đánh giá ảnh ngoài độc lập `anh-ngoai` (`ResNet50 96%`, `MobileNetV2 92%`, `ResNet18 89%`, `CNN_Scratch 80%`), và DeepLabV3 Background Ablation.
  4. **Thí nghiệm Ablation màu sắc (RGB gốc vs Grayscale vs Hoán đổi kênh R↔B):** so sánh mức giảm của cả 4 kiến trúc.
  5. **Ma trận nhầm lẫn (chọn được cả 4 mô hình)** & **Bộ 12 ảnh Grad-CAM đối chiếu 4 mô hình** (gồm cả ca đúng và ca khó).
- **Lời dẫn gợi ý:**
  > *"Để trả lời câu hỏi nghiên cứu: liệu AI có chỉ học vẹt màu sân cỏ hay màu áo không? Kết quả Ablation màu trên 500 ảnh test cho thấy khi chuyển sang ảnh xám (Grayscale) hoặc hoán đổi kênh R↔B, `ResNet50` và `MobileNetV2` vẫn giữ `83%–88,8%` (chỉ giảm `8,4` đến `13,0` điểm phần trăm), chứng tỏ mô hình học tốt hình dáng vận động viên và dụng cụ; trong khi `ResNet18` giảm `24,0` điểm phần trăm trên ảnh xám và `CNN_Scratch` tụt mạnh `44,0–54,2` điểm phần trăm vì quá phụ thuộc vào màu sắc."*

---

### Bước 7 — Trò chơi 3D tương tác *(nếu còn thời gian)* (`5:40 – 6:10`)
- **Thao tác:** Quay lại tab **`Phân loại & Giải thích`** (đang có kết quả `Bóng rổ` hoặc `Bóng đá`), bấm nút **`Xem luật / Trải nghiệm 3D`**.
- **Quan sát:** Trò chơi 3D mở thành trang riêng (tải lười `lazy` để không làm nặng trang chính), có nút điều khiển rõ ràng (`Âm thanh`, `Camera`, `Đổi cam`, `Chơi lại`), ném/sút thử 1 lần rồi bấm **`← Quay lại kết quả`** để thấy kết quả nhận diện trước đó vẫn được giữ nguyên.

---

## Bộ câu hỏi dự phòng hội đồng (Q&A nhanh)
1. **Tại sao chọn ngưỡng tin cậy `60%`?** — Là ngưỡng cân bằng để lọc các ảnh ngoài 20 lớp hoặc ảnh góc chụp hẹp gây nhiễu (`< 60%` kích hoạt cảnh báo + 3 gợi ý thay vì trả kết quả tự tin sai).
2. **Tại sao `MobileNetV2` thay cho `ResNet50` làm mặc định trên web?** — `ResNet50` đạt Accuracy cao nhất (`97,40%` test, `96%` ảnh ngoài), nhưng nặng `233 MB` và mất `~274 ms`/ảnh trên CPU. `MobileNetV2` nhẹ hơn **24 lần** (`9,72 MB`), chạy CPU nhanh gần gấp đôi (`142,5 ms`) mà chỉ chênh `0,8%` Test Accuracy (`96,60%`), rất tối ưu cho quét camera đa khung hình và đóng gói nhẹ. Trên web vẫn cho phép chuyển sang `ResNet50` hoặc bấm so sánh cả 4 mô hình.
3. **Cách chống rò rỉ dữ liệu (*data leakage*)?** — Kiểm tra trùng lặp gần bằng `dHash/pHash` (`0` cặp trùng giữa train và valid/test), cộng rà soát loại bỏ thủ công các khung hình cùng sự kiện/giải đấu theo từng lớp, áp dụng khóa toàn vẹn `test_lock` (`9b40f7d26633bc2f`), kiểm định Group 5-Fold (`ResNet18`: `95,78% ± 0,81%`) và đánh giá thêm trên tập ảnh ngoài độc lập `anh-ngoai` (`n=100`).
