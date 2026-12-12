import base64
import json
import subprocess
import sys
from collections.abc import Iterator
from io import BytesIO
from pathlib import Path
from time import perf_counter

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import Settings
from app.core.errors import APIError
from app.main import create_app
from app.schemas import InsightsResponse
from app.services.gradcam import build_gradcam_graph, explain_image, jet_colors
from scripts.build_experiments import build_experiments, split_metrics


BACKEND = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def real_client() -> Iterator[TestClient]:
    with TestClient(create_app(Settings(_env_file=None))) as client:
        assert client.get("/api/health").json()["model_loaded"]
        yield client


def test_explain_golden_top1_uncertainty_and_native_heatmap(real_client: TestClient) -> None:
    expected = json.loads((BACKEND / "tests/golden/expected.json").read_text())
    latencies: list[float] = []
    nonzero_maps = 0
    for entry in expected:
        data = (BACKEND / "tests/golden" / entry["file"]).read_bytes()
        files = {"file": (entry["file"], data, "image/png")}
        prediction = real_client.post("/api/predict", files=files).json()
        started = perf_counter()
        response = real_client.post("/api/explain", files=files)
        latencies.append((perf_counter() - started) * 1000)
        assert response.status_code == 200, response.text
        result = response.json()
        assert result["label"] == prediction["label"] == entry["label"]
        assert result["confidence"] == prediction["confidence"]
        assert result["top3"] == prediction["top3"]
        assert result["is_uncertain"] == prediction["is_uncertain"]
        assert result["is_uncertain"] == (result["confidence"] < result["threshold"])
        assert len(result["overlay_png_base64"]) < 1_000_000
        with Image.open(BytesIO(base64.b64decode(result["overlay_png_base64"], validate=True))) as overlay:
            assert overlay.format == "PNG" and overlay.size == (224, 224)
        with real_client.app.state.model_lock:
            heatmap = explain_image(data, real_client.app.state.model, real_client.app.state.labels, 0.6).heatmap
        assert heatmap.shape == (7, 7)
        assert heatmap.dtype == np.float32
        assert np.isfinite(heatmap).all() and heatmap.min() >= 0 and heatmap.max() <= 1
        nonzero_maps += int(heatmap.max() > 0)
    assert nonzero_maps > 0
    print(f"CPU /api/explain golden wall ms: cold={latencies[0]:.1f}, warm_mean={np.mean(latencies[1:]):.1f}, all={latencies}")


def test_overlay_aspect_orientation_and_size_bound(real_client: TestClient) -> None:
    buffer = BytesIO()
    image = Image.fromarray(np.random.default_rng(0).integers(0, 256, (600, 900, 3), dtype=np.uint8))
    exif = Image.Exif()
    exif[274] = 6
    image.save(buffer, format="PNG", exif=exif)
    response = real_client.post("/api/gradcam", files={"file": ("rotated.png", buffer.getvalue(), "image/png")})
    assert response.status_code == 200
    encoded = response.json()["overlay_png_base64"]
    assert len(encoded) < 1_000_000
    with Image.open(BytesIO(base64.b64decode(encoded))) as overlay:
        assert overlay.height == 448 and abs(overlay.width / overlay.height - 600 / 900) < 0.003


@pytest.mark.parametrize("filename,data,mime,status,code", [
    ("bad.txt", b"text", "text/plain", 415, "unsupported_format"),
    ("bad.png", b"not an image", "image/png", 422, "invalid_image"),
    ("large.png", b"x" * (12 * 1024 * 1024 + 1), "image/png", 413, "file_too_large"),
])
def test_explain_rejects_uploads(
    real_client: TestClient, filename: str, data: bytes, mime: str, status: int, code: str,
) -> None:
    response = real_client.post("/api/explain", files={"file": (filename, data, mime)})
    assert response.status_code == status
    assert response.json()["error"]["code"] == code


def test_explain_missing_model_and_file(tmp_path: Path) -> None:
    with TestClient(create_app(Settings(BASE_DIR=tmp_path, _env_file=None))) as client:
        assert client.post("/api/explain").status_code == 400
        response = client.post("/api/explain", files={"file": ("image.png", b"x", "image/png")})
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "model_not_loaded"


def test_gradcam_fallback_zero_map_and_unsupported(image_bytes: bytes) -> None:
    import tensorflow as tf

    inputs = tf.keras.Input((224, 224, 3))
    conv = tf.keras.layers.Conv2D(2, 1, kernel_initializer="zeros")(inputs)
    tail = tf.keras.layers.ReLU()(conv)
    base = tf.keras.Model(inputs, tail)
    outer_input = tf.keras.Input((224, 224, 3))
    outputs = tf.keras.layers.Dense(2, activation="softmax")(
        tf.keras.layers.GlobalAveragePooling2D()(base(outer_input))
    )
    model = tf.keras.Model(outer_input, outputs)
    result = explain_image(image_bytes, model, ["a", "b"], 0.6)
    assert result.heatmap.shape == (224, 224)
    assert np.count_nonzero(result.heatmap) == 0
    assert result.explanation.label == "a" and result.explanation.is_uncertain
    assert np.all(jet_colors(np.array([0, 0.5, 1], dtype=np.float32)) == [[0, 0, 127], [127, 255, 127], [127, 0, 0]])
    with pytest.raises(APIError) as error:
        build_gradcam_graph(tf.keras.Model(inputs, tf.keras.layers.GlobalAveragePooling2D()(inputs)))
    assert error.value.status_code == 501 and error.value.body.error.code == "gradcam_unsupported"


def test_explain_holds_shared_lock_off_event_loop(
    inference_client: TestClient, image_bytes: bytes, monkeypatch: pytest.MonkeyPatch,
) -> None:
    import asyncio
    from types import SimpleNamespace

    def operation(*args: object) -> object:
        assert inference_client.app.state.model_lock.locked()
        with pytest.raises(RuntimeError):
            asyncio.get_running_loop()
        return SimpleNamespace(explanation={
            "label": "a", "confidence": 0.5, "top3": [{"label": "a", "confidence": 0.5}],
            "is_uncertain": True, "threshold": 0.6, "latency_ms": 1, "overlay_png_base64": "a",
        })

    monkeypatch.setattr("app.api.insights.explain_image", operation)
    assert inference_client.post("/api/explain", files={"file": ("a.png", image_bytes, "image/png")}).status_code == 200


def test_insights_schema_sources_and_files(real_client: TestClient) -> None:
    response = real_client.get("/api/insights")
    assert response.status_code == 200
    expected = json.loads((BACKEND / "data/experiments.json").read_text(encoding="utf-8"))
    assert response.json() == expected
    data = InsightsResponse.model_validate(response.json())
    assert {model.name for model in data.models} == {"CNN_Scratch", "MobileNetV2", "ResNet18", "ResNet50"}
    assert data.selected_model == "MobileNetV2"
    ver = json.loads((BACKEND / "data/model_verification.json").read_text(encoding="utf-8"))
    ver_by_id = {entry["id"]: entry for entry in ver["models"]}
    expected_latencies = {
        "MobileNetV2": float(ver_by_id["legacy_mobilenet_v2"]["latency_ms"]),
        "ResNet50": float(ver_by_id["resnet50_finetune"]["latency_ms"]),
        "ResNet18": float(ver_by_id["resnet18_finetune"]["latency_ms"]),
        "CNN_Scratch": float(ver_by_id["cnn_scratch"]["latency_ms"]),
    }
    for model in data.models:
        assert model.accuracy is not None and 0 <= model.accuracy <= 1
        assert model.val_accuracy is not None and 0 <= model.val_accuracy <= 1
        assert model.macro_f1 is not None and 0 <= model.macro_f1 <= 1
        assert model.params_m is not None and model.params_m > 0
        assert model.size_mb is not None and model.size_mb > 0
        assert model.latency_ms == pytest.approx(expected_latencies[model.name])
    assert data.model_splits is not None
    assert set(data.model_splits.keys()) == {"CNN_Scratch", "MobileNetV2", "ResNet18", "ResNet50"}
    for split in data.model_splits.values():
        assert split.count == 500
        assert len(split.labels) == 20
        assert sum(sum(row) for row in split.confusion_matrix) == 500
        correct = sum(split.confusion_matrix[i][i] for i in range(len(split.labels)))
        assert split.accuracy == pytest.approx(correct / 500)
    assert data.color_ablation is not None
    assert data.color_ablation.n_test == 500
    assert len(data.color_ablation.models) == 4
    assert len(data.color_ablation.per_class_mobilenet_v2) == 20
    assert data.color_ablation.chart_image is not None
    chart_resp = real_client.get(f"/api/insights/files/{data.color_ablation.chart_image}")
    assert chart_resp.status_code == 200 and chart_resp.headers["content-type"] == "image/png"
    assert len(data.gradcam_gallery) == 12
    assert any(item.true == item.pred for item in data.gradcam_gallery)
    assert any(item.true != item.pred for item in data.gradcam_gallery)
    for item in data.gradcam_gallery:
        assert "/" not in item.image and "\\" not in item.image
        assert item.note.strip()
        gallery_resp = real_client.get(f"/api/insights/files/{item.image}")
        assert gallery_resp.status_code == 200 and gallery_resp.headers["content-type"] == "image/png"
        with Image.open(BytesIO(gallery_resp.content)) as panel_img:
            assert panel_img.width > panel_img.height
    assert real_client.get("/api/insights/files/cm.png").headers["content-type"] == "image/png"
    for name in ("%2e%2e%2fexperiments.json", "%2e%2e%5csummary.csv", "missing.png"):
        response = real_client.get(f"/api/insights/files/{name}")
        assert response.status_code == 404


def test_experiments_rebuild_is_byte_reproducible(tmp_path: Path) -> None:
    subprocess.run([
        sys.executable, str(BACKEND / "scripts/build_experiments.py"), "--output", str(tmp_path / "experiments.json"),
    ], check=True)
    assert (tmp_path / "experiments.json").read_bytes() == (BACKEND / "data/experiments.json").read_bytes()
    # PNG compression/encoding can differ between Windows and Linux Pillow/zlib
    # builds even when decoded pixels match. Compare image content, not PNG bytes.
    with Image.open(tmp_path / "insights/cm.png") as actual, Image.open(BACKEND / "data/insights/cm.png") as expected:
        assert actual.size == expected.size
        assert actual.mode == expected.mode == "RGB"
        actual_pixels = np.asarray(actual, dtype=np.int16)
        expected_pixels = np.asarray(expected, dtype=np.int16)
        mean_abs_diff = float(np.abs(actual_pixels - expected_pixels).mean())
        # Allow less than one intensity level out of 255 on average for minor
        # font/antialiasing differences, while keeping the matrix fills exact.
        assert mean_abs_diff < 1.0, f"Confusion matrix pixel MAE {mean_abs_diff:.4f} must be < 1.0 on the 0-255 scale."
        data = json.loads((tmp_path / "experiments.json").read_text(encoding="utf-8"))
        matrix = next(split["confusion_matrix"] for split in data["splits"] if split["split"] == "test")
        cell_width, cell_height = actual.width // len(matrix), actual.height // len(matrix)
        # Sample the lower-right background of every cell, away from its count.
        # This catches a changed matrix cell even if whole-image MAE stays small.
        assert np.array_equal(
            actual_pixels[cell_height - 2::cell_height, cell_width - 2::cell_width],
            expected_pixels[cell_height - 2::cell_height, cell_width - 2::cell_width],
        )


def test_macro_f1_confusion_math_and_attribution(tmp_path: Path) -> None:
    rows = [{"thuc_te": "a", "du_doan": "a"}, {"thuc_te": "a", "du_doan": "b"}]
    result = split_metrics(rows, ["a", "b"], "test")
    assert result["confusion_matrix"] == [[1, 1], [0, 0]]
    assert result["accuracy"] == 0.5 and result["macro_f1"] == pytest.approx(1 / 3)
    assert result["top_confusions"] == [{"true": "a", "pred": "b", "count": 1}]
    summary = tmp_path / "summary.csv"
    summary.write_text("Mô hình,Test Accuracy,Val Accuracy\nMobileNetV2,0.9,1\nResNet50,1,1\n", encoding="utf-8")
    with pytest.raises(ValueError, match="ambiguous"):
        build_experiments(summary, BACKEND / "data/ket_qua_du_doan_tat_ca_anh.csv", BACKEND / "models/labels.json")


def test_gradcam_supports_resnet_conv5_block3_out_and_preprocess(image_bytes: bytes) -> None:
    import tensorflow as tf

    inputs = tf.keras.Input((224, 224, 3))
    conv = tf.keras.layers.Conv2D(4, 3, padding="same", name="conv5_block3_3_conv")(inputs)
    out = tf.keras.layers.ReLU(name="conv5_block3_out")(conv)
    base = tf.keras.Model(inputs, out, name="resnet50")
    outer_input = tf.keras.Input((224, 224, 3))
    outputs = tf.keras.layers.Dense(2, activation="softmax")(
        tf.keras.layers.GlobalAveragePooling2D()(base(outer_input))
    )
    model = tf.keras.Model(outer_input, outputs)
    result = explain_image(image_bytes, model, ["a", "b"], 0.6, preprocess="resnet50")
    assert result.heatmap.shape == (224, 224)
    assert np.isfinite(result.heatmap).all()
    assert result.explanation.label in {"a", "b"}


def test_gradcam_supports_resnet18_layer4_1_out_and_preprocess(image_bytes: bytes) -> None:
    import tensorflow as tf

    inputs = tf.keras.Input((224, 224, 3))
    conv = tf.keras.layers.Conv2D(4, 3, padding="same", name="layer4_1_conv2")(inputs)
    out = tf.keras.layers.ReLU(name="layer4_1_out")(conv)
    base = tf.keras.Model(inputs, out, name="resnet18")
    outer_input = tf.keras.Input((224, 224, 3))
    outputs = tf.keras.layers.Dense(2, activation="softmax")(
        tf.keras.layers.GlobalAveragePooling2D()(base(outer_input))
    )
    model = tf.keras.Model(outer_input, outputs)
    result = explain_image(image_bytes, model, ["a", "b"], 0.6, preprocess="resnet18")
    assert result.heatmap.shape == (224, 224)
    assert np.isfinite(result.heatmap).all()
    assert result.explanation.label in {"a", "b"}


def test_extended_insights_and_gradcam_comparison_image(real_client: TestClient) -> None:
    response = real_client.get("/api/insights/extended")
    assert response.status_code == 200, response.text
    payload = response.json()
    assert len(payload["class_names"]) == 20
    assert {m["name"] for m in payload["models"]} == {"ResNet50", "MobileNetV2", "ResNet18", "CNN_Scratch"}
    assert payload["kfold"]["model"] == "ResNet18"
    assert payload["kfold"]["mean"] == pytest.approx(0.9578)
    assert payload["phash_check"]["near_pairs_le_5"] == 0
    assert len(payload["external_eval"]) == 4
    assert len(payload["ablation_per_class"]) == 20
    assert payload["gradcam_comparison_image"] == "gradcam_compare_4models.png"
    img_resp = real_client.get("/api/insights/files/gradcam_compare_4models.png")
    assert img_resp.status_code == 200
    assert img_resp.headers["content-type"] == "image/png"
    assert payload["color_ablation"] is not None
    assert payload["color_ablation"]["n_test"] == 500
    assert len(payload["color_ablation"]["models"]) == 4
    assert len(payload["color_ablation"]["per_class_mobilenet_v2"]) == 20
    color_img_resp = real_client.get(f"/api/insights/files/{payload['color_ablation']['chart_image']}")
    assert color_img_resp.status_code == 200
    assert color_img_resp.headers["content-type"] == "image/png"


@pytest.mark.parametrize("dev_token", ["secret_explain_token", None, ""])
def test_explain_and_gradcam_support_model_id_and_auth(
    tmp_path: Path,
    image_bytes: bytes,
    monkeypatch: pytest.MonkeyPatch,
    dev_token: str | None,
) -> None:
    import tensorflow as tf

    (tmp_path / "models").mkdir(parents=True)
    (tmp_path / "backend" / "models").mkdir(parents=True)
    (tmp_path / "frontend" / "dist").mkdir(parents=True)
    (tmp_path / "backend" / "data" / "insights").mkdir(parents=True)
    (tmp_path / "backend" / "data" / "experiments.json").write_text("{}", encoding="utf-8")

    labels = ["archery", "boxing"]
    (tmp_path / "models" / "labels.json").write_text(json.dumps(labels), encoding="utf-8")
    (tmp_path / "backend" / "models" / "labels.json").write_text(json.dumps(labels), encoding="utf-8")
    (tmp_path / "backend" / "models" / "best_model.keras").write_bytes(b"mnv2")
    (tmp_path / "models" / "cnn_scratch_best.keras").write_bytes(b"cnn")

    inputs = tf.keras.Input(shape=(224, 224, 3))
    conv = tf.keras.layers.Conv2D(2, 3, activation="relu", name="last_conv")(inputs)
    gap = tf.keras.layers.GlobalAveragePooling2D()(conv)
    outputs = tf.keras.layers.Dense(2, activation="softmax")(gap)
    real_tiny_cnn = tf.keras.Model(inputs, outputs)

    seen_loads: list[str] = []

    def fake_loader(path: Path) -> object:
        seen_loads.append(path.name)
        return real_tiny_cnn

    monkeypatch.setattr("app.main.load_keras_model", fake_loader)
    settings = Settings(
        _env_file=None,
        BASE_DIR=tmp_path,
        MODEL_PATH=Path("backend/models/best_model.keras"),
        LABELS_PATH=Path("backend/models/labels.json"),
        PREPROCESS="mobilenet_v2",
        DEV_TOKEN=dev_token,
    )

    with TestClient(create_app(settings)) as client:
        files = {"file": ("sample.png", image_bytes, "image/png")}
        if dev_token:
            forbidden = client.post("/api/explain?model_id=cnn_scratch", files=files)
            assert forbidden.status_code == 403
            assert forbidden.json()["error"]["code"] == "forbidden"

            headers = {"X-Dev-Token": dev_token}
            missing = client.post("/api/explain?model_id=nonexistent", files=files, headers=headers)
            assert missing.status_code == 404
            assert missing.json()["error"]["code"] == "model_not_found"

            resp = client.post("/api/explain?model_id=cnn_scratch", files=files, headers=headers)
            assert resp.status_code == 200, resp.text
            alias_resp = client.post("/api/gradcam?model_id=cnn_scratch", files=files, headers=headers)
            assert alias_resp.status_code == 200, alias_resp.text
        else:
            resp = client.post("/api/explain?model_id=cnn_scratch", files=files)
            assert resp.status_code == 200, resp.text
            alias_resp = client.post("/api/gradcam?model_id=cnn_scratch", files=files)
            assert alias_resp.status_code == 200, alias_resp.text

        payload = resp.json()
        assert payload["label"] in labels
        assert len(payload["overlay_png_base64"]) > 20
        assert "cnn_scratch_best.keras" in seen_loads
