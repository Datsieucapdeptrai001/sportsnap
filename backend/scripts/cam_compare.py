"""Compare webcam preprocessing and generate 3-model Grad-CAM gallery.

Run from the repository root:
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\cam_compare.py
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\cam_compare.py --gallery
SPACE captures and compares one frame; Q closes the preview.
"""

from __future__ import annotations

import argparse
import base64
from io import BytesIO
import json
from pathlib import Path
import sys
from typing import Any
from uuid import uuid4

import numpy as np
from numpy.typing import NDArray
from PIL import Image, ImageDraw, ImageFont, ImageOps
from pydantic import TypeAdapter


# Support running this file directly from either the repository or backend.
BACKEND = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND.parent
sys.path.insert(0, str(BACKEND))

from app.core.config import Settings
from app.core.errors import APIError
from app.main import load_keras_model
from app.services.gradcam import build_gradcam_graph, explain_image
from app.services.inference import predict_image, preprocess_image


cv2: Any = None


def _load_cv2() -> Any:
    global cv2
    if cv2 is not None:
        return cv2
    try:
        import cv2 as _cv2
    except ImportError:
        raise SystemExit(
            "Thiếu OpenCV. Chạy: python -m pip install --no-deps opencv-python"
        ) from None
    cv2 = _cv2
    return cv2


def encode_rgb(pixels: NDArray[np.uint8], *, jpeg: bool = False) -> bytes:
    """Keep RGB ordering when serializing the OpenCV-resized arrays."""
    buffer = BytesIO()
    image = Image.fromarray(pixels)
    if jpeg:
        image.save(buffer, format="JPEG", quality=95)
    else:
        image.save(buffer, format="PNG")
    return buffer.getvalue()


def comparison_inputs(frame: NDArray[np.uint8]) -> list[tuple[str, bytes]]:
    """A/B use OpenCV resize; C simulates the web's square JPEG upload."""
    cv = _load_cv2()
    rgb = cv.cvtColor(frame, cv.COLOR_BGR2RGB)
    height, width = rgb.shape[:2]
    side = min(width, height)
    sx = (width - side) // 2
    sy = (height - side) // 2
    square = rgb[sy:sy + side, sx:sx + side]
    return [
        ("A_squash", encode_rgb(cv.resize(rgb, (224, 224), interpolation=cv.INTER_LINEAR))),
        ("B_crop", encode_rgb(cv.resize(square, (224, 224), interpolation=cv.INTER_LINEAR))),
        ("C_web", encode_rgb(cv.resize(square, (448, 448), interpolation=cv.INTER_LINEAR), jpeg=True)),
    ]


def compare_capture(frame: NDArray[np.uint8], config: Settings) -> Path:
    """Reload the fixed model and labels for each capture, then print top three."""
    cv = _load_cv2()
    if not config.MODEL_PATH.is_file() or not config.LABELS_PATH.is_file():
        raise ValueError("Thiếu best_model.keras hoặc labels.json. Kiểm tra MODEL_PATH và LABELS_PATH.")
    labels = TypeAdapter(list[str]).validate_json(
        config.LABELS_PATH.read_text(encoding="utf-8"), strict=True,
    )
    if not labels or any(not label.strip() for label in labels):
        raise ValueError("Danh sách nhãn phải chứa các chuỗi không rỗng.")
    model = load_keras_model(config.MODEL_PATH)
    if model.output_shape[-1] != len(labels):
        raise ValueError("Số lớp của mô hình không khớp labels.json.")

    directory = config.DEBUG_FRAMES_DIR / "cam_compare" / uuid4().hex
    directory.mkdir(parents=True, exist_ok=False)
    (directory / "original.png").write_bytes(encode_rgb(cv.cvtColor(frame, cv.COLOR_BGR2RGB)))
    print(f"\nFrame gốc: {frame.shape[1]}×{frame.shape[0]}; ảnh lưu tại {directory}", flush=True)
    print("A/B: OpenCV INTER_LINEAR → RGB PNG 224 → backend (resize 224 không đổi).", flush=True)
    print("C: crop → OpenCV INTER_LINEAR 448 → JPEG 95 → preprocess_image của backend.", flush=True)
    print("JPEG và nội suy trong trình duyệt có thể khác OpenCV/Pillow ở mức pixel.", flush=True)
    for name, payload in comparison_inputs(frame):
        # Use the exact backend tensor, undoing normalization only for viewing.
        batch = preprocess_image(payload)
        pixels = np.clip(np.rint((batch[0] + 1) * 127.5), 0, 255).astype(np.uint8)
        Image.fromarray(pixels).save(directory / f"{name}_input.png")
        if name == "C_web":
            (directory / "C_web_upload.jpg").write_bytes(payload)
        # Reuse backend normalization, output validation and stable top-3 ranking.
        prediction = predict_image(payload, model, labels, config.CONFIDENCE_THRESHOLD)
        top3 = " | ".join(f"{item.label}: {item.confidence:.2%}" for item in prediction.top3)
        print(f"{name}: {top3}", flush=True)
    return directory


GALLERY_CASES: tuple[tuple[str, str, str], ...] = (
    ("gradcam_01_basketball.png", "datasets/sports-classification/test/basketball/1.jpg", "basketball"),
    ("gradcam_02_swimming.png", "datasets/sports-classification/test/swimming/1.jpg", "swimming"),
    ("gradcam_03_formula1.png", "datasets/sports-classification/test/formula 1 racing/10.jpg", "formula 1 racing"),
    ("gradcam_04_boxing.png", "datasets/sports-classification/test/boxing/10.jpg", "boxing"),
    ("gradcam_05_baseball.png", "datasets/anh-ngoai/baseball/3.jpg", "baseball"),
    ("gradcam_06_figure_skating.png", "datasets/sports-classification/test/figure skating women/11.jpg", "figure skating women"),
    ("gradcam_07_archery.png", "datasets/sports-classification/test/archery/12.jpg", "archery"),
    ("gradcam_08_high_jump.png", "datasets/sports-classification/test/high jump/12.jpg", "high jump"),
    ("gradcam_09_canoe_slalom.png", "datasets/anh-ngoai/canoe slamon/5.jpg", "canoe slamon"),
    ("gradcam_10_field_hockey_hard.png", "datasets/sports-classification/test/field hockey/17.jpg", "field hockey"),
    ("gradcam_11_archery_hard.png", "datasets/anh-ngoai/archery/4.jpg", "archery"),
    ("gradcam_12_volleyball_hard.png", "datasets/sports-classification/test/volleyball/w_eval_20261130_b28.jpg", "volleyball"),
)


def _load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
        if bold
        else ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    )
    for fp in candidates:
        if Path(fp).is_file():
            return ImageFont.truetype(fp, size)
    return ImageFont.load_default()


def _compose_gallery_panel(
    idx: int,
    true_label: str,
    raw_bytes: bytes,
    model_results: dict[str, tuple[str, float, str]],
    panel_size: int,
    out_path: Path,
) -> None:
    model_order = ("CNN_Scratch", "MobileNetV2", "ResNet18", "ResNet50")
    gap = 16
    margin_x = 18
    header_h = 78
    footer_h = 56
    ncols = 1 + len(model_order)
    width = margin_x * 2 + panel_size * ncols + gap * (ncols - 1)
    height = header_h + panel_size + footer_h
    canvas = Image.new("RGB", (width, height), "#ffffff")
    draw = ImageDraw.Draw(canvas)

    f_title = _load_font(19, bold=True)
    f_badge = _load_font(13, bold=True)
    f_col = _load_font(15, bold=True)
    f_pred = _load_font(13, bold=False)

    mnv2_ok = model_results["MobileNetV2"][0] == true_label
    r18_ok = model_results["ResNet18"][0] == true_label
    resnet_ok = model_results["ResNet50"][0] == true_label
    cnn_ok = model_results["CNN_Scratch"][0] == true_label
    if mnv2_ok and r18_ok and resnet_ok and cnn_ok:
        badge_text = "Dự đoán đúng (4/4)"
        badge_bg, badge_fg = "#ecfdf5", "#047857"
    elif mnv2_ok and r18_ok and resnet_ok:
        badge_text = "Transfer Learning đúng (3/3) · CNN_Scratch sai"
        badge_bg, badge_fg = "#eff6ff", "#1d4ed8"
    else:
        badge_text = "Ca khó / Dự đoán sai"
        badge_bg, badge_fg = "#fef2f2", "#b91c1c"

    draw.text((margin_x, 16), f"Mẫu {idx:02d} · Nhãn thực tế: {true_label}", fill="#0f172a", font=f_title)
    bbox = draw.textbbox((0, 0), badge_text, font=f_badge)
    pill_w = (bbox[2] - bbox[0]) + 24
    pill_x1 = width - margin_x - pill_w
    draw.rounded_rectangle((pill_x1, 14, width - margin_x, 42), radius=12, fill=badge_bg)
    draw.text((pill_x1 + 12, 20), badge_text, fill=badge_fg, font=f_badge)

    with Image.open(BytesIO(raw_bytes)) as src:
        orig_img = ImageOps.exif_transpose(src).convert("RGB")

    panels: list[tuple[str, Image.Image, str, str]] = [
        ("Ảnh gốc", orig_img, f"Thực tế: {true_label}", "#334155"),
    ]
    for model_name in model_order:
        pred_label, conf, b64_png = model_results[model_name]
        with Image.open(BytesIO(base64.b64decode(b64_png))) as ov_src:
            ov_img = ov_src.convert("RGB")
        ok = pred_label == true_label
        mark = "Đúng:" if ok else "Sai:"
        color = "#059669" if ok else "#dc2626"
        panels.append((model_name, ov_img, f"{mark} {pred_label} ({conf:.1%})", color))

    for col, (col_title, img_obj, footer_text, footer_color) in enumerate(panels):
        x0 = margin_x + col * (panel_size + gap)
        y0 = header_h
        draw.text((x0, y0 - 24), col_title, fill="#0f172a", font=f_col)
        draw.rectangle((x0, y0, x0 + panel_size, y0 + panel_size), fill="#f8fafc", outline="#cbd5e1", width=1)
        resized = img_obj.copy()
        resized.thumbnail((panel_size - 4, panel_size - 4), Image.Resampling.LANCZOS)
        px = x0 + (panel_size - resized.width) // 2
        py = y0 + (panel_size - resized.height) // 2
        canvas.paste(resized, (px, py))
        draw.text((x0, y0 + panel_size + 10), footer_text, fill=footer_color, font=f_pred)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="PNG")


def _build_gallery_note(
    true_label: str,
    model_results: dict[str, tuple[str, float, str]],
) -> str:
    cnn_p, cnn_c, _ = model_results["CNN_Scratch"]
    mnv_p, mnv_c, _ = model_results["MobileNetV2"]
    r18_p, r18_c, _ = model_results["ResNet18"]
    res_p, res_c, _ = model_results["ResNet50"]
    summary = (
        f"MobileNetV2: {mnv_p} ({mnv_c:.1%}); "
        f"ResNet18: {r18_p} ({r18_c:.1%}); "
        f"ResNet50: {res_p} ({res_c:.1%}); "
        f"CNN_Scratch: {cnn_p} ({cnn_c:.1%})."
    )
    if mnv_p == true_label and r18_p == true_label and res_p == true_label and cnn_p == true_label:
        return f"Cả 4 mô hình đều nhận diện đúng '{true_label}', vùng đỏ tập trung vào chủ thể và dụng cụ đặc trưng. {summary}"
    if mnv_p == true_label and r18_p == true_label and res_p == true_label and cnn_p != true_label:
        return f"Cả 3 mô hình Transfer Learning tập trung đúng vào chủ thể '{true_label}', trong khi CNN_Scratch nhầm sang '{cnn_p}'. {summary}"
    if mnv_p != true_label and (res_p == true_label or r18_p == true_label):
        return f"Ca khó ({mnv_c:.1%}): MobileNetV2 nhầm '{true_label}' sang '{mnv_p}', trong khi mô hình ResNet vẫn nhận diện đúng. {summary}"
    return f"Ca khó biên phân loại: các mô hình bị nhiễu bối cảnh/dụng cụ khi phân biệt '{true_label}' với '{mnv_p}'. {summary}"


def generate_gallery(args: argparse.Namespace) -> int:
    import tensorflow as tf

    labels = TypeAdapter(list[str]).validate_json(
        args.labels.read_text(encoding="utf-8-sig"), strict=True,
    )
    items: list[tuple[int, str, str, bytes]] = []
    for idx, (out_name, rel_path, true_label) in enumerate(GALLERY_CASES, start=1):
        src_path = PROJECT_ROOT / rel_path
        if not src_path.is_file():
            raise ValueError(f"Gallery source image not found: {src_path}")
        if true_label not in labels:
            raise ValueError(f"Gallery true label {true_label!r} not in labels.json")
        items.append((idx, out_name, true_label, src_path.read_bytes()))

    model_specs = (
        ("CNN_Scratch", PROJECT_ROOT / "models/cnn_scratch_best.keras", "none"),
        ("MobileNetV2", PROJECT_ROOT / "backend/models/best_model.keras", "mobilenet_v2"),
        ("ResNet18", PROJECT_ROOT / "models/ResNet18_finetune_best.keras", "resnet18"),
        ("ResNet50", PROJECT_ROOT / "models/ResNet50_finetune_best.keras", "resnet50"),
    )
    per_image_results: dict[int, dict[str, tuple[str, float, str]]] = {idx: {} for idx, _, _, _ in items}
    for model_name, ckpt_path, preprocess_mode in model_specs:
        if not ckpt_path.is_file():
            raise ValueError(f"Model checkpoint missing: {ckpt_path}")
        tf.keras.backend.clear_session()
        build_gradcam_graph.cache_clear()
        model = load_keras_model(ckpt_path)
        try:
            for idx, _, _, raw_bytes in items:
                res = explain_image(raw_bytes, model, labels, args.threshold, preprocess=preprocess_mode)
                per_image_results[idx][model_name] = (
                    res.explanation.label,
                    float(res.explanation.confidence),
                    res.explanation.overlay_png_base64,
                )
        finally:
            del model

    manifest: list[dict[str, str]] = []
    for idx, out_name, true_label, raw_bytes in items:
        results_for_img = per_image_results[idx]
        out_path = args.output_dir / out_name
        _compose_gallery_panel(idx, true_label, raw_bytes, results_for_img, args.panel_size, out_path)
        mnv_pred, _, _ = results_for_img["MobileNetV2"]
        manifest.append({
            "image": out_name,
            "true": true_label,
            "pred": mnv_pred,
            "note": _build_gallery_note(true_label, results_for_img),
        })
        print(f"Generated {out_path} (true={true_label}, mnv2={mnv_pred})", flush=True)

    args.manifest.parent.mkdir(parents=True, exist_ok=True)
    args.manifest.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"Wrote {args.manifest} ({len(manifest)} entries)", flush=True)
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gallery", action="store_true", help="Generate 12 3-model Grad-CAM gallery PNGs and manifest")
    parser.add_argument("--output-dir", type=Path, default=BACKEND / "data/insights")
    parser.add_argument("--manifest", type=Path, default=BACKEND / "data/gradcam_gallery.json")
    parser.add_argument("--labels", type=Path, default=BACKEND / "models/labels.json")
    parser.add_argument("--threshold", type=float, default=0.60)
    parser.add_argument("--panel-size", type=int, default=280)
    return parser.parse_args()


def main() -> int:
    # Windows terminals and redirected output may otherwise default to cp1252.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    args = parse_args()
    if args.gallery:
        return generate_gallery(args)

    cv = _load_cv2()
    config = Settings()
    camera = cv.VideoCapture(0)
    title = "SportSnap - SPACE: chup | Q: thoat"
    try:
        if not camera.isOpened():
            print("Không mở được webcam 0. Kiểm tra quyền camera hoặc ứng dụng đang sử dụng camera.", file=sys.stderr)
            return 1
        print("SPACE: chụp và so sánh A/B/C. Q: thoát. Chọn cửa sổ preview trước khi nhấn phím.", flush=True)
        while True:
            ok, frame = camera.read()
            if not ok or frame is None:
                print("Không đọc được hình ảnh từ webcam. Vui lòng mở lại camera.", file=sys.stderr)
                return 1
            cv.imshow(title, frame)
            key = cv.waitKey(1) & 0xFF
            if key in (ord("q"), ord("Q")):
                return 0
            if cv.getWindowProperty(title, cv.WND_PROP_VISIBLE) < 1:
                return 0
            if key == ord(" "):
                print("Đang nạp mô hình và so sánh frame…", flush=True)
                try:
                    compare_capture(frame.copy(), config)
                except APIError as exc:
                    print(f"Không thể xử lý frame: {exc.body.error.message}", file=sys.stderr)
                except (OSError, ValueError, RuntimeError, ImportError, cv.error) as exc:
                    print(f"Không thể so sánh frame: {exc}", file=sys.stderr)
    except cv.error:
        print("Không thể mở preview OpenCV. Cần opencv-python có giao diện và phiên desktop.", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 0
    finally:
        camera.release()
        cv.destroyAllWindows()


if __name__ == "__main__":
    raise SystemExit(main())
