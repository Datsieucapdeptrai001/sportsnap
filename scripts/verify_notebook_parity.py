"""Read-only Notebook vs Web Parity & Confidence Threshold Audit for SportSnap.

Never modifies model weights, labels, preprocessing, or datasets.
Proves the root cause of minor confidence/label differences between the offline
Kaggle Notebook export CSV (`tf.io.decode_image` + `INTEGER_FAST` IDCT) and the
live Web API (`PIL.Image.open` / `libjpeg-turbo` `INTEGER_ACCURATE` + `exif_transpose`),
and reports confidence-threshold trade-offs across `valid`, `test`, and `anh-ngoai`.
"""

from __future__ import annotations

import csv
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
import tensorflow as tf
from tensorflow.keras.applications.mobilenet_v2 import preprocess_input


PROJECT_ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = PROJECT_ROOT / "backend/models/best_model.keras"
KAGGLE_MODEL_PATH = PROJECT_ROOT / "all_sportsnap_outputs/kaggle_2026-11-22/models/MobileNetV2_deploy.keras"
LABELS_PATH = PROJECT_ROOT / "backend/models/labels.json"
CSV_PATH = PROJECT_ROOT / "backend/data/ket_qua_du_doan_tat_ca_anh.csv"

VALID_DIR = PROJECT_ROOT / "datasets/sports-classification/valid"
TEST_DIR = PROJECT_ROOT / "datasets/sports-classification/test"
EXT_DIR = PROJECT_ROOT / "datasets/anh-ngoai"

VALID_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run_pil_split(
    split_dir: Path,
    model: tf.keras.Model,
    labels: list[str],
) -> list[dict[str, object]]:
    batch_imgs: list[np.ndarray] = []
    meta: list[tuple[str, Path]] = []
    for expected in labels:
        class_dir = split_dir / expected
        if not class_dir.is_dir():
            continue
        for img_path in sorted(class_dir.iterdir()):
            if img_path.suffix.lower() not in VALID_EXTS:
                continue
            with Image.open(img_path) as im:
                im_rgb = ImageOps.exif_transpose(im).convert("RGB").resize((224, 224), Image.BILINEAR)
                batch_imgs.append(preprocess_input(np.asarray(im_rgb, dtype=np.float32)))
            meta.append((expected, img_path))

    probs = model.predict(np.stack(batch_imgs, axis=0), batch_size=64, verbose=0)
    rows: list[dict[str, object]] = []
    for (expected, img_path), prob in zip(meta, probs):
        idx = int(prob.argmax())
        rows.append(
            {
                "expected": expected,
                "pred": labels[idx],
                "conf": float(prob[idx]),
                "correct": labels[idx] == expected,
                "file": str(img_path.relative_to(PROJECT_ROOT)),
            }
        )
    return rows


def print_threshold_table(name: str, rows: list[dict[str, object]]) -> None:
    acc = sum(bool(r["correct"]) for r in rows) / len(rows) * 100.0
    print(f"\n=== {name} (top-1 accuracy = {sum(bool(r['correct']) for r in rows)}/{len(rows)} = {acc:.2f}%) ===")
    base_wrong = sum((not bool(r["correct"])) and float(r["conf"]) >= 0.60 for r in rows)
    base_right_gated = sum(bool(r["correct"]) and float(r["conf"]) < 0.60 for r in rows)
    print(f"{'Tau':>6} | {'Wrong>=Tau':>10} | {'WrongReduced':>12} | {'Right<Tau(Gated)':>16} | {'ExtraRightGated':>15} | {'AutoAR Precision':>16}")
    for tau in (0.60, 0.65, 0.68, 0.70, 0.72, 0.75, 0.80):
        wrong = sum((not bool(r["correct"])) and float(r["conf"]) >= tau for r in rows)
        right_gated = sum(bool(r["correct"]) and float(r["conf"]) < tau for r in rows)
        right_pass = sum(bool(r["correct"]) and float(r["conf"]) >= tau for r in rows)
        precision = right_pass / (right_pass + wrong) * 100.0 if (right_pass + wrong) else 100.0
        print(
            f"{tau:6.2f} | {wrong:10d} | {base_wrong - wrong:12d} | {right_gated:16d} | "
            f"{right_gated - base_right_gated:+15d} | {precision:15.2f}%"
        )


def main() -> None:
    best_sha = sha256_file(MODEL_PATH)
    print(f"backend/models/best_model.keras SHA-256 : {best_sha}")
    if KAGGLE_MODEL_PATH.is_file():
        kaggle_sha = sha256_file(KAGGLE_MODEL_PATH)
        print(f"Kaggle MobileNetV2_deploy.keras SHA-256 : {kaggle_sha}")
        print(f"Model weights identical                : {best_sha == kaggle_sha}")

    labels: list[str] = json.loads(LABELS_PATH.read_text(encoding="utf-8"))
    model = tf.keras.models.load_model(MODEL_PATH, compile=False)

    # 1. Compare TF decode pipeline vs Kaggle CSV on all 500 test images
    with CSV_PATH.open(encoding="utf-8-sig", newline="") as fp:
        csv_test = [row for row in csv.DictReader(fp) if row["split"] == "test"]

    tf_batch: list[np.ndarray] = []
    pil_batch: list[np.ndarray] = []
    for row in csv_test:
        rel_name = Path(row["file"].replace("\\", "/")).name
        img_path = TEST_DIR / row["thuc_te"] / rel_name
        raw = img_path.read_bytes()

        im_tf = tf.image.decode_image(raw, channels=3, expand_animations=False)
        im_tf = tf.image.resize(im_tf, (224, 224), method="bilinear", antialias=False)
        tf_batch.append(preprocess_input(im_tf.numpy()))

        with Image.open(img_path) as im_pil:
            im_rgb = ImageOps.exif_transpose(im_pil).convert("RGB").resize((224, 224), Image.BILINEAR)
            pil_batch.append(preprocess_input(np.asarray(im_rgb, dtype=np.float32)))

    tf_probs = model.predict(np.stack(tf_batch, axis=0), batch_size=64, verbose=0)
    pil_probs = model.predict(np.stack(pil_batch, axis=0), batch_size=64, verbose=0)

    tf_same = 0
    tf_max_diff = 0.0
    pil_same = 0
    pil_max_diff = 0.0
    for row, tp, pp in zip(csv_test, tf_probs, pil_probs):
        if labels[int(tp.argmax())] == row["du_doan"]:
            tf_same += 1
        tf_max_diff = max(tf_max_diff, abs(round(float(tp.max()) * 100, 1) - float(row["do_tin_cay"])) / 100.0)
        if labels[int(pp.argmax())] == row["du_doan"]:
            pil_same += 1
        pil_max_diff = max(pil_max_diff, abs(float(pp.max()) - float(row["do_tin_cay"]) / 100.0))

    print(f"\n500-image Test Parity (TF decode vs Notebook CSV)  : {tf_same}/500 labels match, max rounded diff = {tf_max_diff:.5f}")
    print(f"500-image Test Parity (PIL decode vs Notebook CSV) : {pil_same}/500 labels match, max diff = {pil_max_diff:.5f}")

    # 2. Threshold sweep across valid (300), test (500), and anh-ngoai (100)
    val_rows = run_pil_split(VALID_DIR, model, labels)
    test_rows = run_pil_split(TEST_DIR, model, labels)
    ext_rows = run_pil_split(EXT_DIR, model, labels)

    print_threshold_table("VALID (n=300)", val_rows)
    print_threshold_table("TEST (n=500)", test_rows)
    print_threshold_table("ANH-NGOAI (n=100)", ext_rows)
    print_threshold_table("TEST + ANH-NGOAI (n=600)", test_rows + ext_rows)


if __name__ == "__main__":
    main()
