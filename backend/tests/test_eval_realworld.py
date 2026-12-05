"""Unit tests for Slice R out-of-dataset evaluation and leakage-audit helpers."""

from __future__ import annotations

from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageOps
import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from scripts.eval_realworld import (  # noqa: E402
    classify_leakage_flag,
    compute_classification_metrics,
    compute_dhashes,
    min_dhash_distance,
    validate_manifest_approved,
)


def test_validate_manifest_rejects_unapproved_entries() -> None:
    with pytest.raises(ValueError, match="unapproved"):
        validate_manifest_approved([
            {"id": "ok_1", "approved": True},
            {"id": "bad_1", "approved": False},
            {"id": "missing_flag"},
        ])

    # All approved passes cleanly
    validate_manifest_approved([{"id": "ok_1", "approved": True}])


def test_classify_leakage_flag_thresholds() -> None:
    flagged, reasons = classify_leakage_flag(False, 22, 0.72)
    assert flagged is False
    assert reasons == []

    flagged, reasons = classify_leakage_flag(False, 8, 0.72, dhash_threshold=10)
    assert flagged is True
    assert any("dhash<=10" in r for r in reasons)

    flagged, reasons = classify_leakage_flag(False, 25, 0.88, clip_threshold=0.85)
    assert flagged is True
    assert any("clip>=0.85" in r for r in reasons)

    flagged, reasons = classify_leakage_flag(True, 30, 0.40)
    assert flagged is True
    assert "exact_sha256" in reasons


def test_mirrored_dhash_catches_horizontal_flip(tmp_path: Path) -> None:
    im = Image.new("RGB", (128, 128), (30, 80, 40))
    draw = ImageDraw.Draw(im)
    draw.rectangle([10, 10, 50, 110], fill=(240, 210, 30))
    draw.ellipse([70, 20, 115, 70], fill=(220, 40, 40))

    p1 = tmp_path / "orig.jpg"
    p2 = tmp_path / "flipped.jpg"
    im.save(p1)
    ImageOps.mirror(im).save(p2)

    h1_o, h1_m = compute_dhashes(p1)
    h2_o, h2_m = compute_dhashes(p2)
    assert min_dhash_distance(h1_o, h1_m, h2_o, h2_m) <= 2


def test_compute_classification_metrics_selective_and_slice_p_rescue() -> None:
    records = [
        # Certain & right
        {
            "expected": "basketball",
            "predicted": "basketball",
            "confidence": 0.92,
            "is_uncertain": False,
            "top3": [{"label": "basketball", "confidence": 0.92}],
        },
        # Certain & wrong
        {
            "expected": "field hockey",
            "predicted": "soccer",
            "confidence": 0.65,
            "is_uncertain": False,
            "top3": [
                {"label": "soccer", "confidence": 0.65},
                {"label": "field hockey", "confidence": 0.25},
            ],
        },
        # Uncertain (<60%), wrong top-1, but rescued by top-3 (Slice P!)
        {
            "expected": "soccer",
            "predicted": "field hockey",
            "confidence": 0.38,
            "is_uncertain": True,
            "top3": [
                {"label": "field hockey", "confidence": 0.38},
                {"label": "soccer", "confidence": 0.31},
                {"label": "polo", "confidence": 0.12},
            ],
        },
        # Uncertain (<60%) and missed top-3
        {
            "expected": "soccer",
            "predicted": "tennis",
            "confidence": 0.42,
            "is_uncertain": True,
            "top3": [
                {"label": "tennis", "confidence": 0.42},
                {"label": "golf", "confidence": 0.21},
                {"label": "baseball", "confidence": 0.11},
            ],
        },
    ]
    m = compute_classification_metrics(records, threshold=0.60)
    assert m["total"] == 4
    assert m["top1_correct"] == 1
    assert m["top1_acc"] == 0.25
    assert m["top3_correct"] == 3
    assert m["top3_acc"] == 0.75
    assert m["certain_count"] == 2
    assert m["certain_correct"] == 1
    assert m["selective_top1_acc"] == 0.5
    assert m["uncertain_count"] == 2
    assert m["top3_rescue_count"] == 1
    assert m["top3_rescue_rate"] == 0.5
    assert m["per_class"]["soccer"]["priority"] is True
    assert m["per_class"]["basketball"]["priority"] is False
    assert len(m["confusions"]) == 3
