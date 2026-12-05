"""Automatic model verification and registry validation CLI for SportSnap.

Evaluates all models against the official test set (datasets/sports-classification/test),
determines verification status (verified if accuracy >= 0.90, else experimental),
selects the optimal default model according to the 4-tier rule,
and caches the results to backend/data/model_verification.json.
"""

from __future__ import annotations

from dataclasses import asdict
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
import sys
import time
from typing import Any

import numpy as np
from PIL import Image, ImageOps

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT / "backend") not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT / "backend"))
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app.core.config import PROJECT_ROOT, Settings
from app.models_config import MODEL_MANIFESTS, ModelManifest

logger = logging.getLogger(__name__)

CACHE_PATH = PROJECT_ROOT / "backend" / "data" / "model_verification.json"
TEST_DATASET_PATH = PROJECT_ROOT / "datasets" / "sports-classification" / "test"
VALID_DATASET_PATH = PROJECT_ROOT / "datasets" / "sports-classification" / "valid"
EXTERNAL_DATASET_PATH = PROJECT_ROOT / "datasets" / "anh-ngoai"


RESNET18_IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
RESNET18_IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def preprocess_image_array(image: Image.Image, preprocess: str) -> np.ndarray:
    """Preprocess PIL image into 4D numpy batch matching model requirements."""
    image = ImageOps.exif_transpose(image).convert("RGB").resize((224, 224), Image.BILINEAR)
    arr = np.array(image, dtype=np.float32)

    if preprocess == "mobilenet_v2":
        from tensorflow.keras.applications.mobilenet_v2 import preprocess_input

        arr = preprocess_input(arr)
    elif preprocess == "resnet50":
        from tensorflow.keras.applications.resnet50 import preprocess_input

        arr = preprocess_input(arr)
    elif preprocess == "resnet18":
        arr = (arr / np.float32(255.0) - RESNET18_IMAGENET_MEAN) / RESNET18_IMAGENET_STD
    elif preprocess == "none":
        # CNN_Scratch already includes Rescaling(1/255) as its first layer.
        pass
    else:
        raise ValueError(f"Unsupported preprocess mode: {preprocess}")

    return np.expand_dims(arr, axis=0)


def evaluate_dataset(
    model: Any,
    class_names: list[str],
    preprocess: str,
    dataset_dir: Path,
    measure_latency: bool = False,
) -> tuple[float, float, int, int]:
    """Evaluates a model over a folder-per-class dataset.

    Returns (accuracy, avg_latency_ms, correct_count, total_count).
    """
    if not dataset_dir.is_dir():
        return 0.0, 0.0, 0, 0

    image_paths: list[tuple[Path, str]] = []
    for sport_dir in sorted(dataset_dir.iterdir()):
        if not sport_dir.is_dir():
            continue
        expected_class = sport_dir.name.strip()
        for f in sorted(sport_dir.iterdir()):
            if f.is_file() and f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}:
                image_paths.append((f, expected_class))

    if not image_paths:
        return 0.0, 0.0, 0, 0

    batches: list[np.ndarray] = []
    expected_classes: list[str] = []
    for path, expected_class in image_paths:
        with Image.open(path) as img:
            batches.append(preprocess_image_array(img, preprocess))
        expected_classes.append(expected_class.lower().strip())

    x_all = np.concatenate(batches, axis=0)
    preds_all = np.asarray(model.predict(x_all, batch_size=32, verbose=0), dtype=np.float32)

    correct = 0
    total = len(expected_classes)
    for row_idx, exp_cls in enumerate(expected_classes):
        top_idx = int(np.argmax(preds_all[row_idx]))
        predicted_name = class_names[top_idx].lower().strip()
        if predicted_name == exp_cls or (predicted_name == "canoe slamon" and exp_cls == "canoe slalom"):
            correct += 1

    avg_latency = 0.0
    if measure_latency and total > 0:
        # Warm up 2 single-image calls, then average 30 real single-image CPU inferences.
        for warm_i in range(min(2, total)):
            model(x_all[warm_i:warm_i + 1], training=False)
        latencies: list[float] = []
        n_bench = min(30, total)
        step = max(1, total // n_bench)
        sample_indices = list(range(0, total, step))[:n_bench]
        for idx in sample_indices:
            single = x_all[idx:idx + 1]
            t0 = time.perf_counter()
            model(single, training=False)
            t1 = time.perf_counter()
            latencies.append((t1 - t0) * 1000.0)
        avg_latency = float(np.mean(latencies)) if latencies else 0.0

    acc = correct / total if total > 0 else 0.0
    return acc, avg_latency, correct, total


def verify_all_models(
    force_reevaluate: bool = False,
    include_full_splits: bool = False,
) -> dict[str, Any]:
    """Runs verification on all manifests and writes cached JSON."""
    from tensorflow.keras.models import load_model

    results: list[dict[str, Any]] = []

    for manifest in MODEL_MANIFESTS:
        model_path = manifest.resolve_model_path()
        labels_path = manifest.resolve_labels_path()

        if not model_path.is_file() or not labels_path.is_file():
            results.append({
                "id": manifest.id,
                "display_name": manifest.display_name,
                "file_path": manifest.model_rel_path,
                "preprocess": manifest.preprocess,
                "status": "missing",
                "test_accuracy": 0.0,
                "valid_accuracy": 0.0,
                "external_accuracy": 0.0,
                "latency_ms": 0.0,
                "error": "Model or labels file not found",
            })
            continue

        class_names = manifest.load_class_names()
        import tensorflow as tf

        tf.keras.backend.clear_session()
        model = load_model(model_path, compile=False)

        # Unit verification
        output_dim = model.output_shape[-1]
        if len(class_names) != output_dim:
            raise ValueError(
                f"Model {manifest.id} output shape {output_dim} does not match {len(class_names)} labels"
            )

        # Test set evaluation
        test_acc, latency, correct, total = evaluate_dataset(
            model, class_names, manifest.preprocess, TEST_DATASET_PATH, measure_latency=True
        )

        valid_acc = 0.0
        ext_acc = 0.0

        if include_full_splits:
            valid_acc, _, _, _ = evaluate_dataset(
                model, class_names, manifest.preprocess, VALID_DATASET_PATH
            )
            ext_acc, _, _, _ = evaluate_dataset(
                model, class_names, manifest.preprocess, EXTERNAL_DATASET_PATH
            )
        print(
            f"  verified {manifest.id:24s} | test={test_acc:.4f} ({correct}/{total}) | "
            f"valid={valid_acc:.4f} | ext={ext_acc:.4f} | latency={latency:.1f}ms",
            flush=True,
        )
        del model

        status = "verified" if test_acc >= 0.90 else "experimental"

        results.append({
            "id": manifest.id,
            "display_name": manifest.display_name,
            "file_path": manifest.model_rel_path,
            "preprocess": manifest.preprocess,
            "class_count": len(class_names),
            "status": status,
            "test_accuracy": round(test_acc, 4),
            "valid_accuracy": round(valid_acc, 4),
            "external_accuracy": round(ext_acc, 4),
            "test_correct": correct,
            "test_total": total,
            "latency_ms": round(latency, 2),
            "temperature": manifest.temperature,
            "tau_high": manifest.tau_high,
            "tau_low": manifest.tau_low,
        })

    # 4-tier default model ranking rule:
    # 1. status == "verified"
    # 2. highest validation accuracy
    # 3. highest external accuracy
    # 4. lowest latency
    verified_models = [r for r in results if r["status"] == "verified"]
    if verified_models:
        verified_models.sort(
            key=lambda r: (
                r["valid_accuracy"],
                r["external_accuracy"],
                -r["latency_ms"],
            ),
            reverse=True,
        )
        default_model_id = verified_models[0]["id"]
    else:
        default_model_id = "legacy_mobilenet_v2"

    payload = {
        "verified_at": datetime.now(timezone.utc).isoformat(),
        "default_model_id": default_model_id,
        "models": results,
    }

    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return payload


def get_cached_or_verify(config: Settings | None = None) -> dict[str, Any]:
    """Loads cached verification if available, otherwise executes verification."""
    if CACHE_PATH.is_file():
        try:
            return json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            logger.warning("Corrupted model verification cache, regenerating...")
    return verify_all_models()


if __name__ == "__main__":
    print("=== SportSnap Model Verification CLI ===")
    include_splits = "--full" in sys.argv
    data = verify_all_models(include_full_splits=include_splits)

    print(f"\nDefault Selected Model: {data['default_model_id']}\n")
    print(
        f"{'Model ID':<24} | {'Status':<12} | {'Test Acc':<8} | {'Valid Acc':<9} | {'Ext Acc':<7} | {'Latency':<8} | {'Preprocess'}"
    )
    print("-" * 92)
    for m in data["models"]:
        print(
            f"{m['id']:<24} | {m['status']:<12} | {m['test_accuracy'] * 100:>6.1f}% | {m['valid_accuracy'] * 100:>7.1f}% | {m['external_accuracy'] * 100:>5.1f}% | {m['latency_ms']:>6.1f}ms | {m['preprocess']}"
        )
    print(f"\nSaved verification cache to: {CACHE_PATH}")
