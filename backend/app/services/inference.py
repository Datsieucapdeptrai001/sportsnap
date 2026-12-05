from io import BytesIO
from time import perf_counter_ns
from typing import Protocol
import warnings

import numpy as np
from numpy.typing import NDArray
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.errors import APIError
from app.schemas import ClassConfidence, FramePrediction, Prediction, ScanResult


SUPPORTED_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})
SUPPORTED_CONTENT_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})
RESNET18_IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
RESNET18_IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


class Classifier(Protocol):
    def predict(
        self, batch: NDArray[np.float32], *, verbose: int = 0
    ) -> NDArray[np.floating]: ...


def preprocess_image(data: bytes, preprocess: str = "mobilenet_v2") -> NDArray[np.float32]:
    """Apply only the notebook preprocessing specified in SPEC sections 4 and 12."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as source:
                if source.format not in SUPPORTED_FORMATS:
                    raise APIError(
                        415, "unsupported_format", "Chỉ hỗ trợ ảnh JPG, JPEG, PNG hoặc WebP."
                    )
                source.verify()
            # verify() invalidates the decoder, so reopen before reading pixels.
            with Image.open(BytesIO(data)) as source:
                image = ImageOps.exif_transpose(source).convert("RGB")
                image = image.resize((224, 224), Image.BILINEAR)
                pixels = np.asarray(image, dtype=np.float32)
    except (
        UnidentifiedImageError, OSError, SyntaxError, ValueError,
        Image.DecompressionBombError, Image.DecompressionBombWarning,
    ) as exc:
        raise APIError(
            422, "invalid_image", "Ảnh bị hỏng hoặc không thể đọc được. Vui lòng chọn ảnh khác."
        ) from exc

    # Keep TensorFlow lazy: a checkout without model files can still start.
    if preprocess == "mobilenet_v2":
        from tensorflow.keras.applications.mobilenet_v2 import preprocess_input

        processed = preprocess_input(pixels)
    elif preprocess == "resnet50":
        from tensorflow.keras.applications.resnet50 import preprocess_input

        processed = preprocess_input(pixels)
    elif preprocess == "resnet18":
        processed = (pixels / np.float32(255.0) - RESNET18_IMAGENET_MEAN) / RESNET18_IMAGENET_STD
    elif preprocess == "none":
        processed = pixels
    else:
        raise ValueError(f"Unsupported preprocess mode: {preprocess}")

    return np.expand_dims(processed, axis=0)


def get_confidence_tier(confidence: float, tau_high: float = 0.75, tau_low: float = 0.40) -> tuple[str, str]:
    """Classify confidence into 3 user-friendly tiers."""
    if confidence >= tau_high:
        return "certain", "Chắc chắn"
    elif confidence >= tau_low:
        return "likely", "Có thể là…"
    else:
        return "uncertain", "Chưa chắc"


def predict_preprocessed_batch(
    batch: NDArray[np.float32],
    model: Classifier,
    labels: list[str],
    threshold: float,
    started_ns: int | None = None,
) -> Prediction:
    started = started_ns if started_ns is not None else perf_counter_ns()
    outputs = np.asarray(model.predict(batch, verbose=0))
    if (
        outputs.shape != (1, len(labels))
        or not labels
        or not np.isfinite(outputs).all()
        or (outputs < 0).any()
        or (outputs > 1).any()
    ):
        raise ValueError("Model output must contain one probability per label.")
    probabilities = outputs[0]
    indices = np.argsort(-probabilities, kind="stable")[:3]
    top3 = [
        ClassConfidence(label=labels[int(index)], confidence=float(probabilities[index]))
        for index in indices
    ]
    return Prediction(
        label=top3[0].label,
        confidence=top3[0].confidence,
        top3=top3,
        is_uncertain=top3[0].confidence < threshold,
        threshold=threshold,
        latency_ms=(perf_counter_ns() - started) // 1_000_000,
    )


def predict_image(
    data: bytes,
    model: Classifier,
    labels: list[str],
    threshold: float,
    preprocess: str = "mobilenet_v2",
) -> Prediction:
    started = perf_counter_ns()
    batch = preprocess_image(data, preprocess=preprocess)
    return predict_preprocessed_batch(batch, model, labels, threshold, started_ns=started)


def predict_frames(
    frames: list[bytes],
    model: Classifier,
    labels: list[str],
    threshold: float,
    preprocess: str = "mobilenet_v2",
) -> ScanResult:
    started = perf_counter_ns()
    # Decode every frame before inference; one bad frame rejects the whole scan.
    batch = np.concatenate(
        [preprocess_image(frame, preprocess=preprocess) for frame in frames], axis=0
    )
    outputs = np.asarray(model.predict(batch, verbose=0))
    if (
        outputs.shape != (len(frames), len(labels))
        or not labels
        or not np.isfinite(outputs).all()
        or (outputs < 0).any()
        or (outputs > 1).any()
    ):
        raise ValueError("Model output must contain one probability per frame and label.")
    probabilities = outputs.mean(axis=0)
    indices = np.argsort(-probabilities, kind="stable")[:3]
    top3 = [
        ClassConfidence(label=labels[int(index)], confidence=float(probabilities[index]))
        for index in indices
    ]
    frame_indices = outputs.argmax(axis=1)
    return ScanResult(
        label=top3[0].label,
        confidence=top3[0].confidence,
        top3=top3,
        is_uncertain=top3[0].confidence < threshold,
        threshold=threshold,
        latency_ms=(perf_counter_ns() - started) // 1_000_000,
        per_frame=[
            FramePrediction(label=labels[int(index)], confidence=float(outputs[row, index]))
            for row, index in enumerate(frame_indices)
        ],
        agreement=float(np.count_nonzero(frame_indices == indices[0]) / len(frames)),
    )
