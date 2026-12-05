"""Unit tests for the weak-4 dataset audit, smart-crop, isolation, and merge pipeline."""

from __future__ import annotations

import csv
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import scripts.audit_and_stage_weak4 as weak4  # noqa: E402
from scripts.audit_and_stage_weak4 import (  # noqa: E402
    IsolationRecord,
    _search_commons_sport,
    compute_dhash,
    compute_multi_prompt_margins,
    extract_event_key,
    filter_candidates_with_isolation,
    is_blocked_commons_metadata,
    is_blocked_commons_title,
    is_colorful_photo,
    merge_approved_plan,
    purify_duplicates_all_classes,
    score_four_pillars,
    smart_action_square_crop,
)


def test_smart_action_square_crop_preserves_circle_aspect_ratio() -> None:
    """Landscape 600x300 circle must stay round (zero squash) after cropping to 224x224."""
    img = Image.new("RGB", (600, 300), (20, 110, 35))
    draw = ImageDraw.Draw(img)
    # Draw a bright circle of radius 80 centered at (300, 150)
    draw.ellipse([220, 70, 380, 230], fill=(245, 220, 40))

    cropped = smart_action_square_crop(img, scorer=None, out_size=224)
    assert cropped.size == (224, 224)

    arr = np.asarray(cropped, dtype=np.int16)
    mask = (arr[:, :, 0] > 200) & (arr[:, :, 1] > 180) & (arr[:, :, 2] < 80)
    ys, xs = np.where(mask)
    assert ys.size > 0 and xs.size > 0
    box_w = int(xs.max() - xs.min() + 1)
    box_h = int(ys.max() - ys.min() + 1)
    assert abs(box_w - box_h) <= 2, f"Aspect distortion detected: {box_w}x{box_h}"


def test_blocked_titles_and_monochrome_filter() -> None:
    assert is_blocked_commons_title("File:Rio 2016 Medal Ceremony Podium.jpg", "boxing") is True
    assert is_blocked_commons_title("File:Prata no Boxe (29182).jpg", "boxing") is True
    assert is_blocked_commons_title("File:PanAm Walkout Placard DOM.jpg", "boxing") is True
    assert is_blocked_commons_title("File:High jump sand pit 1956 Melbourne.jpg", "high jump") is True
    assert is_blocked_commons_title("File:NHL ice hockey puck save.jpg", "field hockey") is True

    # Valid action titles must pass cleanly
    assert is_blocked_commons_title("File:Women field hockey match Netherlands vs Australia.jpg", "field hockey") is False
    assert is_blocked_commons_title("File:Premier League soccer match tackle ball.jpg", "soccer") is False
    assert is_blocked_commons_title("File:Women high jump Fosbury flop crossbar.jpg", "high jump") is False
    assert is_blocked_commons_title("File:Olympic boxing bout gloves ring.jpg", "boxing") is False

    # Monochrome / grayscale rejection vs vivid grass action acceptance
    gray = Image.new("RGB", (128, 128), (110, 110, 110))
    ImageDraw.Draw(gray).rectangle([20, 20, 90, 90], fill=(180, 180, 180))
    assert is_colorful_photo(gray) is False

    sepia = Image.new("RGB", (128, 128), (120, 115, 110))
    assert is_colorful_photo(sepia) is False

    turf = Image.new("RGB", (128, 128), (28, 130, 42))
    ImageDraw.Draw(turf).ellipse([40, 40, 88, 88], fill=(235, 65, 30))
    assert is_colorful_photo(turf) is True


def _make_distinct_image(seed: int) -> Image.Image:
    rng = np.random.default_rng(seed)
    arr = rng.integers(0, 255, (64, 64, 3), dtype=np.uint8)
    return Image.fromarray(arr)


def test_isolation_filter_blocks_cross_split_leakage_and_caps_event_burst() -> None:
    held_img = _make_distinct_image(1)
    held_vec = np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32)
    held_refs = [
        IsolationRecord(
            image=held_img,
            embedding=held_vec,
            dhash=compute_dhash(held_img),
            event_key="world_cup_final_match",
            author="held_author",
        )
    ]

    train_img = _make_distinct_image(2)
    train_vec = np.array([0.0, 1.0, 0.0, 0.0], dtype=np.float32)
    train_refs = [
        IsolationRecord(
            image=train_img,
            embedding=train_vec,
            dhash=compute_dhash(train_img),
            event_key="local_cup",
            author="train_author",
        )
    ]

    # Candidate 1: blocked by matching held-out event_key
    c_event = IsolationRecord(
        image=_make_distinct_image(10),
        embedding=np.array([0.0, 0.0, 1.0, 0.0], dtype=np.float32),
        dhash=compute_dhash(_make_distinct_image(10)),
        event_key="world_cup_final_match",
        author="other_a",
        action_score=0.9,
    )
    # Candidate 2: blocked by dHash <= 10 against held_out
    c_dhash = IsolationRecord(
        image=held_img,
        embedding=np.array([0.0, 0.0, 1.0, 0.0], dtype=np.float32),
        dhash=compute_dhash(held_img),
        event_key="fresh_event_dhash",
        author="other_b",
        action_score=0.85,
    )
    # Candidate 3: blocked by CLIP cosine >= 0.94 against held_out
    c_clip = IsolationRecord(
        image=_make_distinct_image(12),
        embedding=np.array([0.96, 0.0, 0.28, 0.0], dtype=np.float32),
        dhash=compute_dhash(_make_distinct_image(12)),
        event_key="fresh_event_clip",
        author="other_c",
        action_score=0.8,
    )

    # Candidates 4..7: distinct visuals (orthogonal embeddings) sharing event_key="open_match_alpha" -> cap max_per_event=3
    burst_vecs = [
        np.array([0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0], dtype=np.float32),
        np.array([0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0], dtype=np.float32),
        np.array([0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0], dtype=np.float32),
        np.array([0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0], dtype=np.float32),
    ]
    burst_cands = []
    for k in range(4):
        im_k = _make_distinct_image(30 + k)
        burst_cands.append(
            IsolationRecord(
                image=im_k,
                embedding=burst_vecs[k],
                dhash=compute_dhash(im_k),
                event_key="open_match_alpha",
                author=f"auth_{k}",
                action_score=0.7 - k * 0.05,
            )
        )

    # Pad held/train/other vecs to 7D to match burst_vecs
    pad = lambda v: np.pad(v, (0, 3))
    held_refs[0].embedding = pad(held_refs[0].embedding)
    train_refs[0].embedding = pad(train_refs[0].embedding)
    c_event.embedding = pad(c_event.embedding)
    c_dhash.embedding = pad(c_dhash.embedding)
    c_clip.embedding = pad(c_clip.embedding)

    accepted, rejected = filter_candidates_with_isolation(
        [c_event, c_dhash, c_clip, *burst_cands],
        held_out_refs=held_refs,
        train_refs=train_refs,
        max_per_event=3,
        max_per_author=5,
        check_orb=False,
    )
    assert len(accepted) == 3
    assert all(c.event_key == "open_match_alpha" for c in accepted)
    assert len(rejected) == 4
    reasons = " ".join(r for _, r in rejected)
    assert "heldout_event_leakage" in reasons
    assert "heldout_dhash_duplicate" in reasons
    assert "heldout_clip_near_duplicate" in reasons
    assert "event_cap_exceeded" in reasons


def test_extract_event_key_uses_link_when_title_is_generic() -> None:
    key = extract_event_key(
        "soccer",
        "U.S. Navy photo",
        "https://commons.wikimedia.org/wiki/File:Arsenal_vs_Chelsea_2019_(12345).jpg",
    )
    assert "arsenal" in key and "chelsea" in key


def test_merge_on_tmp_dataset_quarantines_and_writes_lf_csv(tmp_path: Path) -> None:
    ds_root = tmp_path / "sports-classification"
    mt_root = tmp_path / "_moi_tai"
    lb_root = tmp_path / "_loai_bo"
    src_csv = tmp_path / "nguon_anh_them.csv"
    cw_path = tmp_path / "class_weights.json"

    for split in ("train", "test"):
        (ds_root / split / "soccer").mkdir(parents=True)
    (ds_root / "train" / "boxing").mkdir(parents=True)

    # Seed existing dataset images
    bad_train = ds_root / "train" / "soccer" / "bad1.jpg"
    good_train = ds_root / "train" / "soccer" / "good1.jpg"
    bad_test = ds_root / "test" / "soccer" / "tbad1.jpg"
    box_train = ds_root / "train" / "boxing" / "b1.jpg"
    for p in (bad_train, good_train, bad_test, box_train):
        Image.new("RGB", (224, 224), (30, 120, 40)).save(p, format="JPEG")

    with (ds_root / "sports.csv").open("w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(["class id", "filepaths", "labels", "data set"])
        w.writerow(["15", "train/soccer/bad1.jpg", "soccer", "train"])
        w.writerow(["15", "train/soccer/good1.jpg", "soccer", "train"])
        w.writerow(["15", "test/soccer/tbad1.jpg", "soccer", "test"])
        w.writerow(["3", "train/boxing/b1.jpg", "boxing", "train"])

    # Stage 2 replacement candidates
    cand_dir = mt_root / "soccer_clean_v1"
    cand_dir.mkdir(parents=True)
    for cname in ("cand_001.jpg", "cand_002.jpg"):
        Image.new("RGB", (224, 224), (40, 150, 50)).save(cand_dir / cname, format="JPEG")
    (cand_dir / "candidates_manifest.json").write_text(
        json.dumps(
            [
                {
                    "cand_id": "cand_001",
                    "staged_file": "cand_001.jpg",
                    "title": "File:Clean Soccer Match 1.jpg",
                    "source_url": "https://commons.wikimedia.org/wiki/File:Clean_Soccer_Match_1.jpg",
                    "license": "CC BY 4.0",
                    "author": "Tester A",
                },
                {
                    "cand_id": "cand_002",
                    "staged_file": "cand_002.jpg",
                    "title": "File:Clean Soccer Match 2.jpg",
                    "source_url": "https://commons.wikimedia.org/wiki/File:Clean_Soccer_Match_2.jpg",
                    "license": "CC BY-SA 4.0",
                    "author": "Tester B",
                },
            ]
        ),
        encoding="utf-8",
    )

    # Unapproved plan must be rejected
    unapproved_plan = tmp_path / "unapproved.json"
    unapproved_plan.write_text(json.dumps({"approved_by_human": False, "classes": {}}), encoding="utf-8")
    with pytest.raises(ValueError, match="approved_by_human"):
        merge_approved_plan(
            unapproved_plan,
            dataset_root=ds_root,
            moi_tai_root=mt_root,
            loai_bo_root=lb_root,
            nguon_csv_path=src_csv,
            class_weights_path=cw_path,
        )

    plan_path = tmp_path / "approved_weak4_plan.json"
    plan_path.write_text(
        json.dumps(
            {
                "approved_by_human": True,
                "classes": {
                    "soccer": {
                        "removals": [
                            {"split": "train", "filename": "bad1.jpg"},
                            {"split": "test", "filename": "tbad1.jpg"},
                        ],
                        "additions": [
                            {"cand_id": "cand_001", "staged_file": "cand_001.jpg"},
                            {"cand_id": "cand_002", "staged_file": "cand_002.jpg"},
                        ],
                    }
                },
            }
        ),
        encoding="utf-8",
    )

    res = merge_approved_plan(
        plan_path,
        dataset_root=ds_root,
        moi_tai_root=mt_root,
        loai_bo_root=lb_root,
        nguon_csv_path=src_csv,
        class_weights_path=cw_path,
    )
    assert res["quarantined"] == 2
    assert res["added"] == 2

    # Verify quarantined files moved out of sports-classification/ and backed up in _loai_bo/
    assert not bad_train.exists()
    assert not bad_test.exists()
    assert (lb_root / "soccer_weak4" / "train" / "bad1.jpg").is_file()
    assert (lb_root / "soccer_weak4" / "test" / "tbad1.jpg").is_file()
    assert (lb_root / "manifest_chuyen_di_weak4.csv").is_file()

    # Verify replacements landed cleanly in test (first) and train
    assert (ds_root / "test" / "soccer" / "w_clean_001.jpg").is_file()
    assert (ds_root / "train" / "soccer" / "w_clean_002.jpg").is_file()

    # Verify LF (\n) endings only in sports.csv and intact class IDs
    raw_csv = (ds_root / "sports.csv").read_bytes()
    assert b"\r\n" not in raw_csv
    with (ds_root / "sports.csv").open("r", encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))
    assert len(rows) == 4
    soccer_rows = [r for r in rows if r["labels"] == "soccer"]
    assert all(r["class id"] == "15" for r in soccer_rows)

    # Verify attribution CSV & class weights
    with src_csv.open("r", encoding="utf-8-sig", newline="") as fh:
        attr_rows = list(csv.DictReader(fh))
    assert len(attr_rows) == 2
    weights = json.loads(cw_path.read_text(encoding="utf-8"))
    assert weights["soccer"] == 150.0  # 300 / 2 train images
    assert weights["boxing"] == 300.0


def test_search_commons_sport_paginates_skips_held_events_and_precaps(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify _search_commons_sport paginates offsets, filters held_events, and caps per-event bursts."""
    monkeypatch.setattr(weak4.time, "sleep", lambda _sec: None)

    held_title = "File:World Cup Final Match 2022 Action 1.jpg"
    held_ev_key = extract_event_key(held_title, "Author H", "https://commons.wikimedia.org/wiki/File:World_Cup_Final_Match_2022_Action_1.jpg")
    seen_desc_url = "https://commons.wikimedia.org/wiki/File:Already_Used_Match_99.jpg"

    def _make_page(pid: str, title: str, author: str, desc_url: str | None = None) -> dict[str, object]:
        slug = title.replace(" ", "_")
        desc = desc_url or f"https://commons.wikimedia.org/wiki/{slug}"
        return {
            "title": title,
            "imageinfo": [
                {
                    "mime": "image/jpeg",
                    "width": 800,
                    "height": 600,
                    "descriptionurl": desc,
                    "thumburl": f"https://upload.wikimedia.org/wikipedia/commons/thumb/{pid}/{slug}",
                    "extmetadata": {
                        "LicenseShortName": {"value": "CC BY 4.0"},
                        "Artist": {"value": author},
                    },
                }
            ],
        }

    observed_calls: list[tuple[str, str]] = []
    first_query = weak4.SEARCH_QUERIES["soccer"][0]

    def fake_commons_request(params: dict[str, str], max_retries: int = 4) -> dict[str, object]:
        offset = params.get("gsroffset", "0")
        gsrsearch = params.get("gsrsearch", "")
        observed_calls.append((gsrsearch, offset))
        if gsrsearch.startswith(first_query) and offset == "0":
            pages: dict[str, object] = {
                "1": _make_page("1", held_title, "Held Photog"),
                "2": _make_page("2", "File:Already Used Match 99.jpg", "Seen Photog", desc_url=seen_desc_url),
            }
            for k in range(1, 6):
                pages[str(10 + k)] = _make_page(
                    str(10 + k),
                    f"File:Spring Open Tournament Match 2024 Part {k}.jpg",
                    f"Spring Author {k}",
                )
            return {"query": {"pages": pages}}
        if gsrsearch.startswith(first_query) and offset == "50":
            return {
                "query": {
                    "pages": {
                        "201": _make_page("201", "File:Autumn League Derby Match 2023 Kick.jpg", "Autumn Photog"),
                        "202": _make_page("202", "File:Coastal Cup Semi Final 2024 Goal.jpg", "Coastal Photog"),
                    }
                }
            }
        return {"query": {"pages": {}}}

    monkeypatch.setattr(weak4, "_commons_request", fake_commons_request)

    pool = _search_commons_sport(
        "soccer",
        seen_urls={seen_desc_url},
        min_pool=6,
        held_events={held_ev_key},
    )

    assert len(pool) == 6
    titles = [item["title"] for item in pool]
    assert held_title not in titles
    assert "File:Already Used Match 99.jpg" not in titles
    assert sum(1 for t in titles if "Spring Open Tournament" in t) == 4
    assert "File:Autumn League Derby Match 2023 Kick.jpg" in titles
    assert "File:Coastal Cup Semi Final 2024 Goal.jpg" in titles

    offsets_called = {off for _, off in observed_calls}
    assert "0" in offsets_called
    assert "50" in offsets_called
    assert "100" not in offsets_called  # stopped once min_pool=6 was met at offset 50


def test_compute_multi_prompt_margins_rejects_strong_single_negative() -> None:
    """Single strong negative concept must reject even when other negatives are orthogonal."""
    # Dimensions: [0]=pos_action, [1]=empty_ring, [2..5]=unrelated_negatives
    pos_vecs = np.array(
        [
            [1.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            [0.9, 0.0, 0.0, 0.0, 0.0, 0.0],
        ],
        dtype=np.float32,
    )
    neg_vecs = np.array(
        [
            [0.0, 1.0, 0.0, 0.0, 0.0, 0.0],
            [0.0, 0.0, 1.0, 0.0, 0.0, 0.0],
            [0.0, 0.0, 0.0, 1.0, 0.0, 0.0],
            [0.0, 0.0, 0.0, 0.0, 1.0, 0.0],
            [0.0, 0.0, 0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float32,
    )
    # Image 0 matches empty_ring (0.8) stronger than pos_action (0.55) while orthogonal to [2..5]
    # Image 1 clearly matches pos_action (0.85) with low negatives (0.1)
    img_vecs = np.array(
        [
            [0.55, 0.80, 0.0, 0.0, 0.0, 0.0],
            [0.85, 0.10, 0.0, 0.05, 0.0, 0.0],
        ],
        dtype=np.float32,
    )

    margins = compute_multi_prompt_margins(img_vecs, pos_vecs, neg_vecs)
    assert margins.shape == (2,)
    assert float(margins[0]) < 0.0
    assert float(margins[1]) > 0.7


def test_near_weak_blocked_titles() -> None:
    """Block Volkswagen Golf, WWE pro wrestling, and empty archery targets while keeping real action."""
    assert is_blocked_commons_title("File:Volkswagen Golf GTI parked on street.jpg", "golf") is True
    assert is_blocked_commons_title("File:VW Golf VII Hatchback.jpg", "golf") is True
    assert is_blocked_commons_title("File:WWE SmackDown Pro Wrestling ring match.jpg", "olympic wrestling") is True
    assert is_blocked_commons_title("File:Archery target closeup arrows.jpg", "archery") is True

    assert is_blocked_commons_title("File:Freestyle amateur wrestling bout on mat.jpg", "olympic wrestling") is False
    assert is_blocked_commons_title("File:Olympic archery athlete shooting recurve bow competition.jpg", "archery") is False
    assert is_blocked_commons_title("File:Golfer swinging club on green fairway.jpg", "golf") is False


def test_merge_accepts_near_weak_and_rejects_strong_class(tmp_path: Path) -> None:
    """Verify merge_approved_plan accepts archery (class id 0) and rejects strong classes like swimming."""
    ds_root = tmp_path / "sports-classification"
    mt_root = tmp_path / "_moi_tai"
    lb_root = tmp_path / "_loai_bo"
    src_csv = tmp_path / "nguon_anh_them.csv"
    cw_path = tmp_path / "class_weights.json"

    (ds_root / "train" / "archery").mkdir(parents=True)
    bad_arch = ds_root / "train" / "archery" / "w001.jpg"
    Image.new("RGB", (224, 224), (25, 110, 45)).save(bad_arch, format="JPEG")
    with (ds_root / "sports.csv").open("w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(["class id", "filepaths", "labels", "data set"])
        w.writerow(["0", "train/archery/w001.jpg", "archery", "train"])

    cand_dir = mt_root / "archery_clean_v1"
    cand_dir.mkdir(parents=True)
    Image.new("RGB", (224, 224), (35, 140, 50)).save(cand_dir / "cand_001.jpg", format="JPEG")
    (cand_dir / "candidates_manifest.json").write_text(
        json.dumps(
            [
                {
                    "cand_id": "cand_001",
                    "staged_file": "cand_001.jpg",
                    "title": "File:Recurve bow archery competition.jpg",
                    "source_url": "https://commons.wikimedia.org/wiki/File:Recurve_bow_archery_competition.jpg",
                    "license": "CC BY 4.0",
                    "author": "Archer Photog",
                }
            ]
        ),
        encoding="utf-8",
    )

    bad_plan = tmp_path / "bad_strong_plan.json"
    bad_plan.write_text(
        json.dumps({"approved_by_human": True, "classes": {"swimming": {"removals": [], "additions": []}}}),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="non-weak"):
        merge_approved_plan(
            bad_plan,
            dataset_root=ds_root,
            moi_tai_root=mt_root,
            loai_bo_root=lb_root,
            nguon_csv_path=src_csv,
            class_weights_path=cw_path,
        )

    archery_plan = tmp_path / "approved_archery_plan.json"
    archery_plan.write_text(
        json.dumps(
            {
                "approved_by_human": True,
                "classes": {
                    "archery": {
                        "removals": [{"split": "train", "filename": "w001.jpg"}],
                        "additions": [{"cand_id": "cand_001", "staged_file": "cand_001.jpg"}],
                    }
                },
            }
        ),
        encoding="utf-8",
    )
    res = merge_approved_plan(
        archery_plan,
        dataset_root=ds_root,
        moi_tai_root=mt_root,
        loai_bo_root=lb_root,
        nguon_csv_path=src_csv,
        class_weights_path=cw_path,
    )
    assert res["quarantined"] == 1
    assert res["added"] == 1
    assert (ds_root / "train" / "archery" / "w_clean_001.jpg").is_file()
    with (ds_root / "sports.csv").open("r", encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))
    assert len(rows) == 1
    assert rows[0]["class id"] == "0"
    assert rows[0]["labels"] == "archery"


def _make_patterned_image(seed: int) -> Image.Image:
    rng = np.random.default_rng(seed)
    img = Image.new("RGB", (224, 224), tuple(int(c) for c in rng.integers(30, 180, size=3)))
    draw = ImageDraw.Draw(img)
    for _ in range(18):
        x0, y0 = int(rng.integers(10, 160)), int(rng.integers(10, 160))
        x1, y1 = x0 + int(rng.integers(20, 60)), y0 + int(rng.integers(20, 60))
        color = tuple(int(c) for c in rng.integers(0, 255, size=3))
        draw.rectangle([x0, y0, x1, y1], fill=color, outline=(255, 255, 255), width=2)
    return img


def test_purify_duplicates_all_classes_quarantines_cross_and_intra_train(tmp_path: Path) -> None:
    """Verify cross-split leakage removal, intra-train best-shot retention, and untouched held-out files."""
    ds_root = tmp_path / "sports-classification"
    ex_root = tmp_path / "anh-ngoai"
    lb_root = tmp_path / "_loai_bo"

    for split in ("train", "valid", "test"):
        (ds_root / split / "swimming").mkdir(parents=True)
    (ex_root / "swimming").mkdir(parents=True)

    held_img = _make_patterned_image(101)
    held_img.save(ex_root / "swimming" / "ext1.jpg", format="JPEG", quality=95)

    valid_img = _make_patterned_image(202)
    valid_img.save(ds_root / "valid" / "swimming" / "v1.jpg", format="JPEG", quality=95)

    # Cross-split leak: identical/blurred copy of held_img sitting in train
    held_img.save(ds_root / "train" / "swimming" / "leak_ext.jpg", format="JPEG", quality=92)

    # Intra-train duplicate pair: keep sharper crisp_best.jpg, quarantine blurry_dup.jpg
    crisp_img = _make_patterned_image(303)
    blurry_img = crisp_img.filter(ImageFilter.GaussianBlur(radius=3.5))
    crisp_img.save(ds_root / "train" / "swimming" / "crisp_best.jpg", format="JPEG", quality=95)
    blurry_img.save(ds_root / "train" / "swimming" / "blurry_dup.jpg", format="JPEG", quality=85)

    # Distinct clean image
    _make_patterned_image(404).save(ds_root / "train" / "swimming" / "unique_ok.jpg", format="JPEG", quality=95)

    res = purify_duplicates_all_classes(
        dataset_root=ds_root,
        ext_root=ex_root,
        loai_bo_root=lb_root,
        classes=["swimming"],
        max_workers=1,
    )
    assert res["total_cross_removed"] == 1
    assert res["total_intra_train_removed"] == 1
    assert res["total_removed"] == 2

    # Held-out files stay completely untouched
    assert (ex_root / "swimming" / "ext1.jpg").is_file()
    assert (ds_root / "valid" / "swimming" / "v1.jpg").is_file()

    # Crisp best shot & unique image remain; duplicates moved to swimming_dedup
    assert (ds_root / "train" / "swimming" / "crisp_best.jpg").is_file()
    assert (ds_root / "train" / "swimming" / "unique_ok.jpg").is_file()
    assert not (ds_root / "train" / "swimming" / "leak_ext.jpg").exists()
    assert not (ds_root / "train" / "swimming" / "blurry_dup.jpg").exists()
    assert (lb_root / "swimming_dedup" / "train" / "leak_ext.jpg").is_file()
    assert (lb_root / "swimming_dedup" / "train" / "blurry_dup.jpg").is_file()
    assert (lb_root / "manifest_chuyen_di_weak4.csv").is_file()


def test_score_four_pillars_requires_all_four_dimensions() -> None:
    """Missing even one pillar (venue) must fail min_pillar while all-4 strong pass cleanly."""
    # Basis: dims 0..3 positive (pose, equipment, attire, venue); dim 4 negative (venue_bad)
    encoded_pillars = {
        "pose": (
            np.array([[1, 0, 0, 0, 0]], dtype=np.float32),
            np.array([[0, 0, 0, 0, 0.2]], dtype=np.float32),
        ),
        "equipment": (
            np.array([[0, 1, 0, 0, 0]], dtype=np.float32),
            np.array([[0, 0, 0, 0, 0.2]], dtype=np.float32),
        ),
        "attire": (
            np.array([[0, 0, 1, 0, 0]], dtype=np.float32),
            np.array([[0, 0, 0, 0, 0.2]], dtype=np.float32),
        ),
        "venue": (
            np.array([[0, 0, 0, 1, 0]], dtype=np.float32),
            np.array([[0, 0, 0, 0, 1.0]], dtype=np.float32),
        ),
    }
    # Image 0: strong on pose/equipment/attire (0.8), bad venue (0.1 pos vs 0.6 neg)
    # Image 1: balanced and strong (>0.4) across all 4 pillars with zero bad venue
    img_vecs = np.array(
        [
            [0.8, 0.8, 0.8, 0.1, 0.6],
            [0.5, 0.5, 0.5, 0.5, 0.0],
        ],
        dtype=np.float32,
    )
    res = score_four_pillars(img_vecs, encoded_pillars)
    assert float(res["pose"][0]) > 0.5
    assert float(res["equipment"][0]) > 0.5
    assert float(res["attire"][0]) > 0.5
    assert float(res["venue"][0]) < 0.0
    assert float(res["min_pillar"][0]) < 0.0
    assert float(res["min_pillar"][1]) >= 0.49
    assert float(res["mean_pillar"][1]) >= 0.49


def test_blocked_commons_metadata_rejects_military_folk_and_driving_range() -> None:
    """Military/rehab uploads, ethnic folk costumes, and driving ranges must be blocked."""
    assert is_blocked_commons_metadata(
        "File:Archer Drawing Bow.jpg",
        artist="Petty Officer 1st Class",
        description="U.S. Navy Warrior Games trial on Defense.gov",
        categories="2014 Warrior Games",
        sport="archery",
    ) is True
    assert is_blocked_commons_metadata(
        "File:Mongolian Archery Festival.jpg",
        categories="Traditional folk costumes",
        sport="archery",
    ) is True
    assert is_blocked_commons_metadata(
        "File:Golfer Swinging Club.jpg",
        description="At the driving range practice mat",
        sport="golf",
    ) is True
    assert is_blocked_commons_metadata(
        "File:World Archery Championship 2019 Final Match.jpg",
        artist="Sports Photographer",
        description="Recurve semifinal on competition shooting field",
        categories="2019 World Archery Championships",
        sport="archery",
    ) is False
    assert is_blocked_commons_metadata(
        "File:UEFA Champions League Match Semi Final.jpg",
        artist="Stadium Photographer",
        categories="UEFA Champions League",
        sport="soccer",
    ) is False
    assert is_blocked_commons_metadata(
        "File:LPGA Tour Championship Approach Shot.jpg",
        artist="Golf Photog",
        categories="LPGA Tour",
        sport="golf",
    ) is False


def test_commons_request_honors_retry_after_header(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify _commons_request parses Retry-After cleanly on HTTP 429 and retries."""
    import io
    import urllib.error
    from email.message import Message

    sleeps: list[float] = []
    monkeypatch.setattr(weak4.time, "sleep", lambda sec: sleeps.append(float(sec)))

    attempts = [0]

    class _FakeResp:
        def __init__(self, body: bytes) -> None:
            self._body = body

        def read(self) -> bytes:
            return self._body

        def __enter__(self) -> "_FakeResp":
            return self

        def __exit__(self, *_exc: object) -> None:
            return None

    def fake_urlopen(_req: object, timeout: float = 25) -> _FakeResp:
        attempts[0] += 1
        if attempts[0] == 1:
            hdrs = Message()
            hdrs["Retry-After"] = "7"
            raise urllib.error.HTTPError(
                "https://commons.wikimedia.org/w/api.php", 429, "Too Many Requests", hdrs, io.BytesIO(b"")
            )
        return _FakeResp(b'{"query": {"pages": {}}}')

    monkeypatch.setattr(weak4.urllib.request, "urlopen", fake_urlopen)
    data = weak4._commons_request({"action": "query"})
    assert data == {"query": {"pages": {}}}
    assert attempts[0] == 2
    assert sleeps == [7.0]


def test_four_pillar_prompts_cover_all_20_classes_without_negation_words() -> None:
    """All 20 sport classes must define all 4 pillars using zero-negation CLIP descriptions."""
    import re

    assert len(weak4.ALL_20_CLASSES) == 20
    assert set(weak4.ALL_20_CLASSES) == set(weak4.ALL_CLASS_IDS.keys())
    neg_token_re = re.compile(r"\b(?:no|without)\b", flags=re.IGNORECASE)

    for sport in weak4.ALL_20_CLASSES:
        assert sport in weak4.FOUR_PILLAR_PROMPTS, f"Missing FOUR_PILLAR_PROMPTS for {sport}"
        pillars = weak4.FOUR_PILLAR_PROMPTS[sport]
        assert set(pillars.keys()) == set(weak4.FOUR_PILLAR_KEYS)
        for key in weak4.FOUR_PILLAR_KEYS:
            pos_tuple, neg_tuple = pillars[key]
            assert isinstance(pos_tuple, tuple) and len(pos_tuple) >= 1
            assert isinstance(neg_tuple, tuple) and len(neg_tuple) >= 1
            for prompt in pos_tuple + neg_tuple:
                assert prompt.strip() != ""
                assert not neg_token_re.search(prompt), f"Negation token in {sport}.{key}: {prompt}"

