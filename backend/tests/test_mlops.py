"""Tests for Phase 3 calibration, model registry versioning, and incremental retraining."""

from __future__ import annotations

from pathlib import Path
import sys

import numpy as np
from PIL import Image
import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from sportsnap_lib.calibration import compute_ece, fit_temperature  # noqa: E402
from sportsnap_lib.config import LibrarySettings  # noqa: E402
from sportsnap_lib.db import init_db, set_image_label, utc_now_iso  # noqa: E402
from sportsnap_lib.registry import (  # noqa: E402
    get_active_version,
    list_versions,
    promote_version,
    register_version,
)
from sportsnap_lib.retrain import retrain_from_corrections  # noqa: E402


def test_temperature_scaling_reduces_overconfident_nll() -> None:
    # Overconfident logits-like probabilities (often wrong at 0.98)
    probs = np.array(
        [
            [0.98, 0.02],
            [0.98, 0.02],
            [0.02, 0.98],
            [0.95, 0.05],  # wrong
            [0.05, 0.95],  # wrong
        ],
        dtype=np.float32,
    )
    y_true = np.array([0, 0, 1, 1, 0], dtype=np.int64)
    report = fit_temperature(probs, y_true)
    assert report.temperature > 1.0
    assert report.nll_after <= report.nll_before
    assert report.ece_after < report.ece_before
    assert compute_ece(probs, y_true) == pytest.approx(report.ece_before, abs=1e-4)


def test_retrain_from_human_corrections_and_rollback(tmp_path: Path) -> None:
    import tensorflow as tf

    data_dir = tmp_path / "data"
    settings = LibrarySettings(
        project_root=tmp_path,
        data_dir=data_dir,
        db_path=data_dir / "library.db",
        index_dir=data_dir / "index",
        thumbs_dir=data_dir / "thumbs",
        registry_dir=data_dir / "models_registry",
        source_model_path=tmp_path / "models" / "ResNet50_finetune_best.keras",
        source_labels_path=tmp_path / "models" / "labels.json",
        train_dir=tmp_path / "missing_train",
        valid_dir=tmp_path / "missing_valid",
        test_dir=tmp_path / "missing_test",
    )
    settings.ensure_dirs()

    # Tiny 2-class flat CNN model for fast CPU smoke test
    inputs = tf.keras.Input(shape=(224, 224, 3))
    x = tf.keras.layers.Rescaling(1.0 / 255)(inputs)
    x = tf.keras.layers.Conv2D(4, 3, activation="relu")(x)
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    outputs = tf.keras.layers.Dense(2, activation="softmax")(x)
    tiny_model = tf.keras.Model(inputs, outputs)

    v1_dir = settings.registry_dir / "v1"
    v1_dir.mkdir(parents=True, exist_ok=True)
    v1_ckpt = v1_dir / "tiny.keras"
    v1_lbls = v1_dir / "labels.json"
    tiny_model.save(v1_ckpt)
    v1_lbls.write_text('["archery", "boxing"]', encoding="utf-8")

    img1 = tmp_path / "c1.jpg"
    img2 = tmp_path / "c2.jpg"
    Image.new("RGB", (64, 64), (200, 10, 10)).save(img1)
    Image.new("RGB", (64, 64), (10, 10, 200)).save(img2)

    conn = init_db(settings.db_path)
    try:
        register_version(
            conn,
            version="v1",
            parent=None,
            train_set_hash=None,
            n_corrections_used=0,
            metrics={},
            temperature=1.0,
            tau_high=0.60,
            tau_low=0.35,
            preprocess="none",
            backbone="tiny",
            checkpoint_path=v1_ckpt,
            labels_path=v1_lbls,
            activate=True,
        )
        now = utc_now_iso()
        for idx, (path, lbl) in enumerate([(img1, "archery"), (img2, "boxing")], start=1):
            cur = conn.execute(
                "INSERT INTO images (path, sha1, width, height, taken_at, added_at, thumb_path) "
                "VALUES (?, ?, 64, 64, NULL, ?, ?)",
                (str(path), f"sha{idx}", now, str(path)),
            )
            set_image_label(conn, int(cur.lastrowid), lbl, "human")
        conn.commit()

        v2 = retrain_from_corrections(
            conn,
            settings,
            epochs=1,
            batch_size=2,
            replay_per_class=0,
            correction_repeat=1,
            activate=True,
        )
        assert v2.version == "v2"
        assert v2.parent == "v1"
        assert v2.n_corrections_used == 2
        assert v2.is_active is True
        assert v2.checkpoint_path.is_file()

        versions = list_versions(conn)
        assert [v.version for v in versions] == ["v2", "v1"]

        # Rollback back to v1
        rolled = promote_version(conn, "v1")
        assert rolled.version == "v1"
        assert get_active_version(conn).version == "v1"
    finally:
        conn.close()


def test_retrain_in_place_updates_existing_checkpoint_without_new_version(tmp_path: Path) -> None:
    import tensorflow as tf

    data_dir = tmp_path / "data"
    models_dir = tmp_path / "models"
    models_dir.mkdir(parents=True)
    source_ckpt = models_dir / "ResNet50_finetune_best.keras"

    inputs = tf.keras.Input(shape=(224, 224, 3))
    x = tf.keras.layers.Rescaling(1.0 / 255)(inputs)
    x = tf.keras.layers.Conv2D(4, 3, activation="relu")(x)
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    outputs = tf.keras.layers.Dense(2, activation="softmax")(x)
    tiny_model = tf.keras.Model(inputs, outputs)
    tiny_model.save(source_ckpt)

    settings = LibrarySettings(
        project_root=tmp_path,
        data_dir=data_dir,
        db_path=data_dir / "library.db",
        index_dir=data_dir / "index",
        thumbs_dir=data_dir / "thumbs",
        registry_dir=data_dir / "models_registry",
        source_model_path=source_ckpt,
        train_dir=tmp_path / "missing_train",
        valid_dir=tmp_path / "missing_valid",
        test_dir=tmp_path / "missing_test",
    )
    settings.ensure_dirs()

    v1_dir = settings.registry_dir / "v1"
    v1_dir.mkdir(parents=True, exist_ok=True)
    v1_ckpt = v1_dir / "ResNet50_finetune_best.keras"
    v1_lbls = v1_dir / "labels.json"
    tiny_model.save(v1_ckpt)
    v1_lbls.write_text('["archery", "boxing"]', encoding="utf-8")

    img1 = tmp_path / "c1.jpg"
    Image.new("RGB", (64, 64), (200, 10, 10)).save(img1)

    conn = init_db(settings.db_path)
    try:
        register_version(
            conn,
            version="v1",
            parent=None,
            train_set_hash=None,
            n_corrections_used=0,
            metrics={},
            temperature=1.0,
            tau_high=0.60,
            tau_low=0.35,
            preprocess="none",
            backbone="tiny",
            checkpoint_path=v1_ckpt,
            labels_path=v1_lbls,
            activate=True,
        )
        cur = conn.execute(
            "INSERT INTO images (path, sha1, width, height, taken_at, added_at, thumb_path) "
            "VALUES (?, 'sha1', 64, 64, NULL, ?, ?)",
            (str(img1), utc_now_iso(), str(img1)),
        )
        set_image_label(conn, int(cur.lastrowid), "archery", "human")
        conn.commit()

        updated = retrain_from_corrections(
            conn,
            settings,
            epochs=1,
            batch_size=1,
            replay_per_class=0,
            correction_repeat=1,
            in_place=True,
        )
        assert updated.version == "v1"
        assert updated.n_corrections_used == 1
        assert [v.version for v in list_versions(conn)] == ["v1"]
        assert not (settings.registry_dir / "v2").exists()
    finally:
        conn.close()


def test_registry_resyncs_v1_when_labels_mismatch(tmp_path: Path) -> None:
    from sportsnap_lib.registry import ensure_initial_version

    src_dir = tmp_path / "models"
    src_dir.mkdir(parents=True)
    src_model = src_dir / "ResNet50_finetune_best.keras"
    src_labels = src_dir / "labels.json"
    src_model.write_bytes(b"new-v4-weights")
    src_labels.write_text('["american football", "soccer"]', encoding="utf-8")

    data_dir = tmp_path / "data"
    settings = LibrarySettings(
        project_root=tmp_path,
        data_dir=data_dir,
        db_path=data_dir / "library.db",
        index_dir=data_dir / "index",
        thumbs_dir=data_dir / "thumbs",
        registry_dir=data_dir / "models_registry",
        source_model_path=src_model,
        source_labels_path=src_labels,
    )
    settings.ensure_dirs()
    v1_dir = settings.registry_dir / "v1"
    v1_dir.mkdir(parents=True, exist_ok=True)
    stale_model = v1_dir / "ResNet50_finetune_best.keras"
    stale_labels = v1_dir / "labels.json"
    stale_model.write_bytes(b"old-shifted-weights")
    stale_labels.write_text('["archery", "football"]', encoding="utf-8")

    conn = init_db(settings.db_path)
    try:
        register_version(
            conn,
            version="v1",
            parent=None,
            train_set_hash="old",
            n_corrections_used=1,
            metrics={},
            temperature=1.59,
            tau_high=0.85,
            tau_low=0.40,
            preprocess="resnet50",
            backbone="resnet50",
            checkpoint_path=stale_model,
            labels_path=stale_labels,
            activate=True,
        )
        synced = ensure_initial_version(conn, settings)
        assert synced.version == "v1"
        assert synced.n_corrections_used == 0
        assert synced.metrics.get("resynced_on_label_mismatch") is True
        assert stale_model.read_bytes() == b"new-v4-weights"
        assert stale_labels.read_text(encoding="utf-8") == '["american football", "soccer"]'
    finally:
        conn.close()
