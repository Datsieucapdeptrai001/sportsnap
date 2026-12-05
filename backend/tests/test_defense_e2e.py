"""Opaque-box E2E acceptance tests for the SportSnap Thesis Defense Upgrade (R1, R6, R7, API parity)."""

from __future__ import annotations

import base64
import hashlib
from io import BytesIO
import json
from pathlib import Path
from types import SimpleNamespace
from collections.abc import Iterator
import time

from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
import pytest

from app.core.config import Settings
from app.main import create_app
from app.schemas import InsightsResponse


REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
SAMPLES_DIR = REPO_ROOT / "frontend" / "public" / "samples"
DOCS_DIR = REPO_ROOT / "docs"
DOCX_PATH = REPO_ROOT / "Claude outputs" / "Nhom_08_SportSnap_BaoCao_Final_final.docx"

EXPECTED_BEST_MODEL_SHA256 = "C56323D759284D86593F61E10144344BC6127518EFA5C5A2CCF3746A8011214F"
EXPECTED_LABELS_SHA256 = "DA5F82F60550E690E2E5278AF2AC8D34C0D279C8FD07DEA05972DDB52B4D9934"
MAX_TRACKED_MODEL_BYTES = 50_000_000
EXPECTED_MODELS = {"MobileNetV2", "ResNet50", "ResNet18", "CNN_Scratch"}
EXPECTED_CLEAR_SAMPLES = (
    "basketball.jpg",
    "formula-1.jpg",
    "golf.jpg",
    "soccer.jpg",
    "swimming.jpg",
    "volleyball.jpg",
)


def _sha256_upper(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest().upper()


def _make_jpeg_bytes(color: tuple[int, int, int] = (30, 120, 210)) -> bytes:
    buf = BytesIO()
    Image.new("RGB", (64, 64), color).save(buf, format="JPEG")
    return buf.getvalue()


@pytest.fixture(scope="module")
def real_client(tmp_path_factory: pytest.TempPathFactory) -> Iterator[TestClient]:
    """Read-only TestClient backed by real models & backend/data; never call mutating DB routes."""
    bulk_tmp = tmp_path_factory.mktemp("defense_bulk")
    config = Settings(_env_file=None, BULK_TEMP_DIR=bulk_tmp)
    with TestClient(create_app(config)) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        body = health.json()
        assert body["model_loaded"] is True
        assert body["num_classes"] == 20
        yield client


@pytest.fixture(scope="function")
def switch_client(tmp_path: Path) -> Iterator[TestClient]:
    """Isolated TestClient for model-switching tests so real_client.app.state stays unchanged."""
    config = Settings(_env_file=None, BULK_TEMP_DIR=tmp_path / "bulk")
    with TestClient(create_app(config)) as client:
        yield client


@pytest.fixture(scope="function")
def isolated_library_client(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    """Fully isolated TestClient in tmp_path so d:/tgmt/data/library.db and corrections/ are untouched."""
    (tmp_path / "models").mkdir(parents=True)
    (tmp_path / "backend" / "models").mkdir(parents=True)
    (tmp_path / "backend" / "data" / "insights").mkdir(parents=True)
    (tmp_path / "frontend" / "dist").mkdir(parents=True)
    (tmp_path / "backend" / "data" / "experiments.json").write_text("{}", encoding="utf-8")

    two_labels = ["archery", "boxing"]
    (tmp_path / "backend" / "models" / "labels.json").write_text(
        json.dumps(two_labels), encoding="utf-8"
    )
    (tmp_path / "models" / "labels.json").write_text(
        json.dumps(two_labels), encoding="utf-8"
    )
    (tmp_path / "backend" / "models" / "best_model.keras").write_bytes(b"dummy-legacy")
    (tmp_path / "models" / "ResNet50_finetune_best.keras").write_bytes(b"dummy-resnet50")

    def fake_load(_path: Path) -> object:
        return SimpleNamespace(
            output_shape=(None, 2),
            predict=lambda x, verbose=0: np.tile(
                np.array([[0.85, 0.15]], dtype=np.float32), (len(x), 1)
            ),
        )

    monkeypatch.setattr("app.main.load_keras_model", fake_load)
    config = Settings(
        _env_file=None,
        BASE_DIR=tmp_path,
        MODEL_PATH=Path("backend/models/best_model.keras"),
        LABELS_PATH=Path("backend/models/labels.json"),
        DEV_TOKEN=None,
    )
    with TestClient(create_app(config)) as client:
        yield client


def test_insights_metrics_no_nulls_and_verification_parity(real_client: TestClient) -> None:
    resp = real_client.get("/api/insights")
    assert resp.status_code == 200, resp.text
    raw = resp.json()
    parsed = InsightsResponse.model_validate(raw)

    assert parsed.selected_model == "MobileNetV2"
    assert {m.name for m in parsed.models} == EXPECTED_MODELS

    verification = json.loads(
        (BACKEND_DIR / "data" / "model_verification.json").read_text(encoding="utf-8")
    )
    ver_by_id = {entry["id"]: entry for entry in verification["models"]}
    expected_latencies = {
        "MobileNetV2": float(ver_by_id["legacy_mobilenet_v2"]["latency_ms"]),
        "ResNet50": float(ver_by_id["resnet50_finetune"]["latency_ms"]),
        "ResNet18": float(ver_by_id["resnet18_finetune"]["latency_ms"]),
        "CNN_Scratch": float(ver_by_id["cnn_scratch"]["latency_ms"]),
    }
    expected_specs = {
        "MobileNetV2": (2.28, 9.72),
        "ResNet50": (23.63, 233.0),
        "ResNet18": (11.20, 129.07),
        "CNN_Scratch": (0.65, 7.86),
    }

    for model in parsed.models:
        assert model.accuracy is not None
        assert model.val_accuracy is not None
        assert model.macro_f1 is not None, f"{model.name} macro_f1 must not be null"
        assert model.params_m is not None, f"{model.name} params_m must not be null"
        assert model.size_mb is not None, f"{model.name} size_mb must not be null"
        assert model.latency_ms is not None, f"{model.name} latency_ms must not be null"
        assert model.latency_ms == pytest.approx(expected_latencies[model.name], abs=0.05)
        exp_params, exp_size = expected_specs[model.name]
        assert model.params_m == pytest.approx(exp_params, abs=0.1)
        assert model.size_mb == pytest.approx(exp_size, abs=0.5)


def test_insights_three_model_confusion_matrices_and_splits(real_client: TestClient) -> None:
    resp = real_client.get("/api/insights")
    assert resp.status_code == 200, resp.text
    raw = resp.json()

    splits = {s["split"]: s for s in raw["splits"]}
    assert {"train", "valid", "test"}.issubset(splits.keys())

    model_splits = raw.get("model_splits")
    assert isinstance(model_splits, dict), "experiments.json must expose model_splits for 3 models"
    assert set(model_splits.keys()) == EXPECTED_MODELS

    for model_name, split_data in model_splits.items():
        assert split_data["count"] == 500, f"{model_name} test split must cover 500 images"
        labels = split_data["labels"]
        assert len(labels) == 20
        matrix = split_data["confusion_matrix"]
        assert len(matrix) == 20 and all(len(row) == 20 for row in matrix)
        assert sum(sum(row) for row in matrix) == 500
        assert 0.0 <= split_data["accuracy"] <= 1.0
        assert 0.0 <= split_data["macro_f1"] <= 1.0
        assert len(split_data["top_confusions"]) > 0


def test_insights_gradcam_gallery_and_file_serving(real_client: TestClient) -> None:
    resp = real_client.get("/api/insights")
    assert resp.status_code == 200, resp.text
    gallery = resp.json()["gradcam_gallery"]
    assert 10 <= len(gallery) <= 15, f"Expected 10-15 gallery images, got {len(gallery)}"

    official_labels = set(
        json.loads((BACKEND_DIR / "models" / "labels.json").read_text(encoding="utf-8"))
    )
    correct_count = 0
    misclassified_count = 0

    for item in gallery:
        img_name = item["image"]
        assert img_name and "/" not in img_name and "\\" not in img_name and ".." not in img_name
        assert item["true"] in official_labels
        assert item["pred"] in official_labels
        assert isinstance(item["note"], str) and len(item["note"].strip()) > 0
        if item["true"] == item["pred"]:
            correct_count += 1
        else:
            misclassified_count += 1

        file_resp = real_client.get(f"/api/insights/files/{img_name}")
        assert file_resp.status_code == 200, f"Missing Grad-CAM gallery image {img_name}"
        assert file_resp.headers["content-type"] == "image/png"
        with Image.open(BytesIO(file_resp.content)) as png:
            assert png.format == "PNG"
            assert png.width > 0 and png.height > 0

    assert correct_count >= 1, "gradcam_gallery must contain correct predictions"
    assert misclassified_count >= 1, "gradcam_gallery must contain misclassified examples"


def test_insights_color_ablation_parity_and_extended(real_client: TestClient) -> None:
    disk_ablation = json.loads(
        (BACKEND_DIR / "data" / "color_ablation.json").read_text(encoding="utf-8")
    )
    insights_resp = real_client.get("/api/insights")
    assert insights_resp.status_code == 200
    insights_raw = insights_resp.json()

    color_ablation = insights_raw.get("color_ablation")
    assert color_ablation is not None, "GET /api/insights must expose color_ablation"
    assert color_ablation["n_test"] == disk_ablation["n_test"] == 500
    assert color_ablation["num_classes"] == disk_ablation["num_classes"] == 20
    assert {m["name"] for m in color_ablation["models"]} == EXPECTED_MODELS
    assert len(color_ablation["per_class_mobilenet_v2"]) == 20

    chart_name = color_ablation.get("chart_image")
    assert chart_name
    chart_resp = real_client.get(f"/api/insights/files/{chart_name}")
    assert chart_resp.status_code == 200
    assert chart_resp.headers["content-type"] == "image/png"

    ext_resp = real_client.get("/api/insights/extended")
    assert ext_resp.status_code == 200
    ext = ext_resp.json()
    assert ext["color_ablation"] is not None
    assert ext["color_ablation"]["n_test"] == 500
    assert ext["gradcam_comparison_image"] == "gradcam_compare_4models.png"
    cmp_resp = real_client.get(f"/api/insights/files/{ext['gradcam_comparison_image']}")
    assert cmp_resp.status_code == 200
    assert cmp_resp.headers["content-type"] == "image/png"


@pytest.mark.parametrize(
    "bad_name",
    [
        "%2e%2e%2fexperiments.json",
        "../experiments.json",
        "..%5csummary.csv",
        "nonexistent.png",
        "bad.txt",
    ],
)
def test_insights_files_path_traversal_and_missing_rejected(
    real_client: TestClient, bad_name: str
) -> None:
    resp = real_client.get(f"/api/insights/files/{bad_name}")
    assert resp.status_code == 404
    body = resp.json()
    assert "error" in body and {"code", "message"}.issubset(body["error"].keys())
    assert "Traceback" not in resp.text


def test_models_open_demo_list_and_switch(switch_client: TestClient) -> None:
    listed = switch_client.get("/api/models")
    assert listed.status_code == 200, listed.text
    payload = listed.json()
    assert payload["active_model_id"] == "legacy_mobilenet_v2"
    model_ids = {m["id"] for m in payload["models"]}
    assert "legacy_mobilenet_v2" in model_ids

    optional_switches = (
        ("resnet50_finetune", "resnet50"),
        ("resnet18_finetune", "resnet18"),
        ("cnn_scratch", "none"),
    )
    try:
        for mid, expected_preprocess in optional_switches:
            if mid not in model_ids:
                continue
            res = switch_client.post("/api/models/select", json={"model_id": mid})
            assert res.status_code == 200, res.text
            assert res.json()["active_model_id"] == mid
            assert switch_client.get("/api/health").json()["preprocess"] == expected_preprocess

        unknown = switch_client.post("/api/models/select", json={"model_id": "does_not_exist"})
        assert unknown.status_code == 404
        assert unknown.json()["error"]["code"] == "model_not_found"
    finally:
        switch_client.post("/api/models/select", json={"model_id": "legacy_mobilenet_v2"})


def test_predict_and_explain_model_id_parity_and_errors(real_client: TestClient) -> None:
    expected = json.loads((BACKEND_DIR / "tests" / "golden" / "expected.json").read_text(encoding="utf-8"))
    sample_entry = expected[0]
    img_bytes = (BACKEND_DIR / "tests" / "golden" / sample_entry["file"]).read_bytes()

    available_ids = {m["id"] for m in real_client.get("/api/models").json()["models"]}
    candidate_ids: list[str | None] = [None]
    for opt_id in ("cnn_scratch", "resnet18_finetune", "resnet50_finetune"):
        if opt_id in available_ids:
            candidate_ids.append(opt_id)

    for model_id in candidate_ids:
        query = f"?model_id={model_id}" if model_id else ""
        pred_resp = real_client.post(
            f"/api/predict{query}",
            files={"file": (sample_entry["file"], img_bytes, "image/png")},
        )
        assert pred_resp.status_code == 200, pred_resp.text
        exp_resp = real_client.post(
            f"/api/explain{query}",
            files={"file": (sample_entry["file"], img_bytes, "image/png")},
        )
        assert exp_resp.status_code == 200, exp_resp.text

        pred = pred_resp.json()
        exp = exp_resp.json()
        assert exp["label"] == pred["label"]
        assert exp["confidence"] == pytest.approx(pred["confidence"], abs=1e-4)
        assert len(pred["top3"]) == 3
        assert len(exp["top3"]) == 3
        assert len(exp["overlay_png_base64"]) < 1_000_000
        decoded = base64.b64decode(exp["overlay_png_base64"], validate=True)
        with Image.open(BytesIO(decoded)) as overlay:
            assert overlay.format == "PNG"
            assert overlay.width > 0 and overlay.height > 0

    for endpoint in ("/api/predict", "/api/explain"):
        unknown_resp = real_client.post(
            f"{endpoint}?model_id=unknown_model",
            files={"file": (sample_entry["file"], img_bytes, "image/png")},
        )
        assert unknown_resp.status_code == 404
        assert unknown_resp.json()["error"]["code"] == "model_not_found"

    bad_txt = real_client.post(
        "/api/explain", files={"file": ("bad.txt", b"hello", "text/plain")}
    )
    assert bad_txt.status_code == 415
    assert bad_txt.json()["error"]["code"] == "unsupported_format"

    bad_png = real_client.post(
        "/api/explain", files={"file": ("corrupt.png", b"not-a-png", "image/png")}
    )
    assert bad_png.status_code == 422
    assert bad_png.json()["error"]["code"] == "invalid_image"

    missing = real_client.post("/api/explain")
    assert missing.status_code == 400


def test_dev_token_gating_still_enforced_when_configured(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "models").mkdir(parents=True)
    (tmp_path / "backend" / "models").mkdir(parents=True)
    (tmp_path / "backend" / "data" / "insights").mkdir(parents=True)
    (tmp_path / "frontend" / "dist").mkdir(parents=True)
    (tmp_path / "backend" / "data" / "experiments.json").write_text("{}", encoding="utf-8")

    labels = ["archery", "boxing"]
    (tmp_path / "backend" / "models" / "labels.json").write_text(json.dumps(labels), encoding="utf-8")
    (tmp_path / "models" / "labels.json").write_text(json.dumps(labels), encoding="utf-8")
    (tmp_path / "backend" / "models" / "best_model.keras").write_bytes(b"legacy")
    (tmp_path / "models" / "cnn_scratch_best.keras").write_bytes(b"cnn")
    (tmp_path / "models" / "ResNet50_finetune_best.keras").write_bytes(b"r50")

    monkeypatch.setattr(
        "app.main.load_keras_model",
        lambda _p: SimpleNamespace(
            output_shape=(None, 2),
            predict=lambda x, verbose=0: np.tile(np.array([[0.8, 0.2]], dtype=np.float32), (len(x), 1)),
        ),
    )
    config = Settings(
        _env_file=None,
        BASE_DIR=tmp_path,
        MODEL_PATH=Path("backend/models/best_model.keras"),
        LABELS_PATH=Path("backend/models/labels.json"),
        DEV_TOKEN="secret-defense-token",
    )

    with TestClient(create_app(config)) as client:
        public_models = client.get("/api/models")
        assert public_models.status_code == 200
        assert len(public_models.json()["models"]) == 1

        dev_models = client.get("/api/models", headers={"X-Dev-Token": "secret-defense-token"})
        assert dev_models.status_code == 200
        assert len(dev_models.json()["models"]) >= 2

        assert (
            client.post("/api/models/select", json={"model_id": "cnn_scratch"}).status_code
            == 403
        )
        assert (
            client.post(
                "/api/explain?model_id=cnn_scratch",
                files={"file": ("sample.jpg", _make_jpeg_bytes(), "image/jpeg")},
            ).status_code
            == 403
        )
        assert (
            client.post("/api/library/retrain", json={"epochs": 1}).status_code
            == 403
        )


def test_corrections_review_and_retrain_open_demo_isolated(
    isolated_library_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    empty_retrain = isolated_library_client.post("/api/library/retrain", json={"epochs": 1})
    assert empty_retrain.status_code == 400
    assert empty_retrain.json()["error"]["code"] == "no_corrections"

    review_resp = isolated_library_client.get("/api/library/review")
    assert review_resp.status_code == 200
    review_data = review_resp.json()
    assert "items" in review_data and review_data["labels"] == ["archery", "boxing"]

    bad_sha_resp = isolated_library_client.post(
        "/api/corrections",
        json={
            "image_sha1": "../../evil",
            "previous_label": "boxing",
            "predicted_label": "boxing",
            "corrected_label": "archery",
            "confidence": 0.42,
        },
    )
    assert bad_sha_resp.status_code == 400

    b64_img = base64.b64encode(_make_jpeg_bytes()).decode("ascii")
    corr_resp = isolated_library_client.post(
        "/api/corrections",
        json={
            "image_sha1": "defensetestsha101",
            "image_base64": f"data:image/jpeg;base64,{b64_img}",
            "previous_label": "boxing",
            "predicted_label": "boxing",
            "corrected_label": "archery",
            "confidence": 0.42,
            "model_id": "legacy_mobilenet_v2",
        },
    )
    assert corr_resp.status_code == 201, corr_resp.text
    corr_id = corr_resp.json()["id"]
    saved_jpg = tmp_path / "data" / "corrections" / "defensetestsha101.jpg"
    assert saved_jpg.is_file()

    listed = isolated_library_client.get("/api/corrections")
    assert listed.status_code == 200
    assert any(item["id"] == corr_id for item in listed.json())

    from sportsnap_lib.ingest import update_job
    from sportsnap_lib.registry import ModelVersionRecord

    def fake_retrain(
        worker_conn: object,
        settings: object,
        *,
        epochs: int = 5,
        activate: bool = True,
        in_place: bool = True,
        job_id: str | None = None,
    ) -> ModelVersionRecord:
        assert epochs == 1
        assert activate is True and in_place is True
        if job_id is not None:
            update_job(worker_conn, job_id, state="done", progress=1.0, message="Hoàn tất")
        return ModelVersionRecord(
            version="v2-test",
            parent="v1",
            created_at="2026-11-25T00:00:00Z",
            checkpoint_path=tmp_path / "models" / "ResNet50_finetune_best.keras",
            labels_path=tmp_path / "models" / "labels.json",
            train_set_hash="abc",
            n_corrections_used=1,
            metrics={"val_accuracy": 0.99},
            temperature=1.0,
            tau_high=0.75,
            tau_low=0.4,
            preprocess="resnet50",
            backbone="ResNet50",
            is_active=True,
        )

    monkeypatch.setattr("app.api.library.retrain_from_corrections", fake_retrain)
    retrain_resp = isolated_library_client.post("/api/library/retrain", json={"epochs": 1})
    assert retrain_resp.status_code == 200, retrain_resp.text
    job_id = retrain_resp.json()["job_id"]
    assert job_id

    job_state = None
    for _ in range(30):
        poll = isolated_library_client.get(f"/api/library/jobs/{job_id}")
        assert poll.status_code == 200
        job_state = poll.json()["state"]
        if job_state in {"done", "error"}:
            break
        time.sleep(0.05)
    assert job_state == "done"

    undo_resp = isolated_library_client.post(
        "/api/corrections/undo", json={"correction_id": corr_id}
    )
    assert undo_resp.status_code == 200
    assert undo_resp.json()["undone"] is True
    assert not saved_jpg.exists()


def test_sample_assets_six_clear_plus_one_hard_and_real_inference(
    real_client: TestClient,
) -> None:
    assert SAMPLES_DIR.is_dir()
    all_images = sorted(
        p for p in SAMPLES_DIR.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
    )
    clear_samples = [p for p in all_images if not p.name.startswith("hard-")]
    hard_samples = [p for p in all_images if p.name.startswith("hard-")]

    assert len(clear_samples) >= 6, f"Expected >= 6 clear samples, found {[p.name for p in clear_samples]}"
    clear_names = {p.name for p in clear_samples}
    for required_name in EXPECTED_CLEAR_SAMPLES:
        assert required_name in clear_names, f"Missing expected clear sample {required_name}"
    assert len(hard_samples) >= 1, "Expected >= 1 hard-* <60% sample in frontend/public/samples/"

    for sample_path in clear_samples:
        with Image.open(sample_path) as img:
            assert img.width > 0 and img.height > 0
        resp = real_client.post(
            "/api/predict",
            files={"file": (sample_path.name, sample_path.read_bytes(), "image/jpeg")},
        )
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert len(data["top3"]) == 3
        assert data["is_uncertain"] is False
        assert data["confidence"] >= 0.60

    hard_path = hard_samples[0]
    with Image.open(hard_path) as img:
        assert img.width > 0 and img.height > 0
    hard_resp = real_client.post(
        "/api/predict",
        files={"file": (hard_path.name, hard_path.read_bytes(), "image/jpeg")},
    )
    assert hard_resp.status_code == 200, hard_resp.text
    hard_data = hard_resp.json()
    assert hard_data["confidence"] < 0.60, f"{hard_path.name} must yield < 60% confidence"
    assert hard_data["is_uncertain"] is True


def test_r1_r6_r7_defense_artifacts_and_model_integrity() -> None:
    model_path = BACKEND_DIR / "models" / "best_model.keras"
    labels_path = BACKEND_DIR / "models" / "labels.json"
    alt_labels_path = REPO_ROOT / "models" / "labels.json"

    assert model_path.is_file()
    assert labels_path.is_file()
    assert model_path.stat().st_size < MAX_TRACKED_MODEL_BYTES
    assert labels_path.stat().st_size < MAX_TRACKED_MODEL_BYTES
    assert _sha256_upper(model_path) == EXPECTED_BEST_MODEL_SHA256
    assert _sha256_upper(labels_path) == EXPECTED_LABELS_SHA256

    labels = json.loads(labels_path.read_text(encoding="utf-8"))
    assert len(labels) == 20 and len(set(labels)) == 20
    assert all(isinstance(lbl, str) and lbl.strip() for lbl in labels)
    if alt_labels_path.is_file():
        assert json.loads(alt_labels_path.read_text(encoding="utf-8")) == labels

    resnet_note = DOCS_DIR / "RESNET50_VS_RESNET18_NOTE.md"
    assert resnet_note.is_file(), "Missing docs/RESNET50_VS_RESNET18_NOTE.md"
    resnet_text = resnet_note.read_text(encoding="utf-8")
    assert len(resnet_text.strip()) > 80
    assert "ResNet50" in resnet_text and "ResNet18" in resnet_text

    defense_script = DOCS_DIR / "DEFENSE_SCRIPT_5_7MIN.md"
    assert defense_script.is_file(), "Missing docs/DEFENSE_SCRIPT_5_7MIN.md"
    script_text = defense_script.read_text(encoding="utf-8")
    assert len(script_text.strip()) > 300
    for step_num in range(1, 8):
        assert f"{step_num}" in script_text
    lower_script = script_text.lower()
    for required_topic in ("grad-cam", "resnet50", "resnet18", "mobilenetv2", "ablation", "3d"):
        assert required_topic in lower_script, f"Defense script missing required topic: {required_topic}"

    assert DOCX_PATH.is_file()
    assert DOCX_PATH.stat().st_size > 1_000_000


def test_golden_model_parity_preserved(real_client: TestClient) -> None:
    expected = json.loads((BACKEND_DIR / "tests" / "golden" / "expected.json").read_text(encoding="utf-8"))
    for entry in expected:
        img_path = BACKEND_DIR / "tests" / "golden" / entry["file"]
        resp = real_client.post(
            "/api/predict",
            files={"file": (entry["file"], img_path.read_bytes(), "image/png")},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["label"] == entry["label"]
        assert abs(data["confidence"] - entry["confidence"]) <= 0.01
