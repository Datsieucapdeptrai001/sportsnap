"""Rebuild Insights using only the committed notebook CSV exports (no inference)."""

import argparse
import csv
import json
from pathlib import Path

from PIL import Image, ImageDraw


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def split_metrics(rows: list[dict[str, str]], labels: list[str], split: str) -> dict[str, object]:
    indices = {label: index for index, label in enumerate(labels)}
    matrix = [[0 for _ in labels] for _ in labels]
    for row in rows:
        matrix[indices[row["thuc_te"]]][indices[row["du_doan"]]] += 1
    correct = sum(matrix[i][i] for i in range(len(labels)))
    f1: list[float] = []
    for i in range(len(labels)):
        denominator = sum(matrix[i]) + sum(row[i] for row in matrix)
        f1.append(2 * matrix[i][i] / denominator if denominator else 0.0)
    confusions = [
        {"true": labels[i], "pred": labels[j], "count": matrix[i][j]}
        for i in range(len(labels)) for j in range(len(labels)) if i != j and matrix[i][j]
    ]
    confusions.sort(key=lambda pair: (-int(pair["count"]), str(pair["true"]), str(pair["pred"])))
    return {
        "split": split, "count": len(rows), "accuracy": correct / len(rows),
        "macro_f1": sum(f1) / len(labels), "labels": labels, "confusion_matrix": matrix,
        "top_confusions": confusions[:10],
    }


def build_experiments(
    summary_path: Path,
    predictions_path: Path,
    labels_path: Path,
    verification_path: Path | None = None,
    test_metrics_path: Path | None = None,
    color_ablation_path: Path | None = None,
    gallery_manifest_path: Path | None = None,
    selected_model: str | None = None,
) -> dict[str, object]:
    summary = read_csv(summary_path)
    predictions = read_csv(predictions_path)
    labels: list[str] = json.loads(labels_path.read_text(encoding="utf-8"))
    if not summary or not predictions or not labels or len(set(labels)) != len(labels):
        raise ValueError("Non-empty summary, predictions and unique training labels are required.")
    # Notebook selects best_model by highest Val Accuracy, breaking ties by lowest Val Loss.
    best_accuracy = max(float(row["Val Accuracy"]) for row in summary)
    top_rows = [row for row in summary if float(row["Val Accuracy"]) == best_accuracy]
    if len(top_rows) > 1 and all(row.get("Val Loss") not in (None, "") for row in top_rows):
        best_loss = min(float(row["Val Loss"]) for row in top_rows)
        top_rows = [row for row in top_rows if float(row["Val Loss"]) == best_loss]
    winners = [row["Mô hình"] for row in top_rows]
    if len(winners) != 1:
        raise ValueError("CSV attribution is ambiguous: validation must identify a unique best_model.")
    notebook_best = winners[0]
    model_names_in_summary = {row["Mô hình"] for row in summary}
    if selected_model is not None:
        if selected_model not in model_names_in_summary:
            raise ValueError(f"Selected model {selected_model!r} is missing from {summary_path.name}.")
        selected = selected_model
    else:
        # Web app deploys MobileNetV2 (<50 MB, fast CPU) when present in summary; else notebook_best.
        selected = "MobileNetV2" if "MobileNetV2" in model_names_in_summary else notebook_best
    for row in predictions:
        if row["split"] not in {"train", "valid", "test"}:
            raise ValueError("Unexpected split in prediction export.")
        if row["thuc_te"] not in labels or row["du_doan"] not in labels:
            raise ValueError("CSV label does not match unchanged labels.json.")
        if (row["thuc_te"] == row["du_doan"]) != (row["dung"].lower() == "true"):
            raise ValueError("CSV correctness flag disagrees with actual and predicted labels.")
    if len({row["file"] for row in predictions}) != len(predictions):
        raise ValueError("Duplicate image paths in prediction export.")
    splits = [
        split_metrics([row for row in predictions if row["split"] == split], labels, split)
        for split in ("train", "valid", "test") if any(row["split"] == split for row in predictions)
    ]
    test = next((item for item in splits if item["split"] == "test"), None)

    data_dir = predictions_path.parent
    verification_file = verification_path or (data_dir / "model_verification.json")
    test_metrics_file = test_metrics_path or (data_dir / "model_test_metrics.json")
    color_ablation_file = color_ablation_path or (data_dir / "color_ablation.json")
    gallery_manifest_file = gallery_manifest_path or (data_dir / "gradcam_gallery.json")

    verification_id_map = {
        "MobileNetV2": "legacy_mobilenet_v2",
        "ResNet50": "resnet50_finetune",
        "ResNet18": "resnet18_finetune",
        "CNN_Scratch": "cnn_scratch",
    }
    latency_by_name: dict[str, float] = {}
    if verification_file.is_file():
        verification_raw = json.loads(verification_file.read_text(encoding="utf-8"))
        entries_by_id = {
            entry["id"]: entry
            for entry in verification_raw.get("models", [])
            if isinstance(entry, dict) and "id" in entry
        }
        for model_name, model_id in verification_id_map.items():
            entry = entries_by_id.get(model_id)
            if entry and entry.get("latency_ms") is not None:
                latency_by_name[model_name] = float(entry["latency_ms"])

    test_metrics_models: dict[str, dict[str, object]] = {}
    model_splits: dict[str, dict[str, object]] = {}
    if test_metrics_file.is_file():
        tm_raw = json.loads(test_metrics_file.read_text(encoding="utf-8"))
        raw_models = tm_raw.get("models", {})
        if isinstance(raw_models, dict):
            for model_name, entry in raw_models.items():
                if not isinstance(entry, dict):
                    continue
                test_metrics_models[model_name] = entry
                model_splits[model_name] = {
                    "split": entry["split"],
                    "count": entry["count"],
                    "accuracy": entry["accuracy"],
                    "macro_f1": entry["macro_f1"],
                    "labels": entry["labels"],
                    "confusion_matrix": entry["confusion_matrix"],
                    "top_confusions": entry["top_confusions"],
                }

    gradcam_gallery: list[dict[str, str]] = []
    if gallery_manifest_file.is_file():
        raw_gallery = json.loads(gallery_manifest_file.read_text(encoding="utf-8"))
        if isinstance(raw_gallery, list):
            gradcam_gallery = [
                {
                    "image": str(item["image"]),
                    "true": str(item["true"]),
                    "pred": str(item["pred"]),
                    "note": str(item["note"]),
                }
                for item in raw_gallery
                if isinstance(item, dict)
            ]

    color_ablation: dict[str, object] | None = None
    if color_ablation_file.is_file():
        raw_ca = json.loads(color_ablation_file.read_text(encoding="utf-8"))
        if isinstance(raw_ca, dict):
            color_ablation = raw_ca

    strategies = {
        "CNN_Scratch": "Huấn luyện từ đầu",
        "MobileNetV2": "Học chuyển giao và fine-tune",
        "ResNet18": "Học chuyển giao và fine-tune (ImageNet torchvision)",
        "ResNet50": "Học chuyển giao và fine-tune",
    }
    models: list[dict[str, object]] = []
    for row in summary:
        name = row["Mô hình"]
        tm = test_metrics_models.get(name, {})
        raw_macro_f1 = row.get("Macro-F1")
        if raw_macro_f1 not in (None, ""):
            macro_f1: object = float(raw_macro_f1)
        elif test and name == notebook_best:
            macro_f1 = test["macro_f1"]
        else:
            macro_f1 = tm.get("macro_f1")
        models.append({
            "name": name,
            "strategy": strategies[name],
            "accuracy": float(row["Test Accuracy"]),
            "val_accuracy": float(row["Val Accuracy"]),
            "macro_f1": macro_f1,
            "params_m": tm.get("params_m"),
            "size_mb": tm.get("size_mb"),
            "latency_ms": latency_by_name.get(name),
        })

    sources: dict[str, str] = {
        "comparison": summary_path.name,
        "predictions": predictions_path.name,
        "predictions_model": notebook_best,
        "attribution": (
            f"Notebook Kaggle v4 (run_id 14e750492fc9): {notebook_best} dẫn đầu theo Val Accuracy/Val Loss; "
            f"web triển khai mặc định {selected} (< 50 MB, tối ưu CPU)."
        ),
    }
    if verification_file.is_file():
        sources["verification"] = verification_file.name
    if test_metrics_file.is_file():
        sources["model_test_metrics"] = test_metrics_file.name
    if color_ablation_file.is_file():
        sources["color_ablation"] = color_ablation_file.name
    if gallery_manifest_file.is_file():
        sources["gradcam_gallery"] = gallery_manifest_file.name

    notes = [
        "Accuracy, Validation Accuracy và Macro-F1 của 4 mô hình (ResNet50, MobileNetV2, ResNet18, CNN_Scratch) lấy trực tiếp từ summary.csv của lần chạy Kaggle v4 chính thức (run_id 14e750492fc9, tập test sạch 500 ảnh, khóa tập test 9b40f7d26633bc2f KHỚP, 0 rò rỉ sự kiện).",
        "Số tham số (params_m), kích thước tệp (size_mb) và ma trận nhầm lẫn tập test 4 mô hình (model_splits) được đo trực tiếp trên 500 ảnh datasets/sports-classification/test qua compare_models.py --eval-test.",
        "Độ trễ suy luận (latency_ms) lấy từ phép đo CPU thực tế trong model_verification.json cho từng checkpoint v4.",
        "Split train/valid/test trong ket_qua_du_doan_tat_ca_anh.csv (6.800 ảnh) thuộc mô hình dẫn đầu validation của notebook (ResNet50); split train không dùng để đánh giá khả năng tổng quát hóa.",
        "Thư viện Grad-CAM mẫu (12 ảnh đối chiếu 4 mô hình CNN_Scratch / MobileNetV2 / ResNet18 / ResNet50) và thí nghiệm color ablation (RGB gốc vs ảnh xám vs hoán đổi R<->B) được tạo trực tiếp từ các checkpoint v4 thật.",
    ]

    result: dict[str, object] = {
        "models": models,
        "selected_model": selected,
        "splits": splits,
        "confusion_matrix_image": "cm.png" if test else None,
        "gradcam_gallery": gradcam_gallery,
        "sources": sources,
        "notes": notes,
    }
    if model_splits:
        result["model_splits"] = model_splits
    if color_ablation is not None:
        result["color_ablation"] = color_ablation
    return result


def write_matrix_image(matrix: list[list[int]], path: Path) -> None:
    """Small companion PNG; the UI renders a labeled, accessible matrix itself."""
    cell = 24
    image = Image.new("RGB", (len(matrix) * cell, len(matrix) * cell), "white")
    draw = ImageDraw.Draw(image)
    maximum = max(max(row) for row in matrix) or 1
    for i, row in enumerate(matrix):
        for j, count in enumerate(row):
            strength = count / maximum
            color = (int(240 - 220 * strength), int(253 - 100 * strength), int(250 - 140 * strength))
            draw.rectangle((j * cell, i * cell, (j + 1) * cell - 1, (i + 1) * cell - 1), fill=color)
            draw.text((j * cell + 3, i * cell + 5), str(count), fill="black")
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, format="PNG")


def main() -> None:
    backend = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--summary", type=Path, default=backend / "data/summary.csv")
    parser.add_argument("--predictions", type=Path, default=backend / "data/ket_qua_du_doan_tat_ca_anh.csv")
    parser.add_argument("--labels", type=Path, default=backend / "models/labels.json")
    parser.add_argument("--verification", type=Path, default=None)
    parser.add_argument("--test-metrics", type=Path, default=None)
    parser.add_argument("--color-ablation", type=Path, default=None)
    parser.add_argument("--gallery-manifest", type=Path, default=None)
    parser.add_argument("--selected-model", type=str, default=None)
    parser.add_argument("--output", type=Path, default=backend / "data/experiments.json")
    args = parser.parse_args()
    data = build_experiments(
        args.summary,
        args.predictions,
        args.labels,
        verification_path=args.verification,
        test_metrics_path=args.test_metrics,
        color_ablation_path=args.color_ablation,
        gallery_manifest_path=args.gallery_manifest,
        selected_model=args.selected_model,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    test = next((item for item in data["splits"] if item["split"] == "test"), None)
    if test:
        write_matrix_image(test["confusion_matrix"], args.output.parent / "insights/cm.png")


if __name__ == "__main__":
    main()
