"""Tests for Phase 1 ingestion pipeline, Vietnamese query expansion, and hybrid CLIP search."""

from __future__ import annotations

from pathlib import Path
import sys
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
from PIL import Image

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from sportsnap_lib.config import LibrarySettings  # noqa: E402
from sportsnap_lib.db import init_db  # noqa: E402
from sportsnap_lib.embedder import Embedder  # noqa: E402
from sportsnap_lib.ingest import ingest_directory  # noqa: E402
from sportsnap_lib.registry import register_version  # noqa: E402
from sportsnap_lib.search import (  # noqa: E402
    browse_images,
    expand_vietnamese_query,
    search_by_text,
    search_similar_images,
)
from sportsnap_lib.vector_index import NumpyVectorIndex, l2_normalize  # noqa: E402


class DummyClipEmbedder(Embedder):
    """Deterministic color-channel-based embedder for fast unit testing."""

    @property
    def model_name(self) -> str:
        return "dummy-clip"

    @property
    def dim(self) -> int:
        return 3

    def embed_images(self, images):
        vecs = []
        for item in images:
            im = Image.open(item).convert("RGB") if not isinstance(item, Image.Image) else item.convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            mean_rgb = arr.mean(axis=(0, 1)) + 1e-3
            vecs.append(mean_rgb)
        return l2_normalize(np.stack(vecs, axis=0))

    def embed_texts(self, texts):
        vecs = []
        for text in texts:
            low = text.lower()
            if "archery" in low or "bắn cung" in low:
                vecs.append([1.0, 0.05, 0.05])
            elif "swimming" in low or "bơi" in low:
                vecs.append([0.05, 0.05, 1.0])
            else:
                vecs.append([0.05, 1.0, 0.05])
        return l2_normalize(np.asarray(vecs, dtype=np.float32))


def test_vietnamese_query_expansion() -> None:
    expanded = expand_vietnamese_query("bắn cung ngoài trời")
    assert "archery" in expanded
    assert "outdoor" in expanded
    assert expand_vietnamese_query("tennis match") == "tennis match"


def test_ingest_idempotency_and_hybrid_search(tmp_path: Path) -> None:
    img_dir = tmp_path / "imgs"
    img_dir.mkdir()
    Image.new("RGB", (128, 128), (240, 20, 20)).save(img_dir / "archery_red.jpg")
    Image.new("RGB", (128, 128), (20, 20, 240)).save(img_dir / "swim_blue.jpg")
    Image.new("RGB", (128, 128), (20, 240, 20)).save(img_dir / "golf_green.jpg")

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
    )
    settings.ensure_dirs()
    ckpt = settings.registry_dir / "v1" / "dummy.keras"
    ckpt.parent.mkdir(parents=True, exist_ok=True)
    ckpt.write_bytes(b"x")
    lbls = settings.registry_dir / "v1" / "labels.json"
    lbls.write_text('["archery", "golf", "swimming"]', encoding="utf-8")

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
            backbone="dummy",
            checkpoint_path=ckpt,
            labels_path=lbls,
            activate=True,
        )

        # Model assigns archery=0.90, golf=0.50 (review), swimming=0.25 (unknown)
        def fake_predict(batch, verbose=0):
            out = []
            for row in batch:
                mean = row.mean(axis=(0, 1))
                if mean[0] > mean[1] and mean[0] > mean[2]:
                    out.append([0.90, 0.05, 0.05])
                elif mean[1] > mean[2]:
                    out.append([0.25, 0.50, 0.25])
                else:
                    out.append([0.35, 0.30, 0.35])
            return np.asarray(out, dtype=np.float32)

        dummy_model = SimpleNamespace(predict=Mock(side_effect=fake_predict))
        embedder = DummyClipEmbedder()
        vec_index = NumpyVectorIndex()

        first = ingest_directory(
            img_dir,
            conn,
            settings,
            model=dummy_model,
            labels=["archery", "golf", "swimming"],
            preprocess="none",
            embedder=embedder,
            index=vec_index,
        )
        assert first.total_scanned == 3
        assert first.newly_indexed == 3
        assert first.skipped_existing == 0

        # Re-ingesting the same folder must skip existing SHA-1s
        second = ingest_directory(
            img_dir,
            conn,
            settings,
            model=dummy_model,
            labels=["archery", "golf", "swimming"],
            preprocess="none",
            embedder=embedder,
            index=vec_index,
        )
        assert second.newly_indexed == 0
        assert second.skipped_existing == 3

        # Text search in Vietnamese
        hits, exp = search_by_text(conn, vec_index, embedder, "bắn cung", k=3)
        assert "archery" in exp
        assert Path(hits[0].path).name == "archery_red.jpg"

        # Hybrid filter restricts results to review status
        filtered, _ = search_by_text(conn, vec_index, embedder, "bắn cung", k=3, status="review")
        assert len(filtered) == 1
        assert Path(filtered[0].path).name == "golf_green.jpg"

        # Image similarity excludes self
        sim_hits = search_similar_images(conn, vec_index, embedder, image_id=hits[0].image_id, k=5)
        assert all(item.image_id != hits[0].image_id for item in sim_hits)

        all_items, total = browse_images(conn)
        assert total == 3
        assert len(all_items) == 3

        # Removing an image vector from NumpyVectorIndex drops it cleanly from future searches
        removed_id = hits[0].image_id
        assert vec_index.remove(removed_id) is True
        assert vec_index.remove(removed_id) is False
        assert vec_index.size == 2
        hits_after, _ = search_by_text(conn, vec_index, embedder, "bắn cung", k=5)
        assert all(item.image_id != removed_id for item in hits_after)
    finally:
        conn.close()


def test_library_write_endpoints_require_dev_token_when_configured(tmp_path: Path, monkeypatch) -> None:
    from fastapi.testclient import TestClient
    from app.core.config import Settings
    from app.main import create_app

    (tmp_path / "frontend" / "dist").mkdir(parents=True)
    (tmp_path / "backend" / "models").mkdir(parents=True)
    (tmp_path / "backend" / "data").mkdir(parents=True)
    (tmp_path / "backend" / "data" / "experiments.json").write_text("{}", encoding="utf-8")
    (tmp_path / "backend" / "models" / "labels.json").write_text('["archery", "boxing"]', encoding="utf-8")
    (tmp_path / "backend" / "models" / "best_model.keras").write_bytes(b"dummy_weights")
    monkeypatch.setenv("DEV_TOKEN", "secret-qa-token")

    settings = Settings(
        _env_file=None,
        BASE_DIR=tmp_path,
        MODEL_PATH=Path("backend/models/best_model.keras"),
        LABELS_PATH=Path("backend/models/labels.json"),
    )

    from unittest.mock import patch
    with patch("app.main.load_keras_model") as mock_load:
        mock_load.return_value = Mock(output_shape=(None, 2))
        app = create_app(settings)
        with TestClient(app) as client:
            assert client.post("/api/library/ingest", json={"folder": "datasets/anh-ngoai"}).status_code == 403
            assert client.delete("/api/library/images/999").status_code == 403
            assert client.post("/api/library/retrain", json={"epochs": 1, "activate": False}).status_code == 403
            assert client.post("/api/library/models/v1/promote").status_code == 403
            assert client.post("/api/library/maintenance/prune-missing").status_code == 403


def test_library_retrain_open_in_demo_mode(tmp_path: Path, monkeypatch) -> None:
    from fastapi.testclient import TestClient
    from unittest.mock import patch
    from app.core.config import Settings
    from app.main import create_app

    (tmp_path / "frontend" / "dist").mkdir(parents=True)
    (tmp_path / "backend" / "models").mkdir(parents=True)
    (tmp_path / "backend" / "data").mkdir(parents=True)
    (tmp_path / "backend" / "data" / "experiments.json").write_text("{}", encoding="utf-8")
    (tmp_path / "backend" / "models" / "labels.json").write_text('["archery", "boxing"]', encoding="utf-8")
    (tmp_path / "backend" / "models" / "best_model.keras").write_bytes(b"dummy_weights")
    monkeypatch.delenv("DEV_TOKEN", raising=False)

    for dev_token in (None, "", "   "):
        settings = Settings(
            _env_file=None,
            BASE_DIR=tmp_path,
            MODEL_PATH=Path("backend/models/best_model.keras"),
            LABELS_PATH=Path("backend/models/labels.json"),
            DEV_TOKEN=dev_token,
        )
        with patch("app.main.load_keras_model") as mock_load:
            mock_load.return_value = Mock(output_shape=(None, 2))
            with TestClient(create_app(settings)) as client:
                resp = client.post("/api/library/retrain", json={"epochs": 1, "activate": False})
                # Passes require_dev_token (not 403) and reaches validation error for 0 corrections
                assert resp.status_code == 400
                assert resp.json()["error"]["code"] == "no_corrections"


def test_prune_missing_images_deletes_only_orphans(tmp_path: Path) -> None:
    from sportsnap_lib.db import prune_missing_images, utc_now_iso

    img_dir = tmp_path / "imgs"
    img_dir.mkdir()
    thumbs_dir = tmp_path / "data" / "thumbs"
    thumbs_dir.mkdir(parents=True)
    alive_path = img_dir / "alive.jpg"
    Image.new("RGB", (64, 64), (10, 120, 200)).save(alive_path)
    missing_path = img_dir / "deleted.jpg"

    conn = init_db(tmp_path / "data" / "library.db")
    try:
        now = utc_now_iso()
        cur = conn.execute(
            "INSERT INTO images (path, sha1, width, height, added_at, thumb_path) VALUES (?, ?, ?, ?, ?, ?)",
            (str(alive_path), "alive_sha1", 64, 64, now, str(thumbs_dir / "alive_sha1.jpg")),
        )
        alive_id = int(cur.lastrowid)
        cur = conn.execute(
            "INSERT INTO images (path, sha1, width, height, added_at, thumb_path) VALUES (?, ?, ?, ?, ?, ?)",
            (str(missing_path), "missing_sha1", 64, 64, now, str(thumbs_dir / "missing_sha1.jpg")),
        )
        missing_id = int(cur.lastrowid)
        conn.commit()

        deleted = prune_missing_images(conn, tmp_path, thumbs_dir)
        assert deleted == [missing_id]
        remaining = [r["id"] for r in conn.execute("SELECT id FROM images").fetchall()]
        assert remaining == [alive_id]
    finally:
        conn.close()
