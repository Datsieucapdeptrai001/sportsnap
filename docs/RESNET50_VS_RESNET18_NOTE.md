# Giải trình đối sánh `ResNet18`, `ResNet50`, `MobileNetV2` và `CNN_Scratch` trong đồ án SportSnap (v4 · `run_id = 14e750492fc9`)

## 1. Cập nhật kiến trúc: Đã cài đặt và đánh giá đầy đủ cả `ResNet18` lẫn `ResNet50`

- **Trong phiếu đăng ký đề tài (ban đầu):** Nhóm đề xuất đối sánh `ResNet18` và `MobileNetV2` cùng một mạng `CNN_Scratch` tự xây dựng trên 20 môn thể thao (mục tiêu `Accuracy >= 0.88`).
- **Thách thức kỹ thuật trên TensorFlow/Keras (`2.20`–`2.21`):** `tf.keras.applications` chỉ có sẵn từ `ResNet50` trở lên, không tích hợp sẵn `ResNet18`.
- **Giải pháp hoàn chỉnh ở phiên bản Kaggle v4 (`SportSnap_v4.ipynb`):** Nhóm giữ `ResNet50` làm đối chứng sâu hơn trong họ ResNet, đồng thời **tự xây dựng kiến trúc `ResNet18` thuần Keras và chuyển trực tiếp trọng số ImageNet chính thức (`IMAGENET1K_V1`) từ `torchvision` sang Keras** (đã kiểm chứng sai lệch đầu ra tối đa so với `torchvision` `< 1e-5` ở Mục 6.1c của notebook). Do đó hệ thống hiện đối sánh trọn vẹn **4 kiến trúc** trên cùng một bộ dữ liệu sạch `6.900` ảnh (`dataset_fp = 5b151517aafbea38`, `0` rò rỉ sự kiện, khóa tập test `9b40f7d26633bc2f`).

---

## 2. So sánh kiến trúc `ResNet18` và `ResNet50`

| Tiêu chí | `ResNet18` (v4 · Keras + trọng số torchvision) | `ResNet50` (v4 · `tf.keras.applications`) |
|---|---|---|
| Họ kiến trúc | Residual Network (He et al., 2015) | Residual Network (He et al., 2015) |
| Khối tích chập | BasicBlock (2 tầng Conv `3×3`), 18 lớp có trọng số | Bottleneck (`1×1 → 3×3 → 1×1`), 50 lớp có trọng số |
| Tiền huấn luyện & tiền xử lý | `torchvision IMAGENET1K_V1`, chuẩn hóa `(x/255 - mean)/std` | `tf.keras.applications.resnet50` (Caffe BGR) |
| Thông số trên checkpoint v4 | **`11,196,372`** tham số (`11.20M`), `1.814` GMACs, **`129.07 MB`** (`ResNet18_finetune_best.keras`), Grad-CAM `layer4_1_out` (`7×7×512`) | **`23,628,692`** tham số (`23.63M`), `3.856` GMACs, **`233.00 MB`** (`ResNet50_finetune_best.keras`, bản deploy `95.17 MB`), Grad-CAM `conv5_block3_out` (`7×7×2048`) |

---

## 3. Bảng tổng hợp số liệu thực nghiệm 4 mô hình (Kaggle v4 · `run_id = 14e750492fc9`)

Tất cả số liệu dưới đây trích nguyên trạng từ `backend/data/summary.csv`, `backend/data/kaggle_experiment_summary.json`, và `backend/data/model_test_metrics.json`:

| Mô hình | Chiến lược | Val Acc (`n=300`) | Val Loss | Test Acc (`n=500`) | Test Macro-F1 | Multi-seed Acc (`mean ± SD`) | `anh-ngoai` Top-1 / Top-5 (`n=100`) | Tham số | GMACs | Dung lượng tệp | CPU `tf.function` (trung vị) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`ResNet50`** *(cao nhất)* | Học chuyển giao + fine-tune | `97.67%` | **`0.7254`** | **`97.40%`** (`487/500`) | **`0.9737`** | **`0.9805 ± 0.0025`** (4 seeds) | **`96/100` (`96%`) / `100%`** | `23.63M` | `3.856` | `233.00 MB` *(deploy `95.17 MB`)* | `73.75 ms` |
| **`MobileNetV2`** *(triển khai web)* | Học chuyển giao + fine-tune | **`97.67%`** | `0.7679` | `96.60%` (`483/500`) | `0.9661` | `0.9533 ± 0.0064` (6 seeds) | `92/100` (`92%`) / `98%` | `2.28M` | **`0.300`** | **`9.72 MB`** *(deploy)* | **`25.82 ms`** |
| **`ResNet18`** | Học chuyển giao + fine-tune (`torchvision`) | `96.00%` | `0.7994` | `95.80%` (`479/500`) | `0.9583` | `0.9625 ± 0.0066` (4 seeds) | `89/100` (`89%`) / `100%` | `11.20M` | `1.814` | `129.07 MB` | `33.74 ms` |
| **`CNN_Scratch`** | Huấn luyện từ đầu | `85.67%` | `1.0785` | `82.40%` (`412/500`) | `0.8258` | `0.8363 ± 0.0090` (6 seeds) | `80/100` (`80%`) / `98%` | `0.65M` | `1.662` | `7.86 MB` | `26.65 ms` |

*(Ghi chú bổ sung v4: Group 5-Fold CV trên `ResNet18` với `6.000` ảnh train đạt **`0.9578 ± 0.0081`**, OOF Macro-F1 `0.9577`; tập test mở rộng 80/20 `n=1.200` trên `MobileNetV2` đạt **`96.75%`**; ensemble `MobileNetV2 + ResNet50` không TTA đạt **`98.40%`**; hiệu chỉnh nhiệt độ `T = 0.44` trên `ResNet50` giảm ECE từ `0.1308` xuống **`0.0126`**; `CNN_Scratch_v2` 80 epoch đạt `84.60%` test).*

---

## 4. Vì sao web triển khai mặc định `MobileNetV2` thay vì `ResNet50` hoặc `ResNet18`?

1. **Kích thước gọn nhẹ cho triển khai & Git (`< 50 MB`):** `MobileNetV2_deploy.keras` (`backend/models/best_model.keras`) chỉ nặng **`9.72 MB`**, nhỏ hơn **~10 lần** so với `ResNet50` bản deploy (`95.17 MB`, fine-tune `233.00 MB`) và **~13 lần** so với `ResNet18` (`129.07 MB`).
2. **Chi phí tính toán & tốc độ CPU tối ưu:** `MobileNetV2` chỉ cần **`0.300` GMACs** và **`25.82 ms`** trung vị trên CPU (`tf.function`), nhanh gấp **~2.9 lần** so với `ResNet50` (`73.75 ms`).
3. **Độ chính xác tương đương về mặt thống kê trên tập test:** Kiểm định McNemar (hiệu chỉnh Holm) giữa `ResNet50` (`97.40%`) và `MobileNetV2` (`96.60%`) cho `p_Holm = 1.0` (chênh lệch không có ý nghĩa thống kê trên 500 ảnh test), cả hai đều hòa Validation Accuracy `97.67%` và vượt xa mục tiêu `>= 88%`.
4. **Hỗ trợ đổi & đối chiếu trực tiếp cả 4 kiến trúc ngay trên web:** Người dùng/hội đồng có thể chuyển qua lại `MobileNetV2`, `ResNet50`, `ResNet18` và `CNN_Scratch` qua bộ chọn mô hình (kèm Grad-CAM cho từng kiến trúc) ngay trên cùng một bức ảnh.
