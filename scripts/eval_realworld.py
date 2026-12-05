"""Out-of-dataset real-world evaluation and event-leakage audit for SportSnap.

Subcommands:
  audit-leakage  Check SHA-256, dHash (original + mirrored), and CLIP ViT cosine
                 similarity of candidate eval media against datasets/sports-classification
                 (train/valid/test) and datasets/anh-ngoai, producing a visual side-by-side
                 HTML report for human event-leakage inspection.
  evaluate       Run the fixed SportSnap Keras model (unchanged weights, labels, and
                 MobileNetV2 preprocessing) over visually approved real-world photos and
                 4-frame video bursts, outputting JSON + Vietnamese HTML metric reports.

Ground rules enforced by this script:
  - Never modifies model weights, labels.json, preprocessing, or datasets/.
  - Refuses to evaluate unapproved items (every manifest entry must have approved=true).
"""

from __future__ import annotations

import argparse
import base64
from collections import Counter, defaultdict
from dataclasses import dataclass
import hashlib
import html
import io
import json
from pathlib import Path
import sys
from typing import Any, Sequence

import imagehash
import numpy as np
from numpy.typing import NDArray
from PIL import Image, ImageOps

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BACKEND_ROOT = PROJECT_ROOT / "backend"
for p in (str(PROJECT_ROOT), str(BACKEND_ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

IMAGE_EXTS = frozenset({".jpg", ".jpeg", ".png", ".webp"})
PRIORITY_SPORTS = frozenset({"soccer", "field hockey", "american football", "figure skating women"})


@dataclass(frozen=True)
class DatasetImageRecord:
    split: str
    label: str
    rel_path: str
    abs_path: str
    sha256: str
    dhash_hex: str
    dhash_mirror_hex: str


def compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def compute_dhashes(path: Path) -> tuple[str, str]:
    with Image.open(path) as im:
        rgb = ImageOps.exif_transpose(im).convert("RGB")
        h_orig = str(imagehash.dhash(rgb, hash_size=8))
        h_mir = str(imagehash.dhash(ImageOps.mirror(rgb), hash_size=8))
    return h_orig, h_mir


def min_dhash_distance(
    a_orig_hex: str, a_mir_hex: str, b_orig_hex: str, b_mir_hex: str
) -> int:
    ha1 = imagehash.hex_to_hash(a_orig_hex)
    ha2 = imagehash.hex_to_hash(a_mir_hex)
    hb1 = imagehash.hex_to_hash(b_orig_hex)
    hb2 = imagehash.hex_to_hash(b_mir_hex)
    return int(min(ha1 - hb1, ha1 - hb2, ha2 - hb1, ha2 - hb2))


def validate_manifest_approved(entries: Sequence[dict[str, Any]]) -> None:
    """Enforce mandatory visual review gate: every item must explicitly set approved=True."""
    unapproved = [
        str(item.get("id") or item.get("path") or f"index_{idx}")
        for idx, item in enumerate(entries)
        if item.get("approved") is not True
    ]
    if unapproved:
        sample = ", ".join(unapproved[:10])
        suffix = f" (+{len(unapproved) - 10} more)" if len(unapproved) > 10 else ""
        raise ValueError(
            f"Refusing to evaluate {len(unapproved)} unapproved manifest item(s): {sample}{suffix}. "
            "Every candidate must pass visual inspection and set approved=true."
        )


def compute_classification_metrics(
    records: Sequence[dict[str, Any]],
    threshold: float = 0.60,
) -> dict[str, Any]:
    """Compute exact real-world metrics including selective accuracy and Slice P top-3 rescue."""
    total = len(records)
    if total == 0:
        return {
            "total": 0,
            "top1_correct": 0,
            "top1_acc": 0.0,
            "top3_correct": 0,
            "top3_acc": 0.0,
            "macro_f1": 0.0,
            "threshold": threshold,
            "certain_count": 0,
            "certain_correct": 0,
            "selective_top1_acc": 0.0,
            "uncertain_count": 0,
            "uncertain_rate": 0.0,
            "uncertain_top1_correct": 0,
            "top3_rescue_count": 0,
            "top3_rescue_rate": 0.0,
            "per_class": {},
            "confusions": [],
        }

    top1_correct = 0
    top3_correct = 0
    certain_count = 0
    certain_correct = 0
    uncertain_count = 0
    uncertain_top1_correct = 0
    top3_rescue_count = 0

    tp: Counter[str] = Counter()
    fp: Counter[str] = Counter()
    fn: Counter[str] = Counter()
    per_class_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    confusion_pairs: dict[tuple[str, str], list[float]] = defaultdict(list)

    for rec in records:
        exp = str(rec["expected"])
        pred = str(rec["predicted"])
        conf = float(rec["confidence"])
        top3_labels = [str(x["label"]) for x in rec.get("top3", [])]
        is_uncertain = bool(rec.get("is_uncertain", conf < threshold))

        is_t1 = pred == exp
        is_t3 = exp in top3_labels
        if is_t1:
            top1_correct += 1
            tp[exp] += 1
        else:
            fp[pred] += 1
            fn[exp] += 1
            confusion_pairs[(exp, pred)].append(conf)
        if is_t3:
            top3_correct += 1

        if is_uncertain:
            uncertain_count += 1
            if is_t1:
                uncertain_top1_correct += 1
            if is_t3:
                top3_rescue_count += 1
        else:
            certain_count += 1
            if is_t1:
                certain_correct += 1

        per_class_buckets[exp].append(rec)

    classes = sorted(per_class_buckets.keys())
    f1s: list[float] = []
    per_class: dict[str, dict[str, Any]] = {}
    for cls in classes:
        items = per_class_buckets[cls]
        n = len(items)
        c_t1 = sum(1 for r in items if r["predicted"] == cls)
        c_t3 = sum(1 for r in items if cls in [x["label"] for x in r.get("top3", [])])
        c_unc = sum(1 for r in items if bool(r.get("is_uncertain", float(r["confidence"]) < threshold)))
        c_res = sum(
            1
            for r in items
            if bool(r.get("is_uncertain", float(r["confidence"]) < threshold))
            and cls in [x["label"] for x in r.get("top3", [])]
        )
        prec = tp[cls] / (tp[cls] + fp[cls]) if (tp[cls] + fp[cls]) > 0 else 0.0
        rec_v = tp[cls] / (tp[cls] + fn[cls]) if (tp[cls] + fn[cls]) > 0 else 0.0
        f1 = (2 * prec * rec_v / (prec + rec_v)) if (prec + rec_v) > 0 else 0.0
        f1s.append(f1)
        per_class[cls] = {
            "count": n,
            "priority": cls in PRIORITY_SPORTS,
            "top1_correct": c_t1,
            "top1_acc": round(c_t1 / n, 4),
            "top3_correct": c_t3,
            "top3_acc": round(c_t3 / n, 4),
            "uncertain_count": c_unc,
            "top3_rescue_count": c_res,
            "avg_confidence": round(sum(float(r["confidence"]) for r in items) / n, 4),
            "f1": round(f1, 4),
        }

    confusions = [
        {
            "expected": exp,
            "predicted": pred,
            "count": len(confs),
            "avg_confidence": round(sum(confs) / len(confs), 4),
        }
        for (exp, pred), confs in sorted(
            confusion_pairs.items(), key=lambda kv: (-len(kv[1]), -sum(kv[1]))
        )
    ]

    return {
        "total": total,
        "top1_correct": top1_correct,
        "top1_acc": round(top1_correct / total, 4),
        "top3_correct": top3_correct,
        "top3_acc": round(top3_correct / total, 4),
        "macro_f1": round(sum(f1s) / len(f1s), 4) if f1s else 0.0,
        "threshold": threshold,
        "certain_count": certain_count,
        "certain_correct": certain_correct,
        "selective_top1_acc": round(certain_correct / certain_count, 4) if certain_count else 0.0,
        "uncertain_count": uncertain_count,
        "uncertain_rate": round(uncertain_count / total, 4),
        "uncertain_top1_correct": uncertain_top1_correct,
        "top3_rescue_count": top3_rescue_count,
        "top3_rescue_rate": round(top3_rescue_count / uncertain_count, 4) if uncertain_count else 0.0,
        "per_class": per_class,
        "confusions": confusions,
    }


def classify_leakage_flag(
    exact_sha256: bool,
    min_dhash: int,
    max_clip: float,
    dhash_threshold: int = 10,
    clip_threshold: float = 0.85,
) -> tuple[bool, list[str]]:
    reasons: list[str] = []
    if exact_sha256:
        reasons.append("exact_sha256")
    if min_dhash <= dhash_threshold:
        reasons.append(f"dhash<={dhash_threshold} ({min_dhash})")
    if max_clip >= clip_threshold:
        reasons.append(f"clip>={clip_threshold:.2f} ({max_clip:.3f})")
    return bool(reasons), reasons


def _thumb_data_uri(path: Path, max_side: int = 180) -> str:
    try:
        with Image.open(path) as im:
            rgb = ImageOps.exif_transpose(im).convert("RGB")
            rgb.thumbnail((max_side, max_side))
            buf = io.BytesIO()
            rgb.save(buf, format="JPEG", quality=75)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            return f"data:image/jpeg;base64,{b64}"
    except Exception:
        return ""


def _iter_dataset_images(datasets_root: Path) -> list[tuple[str, str, Path]]:
    items: list[tuple[str, str, Path]] = []
    splits = [
        ("train", datasets_root / "sports-classification" / "train"),
        ("valid", datasets_root / "sports-classification" / "valid"),
        ("test", datasets_root / "sports-classification" / "test"),
        ("anh-ngoai", datasets_root / "anh-ngoai"),
    ]
    for split_name, root in splits:
        if not root.is_dir():
            continue
        for cls_dir in sorted(p for p in root.iterdir() if p.is_dir()):
            for img in sorted(cls_dir.iterdir()):
                if img.is_file() and img.suffix.lower() in IMAGE_EXTS:
                    items.append((split_name, cls_dir.name, img))
    return items


def _load_or_build_dataset_index(
    datasets_root: Path,
    cache_path: Path | None,
) -> tuple[list[DatasetImageRecord], NDArray[np.float32]]:
    from sportsnap_lib.embedder import FastEmbedClipEmbedder

    if cache_path and cache_path.is_file():
        meta_path = cache_path.with_suffix(".meta.json")
        if meta_path.is_file():
            raw_meta = json.loads(meta_path.read_text(encoding="utf-8"))
            npz = np.load(cache_path)
            embeddings = np.asarray(npz["embeddings"], dtype=np.float32)
            records = [DatasetImageRecord(**row) for row in raw_meta]
            if len(records) == embeddings.shape[0]:
                print(f"[cache] Loaded {len(records)} dataset signatures from {cache_path}")
                return records, embeddings

    raw_items = _iter_dataset_images(datasets_root)
    print(f"[audit] Indexing {len(raw_items)} dataset images across train/valid/test/anh-ngoai...")
    records: list[DatasetImageRecord] = []
    valid_paths: list[Path] = []
    for idx, (split_name, label, path) in enumerate(raw_items, 1):
        try:
            sha = compute_sha256(path)
            h_orig, h_mir = compute_dhashes(path)
            records.append(
                DatasetImageRecord(
                    split=split_name,
                    label=label,
                    rel_path=str(path.relative_to(datasets_root)),
                    abs_path=str(path.resolve()),
                    sha256=sha,
                    dhash_hex=h_orig,
                    dhash_mirror_hex=h_mir,
                )
            )
            valid_paths.append(path)
        except Exception as exc:
            print(f"[warn] Skipping unreadable dataset image {path}: {exc}")
        if idx % 1000 == 0:
            print(f"[audit] Hashed {idx}/{len(raw_items)} dataset images...")

    embedder = FastEmbedClipEmbedder()
    batch_size = 128
    vec_chunks: list[NDArray[np.float32]] = []
    for start in range(0, len(valid_paths), batch_size):
        chunk = valid_paths[start : start + batch_size]
        vec_chunks.append(embedder.embed_images(chunk))
        if (start + len(chunk)) % 1024 == 0 or start + len(chunk) == len(valid_paths):
            print(f"[audit] Embedded {start + len(chunk)}/{len(valid_paths)} dataset images (CLIP ViT-B/32)...")
    embeddings = np.vstack(vec_chunks) if vec_chunks else np.empty((0, 512), dtype=np.float32)

    if cache_path:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(cache_path, embeddings=embeddings)
        cache_path.with_suffix(".meta.json").write_text(
            json.dumps([r.__dict__ for r in records], ensure_ascii=False), encoding="utf-8"
        )
        print(f"[cache] Saved dataset index to {cache_path}")

    return records, embeddings


def _render_leakage_html(report: dict[str, Any], out_html: Path) -> None:
    rows_html: list[str] = []
    for item in report["items"]:
        status_cls = "flagged" if item["flagged"] else "clean"
        badge = (
            f'<span class="badge warn">CẦN KIỂM TRA: {html.escape(", ".join(item["flag_reasons"]))}</span>'
            if item["flagged"]
            else '<span class="badge ok">Sạch (chưa phát hiện trùng)</span>'
        )
        eval_uri = _thumb_data_uri(Path(item["path"]), 190)
        neighbor_cards: list[str] = []
        for nb in item["top3_neighbors"]:
            nb_uri = _thumb_data_uri(Path(nb["abs_path"]), 150)
            neighbor_cards.append(
                f'<div class="nb">'
                f'<img src="{nb_uri}" alt="{html.escape(nb["rel_path"])}"/>'
                f'<div class="nb-meta"><b>{html.escape(nb["split"])}</b> / {html.escape(nb["label"])}<br/>'
                f'CLIP: <b>{nb["clip_cosine"]:.3f}</b> · dHash: <b>{nb["dhash_distance"]}</b><br/>'
                f'<span class="muted">{html.escape(Path(nb["rel_path"]).name)}</span></div>'
                f"</div>"
            )
        rows_html.append(
            f'<tr class="{status_cls}">'
            f'<td><img class="eval-img" src="{eval_uri}"/><div class="eval-meta">'
            f'<b>{html.escape(item["id"])}</b><br/>Môn: <code>{html.escape(item["expected"])}</code><br/>'
            f'Loại: {html.escape(item["media_type"])}<br/>{badge}</div></td>'
            f'<td><div class="nbs">{"".join(neighbor_cards)}</div></td>'
            f"</tr>"
        )

    s = report["summary"]
    doc = f"""<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8"/>
<title>SportSnap — Kiểm tra trùng sự kiện &amp; rò rỉ dữ liệu</title>
<style>
  body {{ font-family: system-ui, -apple-system, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }}
  h1 {{ margin-bottom: 6px; }}
  .stats {{ display: flex; gap: 14px; flex-wrap: wrap; margin: 16px 0 24px; }}
  .stat {{ background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 16px; min-width: 160px; }}
  .stat .v {{ font-size: 22px; font-weight: 700; }}
  table {{ width: 100%; border-collapse: collapse; background: #fff; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 10px; vertical-align: top; text-align: left; }}
  tr.flagged {{ background: #fffbeb; }}
  .eval-img {{ width: 180px; height: 130px; object-fit: cover; border-radius: 6px; display: block; margin-bottom: 6px; }}
  .nbs {{ display: flex; gap: 10px; flex-wrap: wrap; }}
  .nb {{ width: 160px; font-size: 12px; }}
  .nb img {{ width: 150px; height: 110px; object-fit: cover; border-radius: 6px; display: block; margin-bottom: 4px; }}
  .badge {{ display: inline-block; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 600; margin-top: 4px; }}
  .badge.ok {{ background: #dcfce7; color: #166534; }}
  .badge.warn {{ background: #fef3c7; color: #92400e; }}
  .muted {{ color: #64748b; font-size: 11px; word-break: break-all; }}
</style>
</head>
<body>
<h1>Báo cáo kiểm tra trùng ảnh &amp; rò rỉ sự kiện (Out-of-Dataset Audit)</h1>
<p>So sánh từng ảnh/khung hình đánh giá với toàn bộ <b>{s["dataset_images_indexed"]}</b> ảnh trong <code>datasets/sports-classification/{{train,valid,test}}</code> và <code>datasets/anh-ngoai</code> (SHA-256 + dHash gốc/lật ngang + CLIP ViT-B/32).</p>
<div class="stats">
  <div class="stat"><div>Tổng mục kiểm tra</div><div class="v">{s["eval_items_checked"]}</div></div>
  <div class="stat"><div>Cảnh báo (Flagged)</div><div class="v">{s["flagged_count"]}</div></div>
  <div class="stat"><div>Trùng SHA-256</div><div class="v">{s["exact_sha256_matches"]}</div></div>
  <div class="stat"><div>dHash &le; {s["dhash_threshold"]}</div><div class="v">{s["dhash_flagged_count"]}</div></div>
  <div class="stat"><div>CLIP &ge; {s["clip_threshold"]:.2f}</div><div class="v">{s["clip_flagged_count"]}</div></div>
</div>
<table>
  <thead><tr><th style="width:240px">Ảnh đánh giá (Ngoài dataset)</th><th>Top-3 ảnh gần nhất trong Dataset (so sánh bối cảnh / bảng quảng cáo / sự kiện)</th></tr></thead>
  <tbody>{"".join(rows_html)}</tbody>
</table>
</body>
</html>"""
    out_html.parent.mkdir(parents=True, exist_ok=True)
    out_html.write_text(doc, encoding="utf-8")


def cmd_audit_leakage(args: argparse.Namespace) -> None:
    from sportsnap_lib.embedder import FastEmbedClipEmbedder

    manifest_path = Path(args.manifest).resolve()
    datasets_root = Path(args.datasets_root).resolve()
    out_json = Path(args.out_json).resolve()
    out_html = Path(args.out_html).resolve()
    cache_path = Path(args.cache).resolve() if args.cache else None

    # Safety check: never write reports into datasets/
    for target in (out_json, out_html):
        if datasets_root in target.parents:
            raise ValueError(f"Refusing to write output inside datasets/: {target}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    ds_records, ds_vecs = _load_or_build_dataset_index(datasets_root, cache_path)
    ds_sha_map: dict[str, DatasetImageRecord] = {r.sha256: r for r in ds_records}
    ds_hashes_orig = [imagehash.hex_to_hash(r.dhash_hex) for r in ds_records]
    ds_hashes_mir = [imagehash.hex_to_hash(r.dhash_mirror_hex) for r in ds_records]

    # Collect checkable image items (for video bursts, audit representative single_frame)
    eval_items: list[dict[str, Any]] = []
    for entry in manifest:
        img_path = Path(entry.get("single_frame") or entry["path"]).resolve()
        eval_items.append({
            "id": entry["id"],
            "expected": entry["expected"],
            "media_type": entry.get("media_type", "web_photo"),
            "path": str(img_path),
            "source_url": entry.get("source_url", ""),
        })

    embedder = FastEmbedClipEmbedder()
    eval_vecs = embedder.embed_images([Path(item["path"]) for item in eval_items])

    # Precompute similarity matrix (N_eval x N_dataset)
    sim_matrix = eval_vecs @ ds_vecs.T if ds_vecs.shape[0] > 0 else np.empty((len(eval_items), 0), dtype=np.float32)
    intra_matrix = eval_vecs @ eval_vecs.T if len(eval_items) > 1 else np.zeros((len(eval_items), len(eval_items)), dtype=np.float32)

    results: list[dict[str, Any]] = []
    exact_cnt = 0
    dhash_cnt = 0
    clip_cnt = 0
    flagged_cnt = 0

    for i, item in enumerate(eval_items):
        p = Path(item["path"])
        sha = compute_sha256(p)
        h_orig_hex, h_mir_hex = compute_dhashes(p)
        h_orig = imagehash.hex_to_hash(h_orig_hex)
        h_mir = imagehash.hex_to_hash(h_mir_hex)

        exact_rec = ds_sha_map.get(sha)
        exact_hit = exact_rec is not None

        # Compute min dHash across dataset
        min_d = 64
        min_d_idx = -1
        for j in range(len(ds_records)):
            d = min(
                h_orig - ds_hashes_orig[j],
                h_orig - ds_hashes_mir[j],
                h_mir - ds_hashes_orig[j],
                h_mir - ds_hashes_mir[j],
            )
            if d < min_d:
                min_d = int(d)
                min_d_idx = j

        # Top-3 CLIP neighbors in dataset (prefer showing top overall + top within train)
        sims = sim_matrix[i]
        top_indices = np.argsort(-sims)[:3] if sims.size > 0 else []
        max_clip = float(sims[top_indices[0]]) if len(top_indices) > 0 else 0.0

        neighbors: list[dict[str, Any]] = []
        seen_idx: set[int] = set()
        for idx_nb in top_indices:
            idx_int = int(idx_nb)
            seen_idx.add(idx_int)
            rec = ds_records[idx_int]
            nb_d = min_dhash_distance(h_orig_hex, h_mir_hex, rec.dhash_hex, rec.dhash_mirror_hex)
            neighbors.append({
                "split": rec.split,
                "label": rec.label,
                "rel_path": rec.rel_path,
                "abs_path": rec.abs_path,
                "clip_cosine": round(float(sims[idx_int]), 4),
                "dhash_distance": nb_d,
            })

        # Also check intra-eval duplicates
        intra_max = 0.0
        intra_partner = None
        if len(eval_items) > 1:
            row = intra_matrix[i].copy()
            row[i] = -1.0
            best_j = int(np.argmax(row))
            intra_max = float(row[best_j])
            if intra_max >= args.clip_threshold:
                intra_partner = eval_items[best_j]["id"]

        flagged, reasons = classify_leakage_flag(
            exact_hit, min_d, max_clip, args.dhash_threshold, args.clip_threshold
        )
        if intra_partner:
            flagged = True
            reasons.append(f"intra_eval_clip ({intra_partner}: {intra_max:.3f})")

        if exact_hit:
            exact_cnt += 1
        if min_d <= args.dhash_threshold:
            dhash_cnt += 1
        if max_clip >= args.clip_threshold:
            clip_cnt += 1
        if flagged:
            flagged_cnt += 1

        results.append({
            **item,
            "sha256": sha,
            "dhash": h_orig_hex,
            "exact_sha256_match": exact_hit,
            "exact_match_rel_path": exact_rec.rel_path if exact_rec else None,
            "min_dhash_distance": min_d,
            "min_dhash_match_rel_path": ds_records[min_d_idx].rel_path if min_d_idx >= 0 else None,
            "max_clip_cosine": round(max_clip, 4),
            "intra_eval_max_clip": round(intra_max, 4),
            "intra_eval_partner": intra_partner,
            "flagged": flagged,
            "flag_reasons": reasons,
            "top3_neighbors": neighbors,
        })

    # Sort flagged items to the top of HTML for fast human inspection
    results_sorted = sorted(results, key=lambda r: (not r["flagged"], -r["max_clip_cosine"]))
    report = {
        "summary": {
            "dataset_images_indexed": len(ds_records),
            "eval_items_checked": len(results),
            "flagged_count": flagged_cnt,
            "clean_count": len(results) - flagged_cnt,
            "exact_sha256_matches": exact_cnt,
            "dhash_flagged_count": dhash_cnt,
            "clip_flagged_count": clip_cnt,
            "dhash_threshold": args.dhash_threshold,
            "clip_threshold": args.clip_threshold,
        },
        "items": results_sorted,
    }
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    _render_leakage_html(report, out_html)
    print(json.dumps(report["summary"], indent=2))
    print(f"[done] JSON: {out_json}\n[done] HTML: {out_html}")


def _render_eval_html(report: dict[str, Any], out_html: Path) -> None:
    def pct(v: float) -> str:
        return f"{v * 100:.1f}%"

    ov = report["overall"]
    groups = report["by_media_group"]

    group_cards: list[str] = []
    group_labels = {
        "web_photo": "Ảnh tĩnh ngoài mạng (Web Photos)",
        "video_single_frame": "Khung hình đơn từ Video (/predict)",
        "video_4frame_scan": "Chuỗi 4 khung hình 300ms từ Video (/scan)",
    }
    for key, label in group_labels.items():
        if key not in groups or groups[key]["total"] == 0:
            continue
        g = groups[key]
        group_cards.append(
            f'<div class="card"><h3>{html.escape(label)}</h3>'
            f'<p>Số mẫu: <b>{g["total"]}</b> · Top-1: <b>{g["top1_correct"]}/{g["total"]} ({pct(g["top1_acc"])})</b> · '
            f'Top-3: <b>{g["top3_correct"]}/{g["total"]} ({pct(g["top3_acc"])})</b></p>'
            f'<p>Chắc chắn (&ge;60%): <b>{g["certain_correct"]}/{g["certain_count"]} ({pct(g["selective_top1_acc"])})</b> · '
            f'Chưa chắc chắn (&lt;60%): <b>{g["uncertain_count"]}</b> · '
            f'Cứu Top-3 (Slice P): <b>{g["top3_rescue_count"]}/{g["uncertain_count"]} ({pct(g["top3_rescue_rate"])})</b></p></div>'
        )

    cls_rows: list[str] = []
    for cls, stats in sorted(
        ov["per_class"].items(), key=lambda kv: (not kv[1]["priority"], kv[1]["top1_acc"], kv[0])
    ):
        prio_tag = ' <span class="prio">Ưu tiên</span>' if stats["priority"] else ""
        cls_rows.append(
            f"<tr><td><code>{html.escape(cls)}</code>{prio_tag}</td>"
            f"<td>{stats['count']}</td>"
            f"<td>{stats['top1_correct']}/{stats['count']} ({pct(stats['top1_acc'])})</td>"
            f"<td>{stats['top3_correct']}/{stats['count']} ({pct(stats['top3_acc'])})</td>"
            f"<td>{stats['uncertain_count']}</td>"
            f"<td>{stats['top3_rescue_count']}/{stats['uncertain_count']}</td>"
            f"<td>{pct(stats['avg_confidence'])}</td>"
            f"<td>{stats['f1']:.3f}</td></tr>"
        )

    item_rows: list[str] = []
    for r in report["predictions"]:
        ok_t1 = r["predicted"] == r["expected"]
        ok_t3 = r["expected"] in [x["label"] for x in r["top3"]]
        row_cls = "ok" if ok_t1 else ("rescued" if ok_t3 else "fail")
        top3_str = ", ".join(f"{x['label']} ({x['confidence']*100:.1f}%)" for x in r["top3"])
        thumb = _thumb_data_uri(Path(r["preview_path"]), 110)
        status = (
            "Đúng Top-1"
            if ok_t1
            else ("Sai Top-1 · Đúng Top-3 (Slice P cứu)" if (ok_t3 and r["is_uncertain"]) else ("Sai Top-1 · Đúng Top-3" if ok_t3 else "Sai cả Top-3"))
        )
        item_rows.append(
            f'<tr class="{row_cls}">'
            f'<td><img class="thumb" src="{thumb}"/></td>'
            f'<td><b>{html.escape(r["id"])}</b><br/><span class="muted">{html.escape(r["eval_mode"])}</span></td>'
            f'<td><code>{html.escape(r["expected"])}</code></td>'
            f'<td><code>{html.escape(r["predicted"])}</code> ({r["confidence"]*100:.1f}%)</td>'
            f'<td>{"Chưa chắc chắn" if r["is_uncertain"] else "Chắc chắn"}</td>'
            f'<td>{html.escape(status)}</td>'
            f'<td class="muted">{html.escape(top3_str)}</td>'
            f"</tr>"
        )

    doc = f"""<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8"/>
<title>SportSnap — Báo cáo đánh giá ảnh &amp; video thực tế ngoài dataset</title>
<style>
  body {{ font-family: system-ui, -apple-system, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }}
  .stats {{ display: flex; gap: 12px; flex-wrap: wrap; margin: 16px 0; }}
  .stat, .card {{ background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 16px; }}
  .stat {{ min-width: 155px; }}
  .stat .v {{ font-size: 22px; font-weight: 700; color: #047857; }}
  .cards {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; margin-bottom: 20px; }}
  table {{ width: 100%; border-collapse: collapse; background: #fff; margin-bottom: 24px; font-size: 13px; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: middle; }}
  th {{ background: #f1f5f9; }}
  tr.rescued {{ background: #fffbeb; }}
  tr.fail {{ background: #fef2f2; }}
  .thumb {{ width: 96px; height: 68px; object-fit: cover; border-radius: 5px; }}
  .prio {{ background: #dbeafe; color: #1d4ed8; font-size: 11px; padding: 2px 6px; border-radius: 99px; font-weight: 600; }}
  .muted {{ color: #64748b; font-size: 12px; }}
</style>
</head>
<body>
<h1>SportSnap — Báo cáo đánh giá thực tế ngoài dataset (Slice R)</h1>
<p>Model cố định: <code>{html.escape(report["model_path"])}</code> · Tiền xử lý: <code>{html.escape(report["preprocess"])}</code> · Ngưỡng chắc chắn: <b>{report["threshold"]*100:.0f}%</b></p>
<div class="stats">
  <div class="stat"><div>Tổng lượt đánh giá</div><div class="v">{ov["total"]}</div></div>
  <div class="stat"><div>Top-1 Accuracy</div><div class="v">{ov["top1_correct"]}/{ov["total"]} ({pct(ov["top1_acc"])})</div></div>
  <div class="stat"><div>Top-3 Accuracy</div><div class="v">{ov["top3_correct"]}/{ov["total"]} ({pct(ov["top3_acc"])})</div></div>
  <div class="stat"><div>Macro-F1</div><div class="v">{ov["macro_f1"]:.3f}</div></div>
  <div class="stat"><div>Selective Acc (&ge;60%)</div><div class="v">{ov["certain_correct"]}/{ov["certain_count"]} ({pct(ov["selective_top1_acc"])})</div></div>
  <div class="stat"><div>Slice P Top-3 Rescue (&lt;60%)</div><div class="v">{ov["top3_rescue_count"]}/{ov["uncertain_count"]} ({pct(ov["top3_rescue_rate"])})</div></div>
</div>
<div class="cards">{"".join(group_cards)}</div>
<h2>Theo từng môn thể thao (4 môn ưu tiên ở đầu bảng)</h2>
<table>
  <thead><tr><th>Môn</th><th>Số mẫu</th><th>Top-1</th><th>Top-3</th><th>Dưới 60%</th><th>Cứu Top-3</th><th>Độ tin cậy TB</th><th>F1</th></tr></thead>
  <tbody>{"".join(cls_rows)}</tbody>
</table>
<h2>Chi tiết từng mẫu đánh giá</h2>
<table>
  <thead><tr><th>Ảnh</th><th>ID / Chế độ</th><th>Nhãn đúng</th><th>Dự đoán</th><th>Ngưỡng 60%</th><th>Kết quả</th><th>Top-3</th></tr></thead>
  <tbody>{"".join(item_rows)}</tbody>
</table>
</body>
</html>"""
    out_html.parent.mkdir(parents=True, exist_ok=True)
    out_html.write_text(doc, encoding="utf-8")


def cmd_evaluate(args: argparse.Namespace) -> None:
    import tensorflow as tf
    from app.services.inference import predict_frames, predict_image

    manifest_path = Path(args.manifest).resolve()
    model_path = (PROJECT_ROOT / "backend" / "models" / "best_model.keras").resolve()
    labels_path = (PROJECT_ROOT / "backend" / "models" / "labels.json").resolve()
    out_json = Path(args.out_json).resolve()
    out_html = Path(args.out_html).resolve()

    datasets_root = (PROJECT_ROOT / "datasets").resolve()
    for target in (out_json, out_html):
        if datasets_root in target.parents:
            raise ValueError(f"Refusing to write output inside datasets/: {target}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    validate_manifest_approved(manifest)

    labels: list[str] = json.loads(labels_path.read_text(encoding="utf-8"))
    label_set = set(labels)
    for entry in manifest:
        if entry["expected"] not in label_set:
            raise ValueError(f"Unknown expected label '{entry['expected']}' in {entry.get('id')}")

    print(f"[eval] Loading fixed model: {model_path} ({len(labels)} classes)")
    model = tf.keras.models.load_model(model_path, compile=False)

    predictions: list[dict[str, Any]] = []
    by_mode: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for entry in manifest:
        media_type = entry.get("media_type", "web_photo")
        if media_type == "video_burst_4x300ms":
            frames_paths = [Path(f) for f in entry["frames"]]
            single_path = Path(entry.get("single_frame") or frames_paths[1])

            # 1) Single-frame evaluation (/predict path)
            single_pred = predict_image(
                single_path.read_bytes(),
                model,
                labels,
                threshold=args.threshold,
                preprocess=args.preprocess,
            )
            single_rec = {
                "id": f"{entry['id']}__single",
                "base_id": entry["id"],
                "eval_mode": "video_single_frame",
                "expected": entry["expected"],
                "predicted": single_pred.label,
                "confidence": round(single_pred.confidence, 4),
                "is_uncertain": single_pred.is_uncertain,
                "top3": [{"label": c.label, "confidence": round(c.confidence, 4)} for c in single_pred.top3],
                "latency_ms": single_pred.latency_ms,
                "preview_path": str(single_path),
                "source_url": entry.get("source_url", ""),
            }
            predictions.append(single_rec)
            by_mode["video_single_frame"].append(single_rec)

            # 2) 4-frame burst evaluation (/scan path)
            scan_res = predict_frames(
                [fp.read_bytes() for fp in frames_paths],
                model,
                labels,
                threshold=args.threshold,
                preprocess=args.preprocess,
            )
            scan_rec = {
                "id": f"{entry['id']}__scan4",
                "base_id": entry["id"],
                "eval_mode": "video_4frame_scan",
                "expected": entry["expected"],
                "predicted": scan_res.label,
                "confidence": round(scan_res.confidence, 4),
                "is_uncertain": scan_res.is_uncertain,
                "agreement": round(scan_res.agreement, 4),
                "per_frame": [
                    {"label": f.label, "confidence": round(f.confidence, 4)} for f in scan_res.per_frame
                ],
                "top3": [{"label": c.label, "confidence": round(c.confidence, 4)} for c in scan_res.top3],
                "latency_ms": scan_res.latency_ms,
                "preview_path": str(single_path),
                "source_url": entry.get("source_url", ""),
            }
            predictions.append(scan_rec)
            by_mode["video_4frame_scan"].append(scan_rec)
        else:
            img_path = Path(entry["path"])
            pred = predict_image(
                img_path.read_bytes(),
                model,
                labels,
                threshold=args.threshold,
                preprocess=args.preprocess,
            )
            rec = {
                "id": entry["id"],
                "base_id": entry["id"],
                "eval_mode": "web_photo",
                "expected": entry["expected"],
                "predicted": pred.label,
                "confidence": round(pred.confidence, 4),
                "is_uncertain": pred.is_uncertain,
                "top3": [{"label": c.label, "confidence": round(c.confidence, 4)} for c in pred.top3],
                "latency_ms": pred.latency_ms,
                "preview_path": str(img_path),
                "source_url": entry.get("source_url", ""),
            }
            predictions.append(rec)
            by_mode["web_photo"].append(rec)

    # Overall metrics count each distinct real-world item once using web_photo + video_4frame_scan,
    # while by_media_group reports web_photo, video_single_frame, and video_4frame_scan cleanly.
    primary_records = by_mode["web_photo"] + by_mode["video_4frame_scan"]
    report = {
        "model_path": str(model_path.relative_to(PROJECT_ROOT)),
        "labels_path": str(labels_path.relative_to(PROJECT_ROOT)),
        "preprocess": args.preprocess,
        "threshold": args.threshold,
        "overall": compute_classification_metrics(primary_records, threshold=args.threshold),
        "by_media_group": {
            mode: compute_classification_metrics(recs, threshold=args.threshold)
            for mode, recs in by_mode.items()
        },
        "predictions": predictions,
    }

    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    _render_eval_html(report, out_html)

    print("=== OVERALL (web_photo + video_4frame_scan) ===")
    print(json.dumps({k: v for k, v in report["overall"].items() if k not in ("per_class",)}, indent=2))
    for mode, m in report["by_media_group"].items():
        print(f"=== GROUP: {mode} ===")
        print(json.dumps({k: v for k, v in m.items() if k not in ("per_class",)}, indent=2))
    print(f"[done] JSON: {out_json}\n[done] HTML: {out_html}")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="SportSnap out-of-dataset real-world evaluation and event-leakage audit."
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_audit = sub.add_parser("audit-leakage", help="Check eval media against datasets/ for event leakage.")
    p_audit.add_argument("--manifest", required=True, help="Path to candidate manifest JSON.")
    p_audit.add_argument(
        "--datasets-root",
        default=str(PROJECT_ROOT / "datasets"),
        help="Path to datasets root (default: repo datasets/).",
    )
    p_audit.add_argument("--out-json", required=True, help="Output JSON audit report path.")
    p_audit.add_argument("--out-html", required=True, help="Output HTML side-by-side audit page path.")
    p_audit.add_argument("--cache", default=None, help="Optional .npz cache path for dataset signatures.")
    p_audit.add_argument("--dhash-threshold", type=int, default=10, help="Flag dHash distance <= N (default 10).")
    p_audit.add_argument("--clip-threshold", type=float, default=0.85, help="Flag CLIP cosine >= T (default 0.85).")

    p_eval = sub.add_parser("evaluate", help="Evaluate fixed model on visually approved eval manifest.")
    p_eval.add_argument("--manifest", required=True, help="Path to approved manifest JSON.")
    p_eval.add_argument("--out-json", required=True, help="Output JSON metrics report path.")
    p_eval.add_argument("--out-html", required=True, help="Output Vietnamese HTML report path.")
    p_eval.add_argument("--threshold", type=float, default=0.60, help="Confidence threshold (default 0.60).")
    p_eval.add_argument("--preprocess", default="mobilenet_v2", help="Preprocess mode (default mobilenet_v2).")

    return parser


def main(argv: Sequence[str] | None = None) -> None:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "audit-leakage":
        cmd_audit_leakage(args)
    elif args.command == "evaluate":
        cmd_evaluate(args)


if __name__ == "__main__":
    main()
