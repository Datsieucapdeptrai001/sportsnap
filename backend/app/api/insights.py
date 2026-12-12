import csv
import json
import logging
from typing import Annotated, Any

from fastapi import APIRouter, File, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.api.scan import locked_prediction, read_image, resolve_model_bundle
from app.core.errors import APIError
from app.schemas import (
    AblationClassRow,
    AblationSummaryMetric,
    CalibrationMetric,
    CnnV2Metric,
    ColorAblationSummary,
    ErrorResponse,
    Explanation,
    ExtendedInsightsResponse,
    ExtendedMainModel,
    ExtendedTestMetric,
    ExternalEvalMetric,
    InsightsResponse,
    KFoldSummary,
    MultiSeedMetric,
    PhashCheckMetric,
)
from app.services.gradcam import explain_image


router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/gradcam", response_model=Explanation, include_in_schema=False)
@router.post(
    "/explain", response_model=Explanation,
    responses={status: {"model": ErrorResponse} for status in (400, 403, 404, 413, 415, 422, 500, 501, 503)},
)
async def explain(
    request: Request,
    file: Annotated[UploadFile, File()],
    model_id: Annotated[str | None, Query()] = None,
) -> Explanation:
    try:
        config = request.app.state.settings
        model, labels, preprocess = resolve_model_bundle(request, model_id)
        data = await read_image(file, config.MAX_UPLOAD_MB)
        return await run_in_threadpool(
            locked_prediction, request,
            lambda: explain_image(
                data,
                model,
                labels,
                config.CONFIDENCE_THRESHOLD,
                preprocess,
            ).explanation,
        )
    finally:
        await file.close()


@router.get("/insights", response_model=InsightsResponse, response_model_exclude_unset=True)
def insights(request: Request) -> InsightsResponse:
    try:
        path = request.app.state.settings.EXPERIMENTS_PATH
        if not path.is_file():
            logger.error("Experiments file missing at path: %s", path)
            raise APIError(500, "internal_error", "Chưa thể tải dữ liệu thí nghiệm (tệp không tồn tại).")
        return InsightsResponse.model_validate_json(path.read_text(encoding="utf-8"))
    except APIError:
        raise
    except (OSError, ValueError, ValidationError) as exc:
        logger.exception("Failed to validate insights JSON: %s", exc)
        raise APIError(500, "internal_error", "Chưa thể tải dữ liệu thí nghiệm. Vui lòng thử lại sau.") from exc


def _normalize_label(label: str, known_labels: set[str]) -> str:
    clean = label.strip()
    if clean == "canoe slalom" and "canoe slamon" in known_labels:
        return "canoe slamon"
    return clean


def _parse_extended_v4(
    raw: dict[str, Any],
    known_labels: list[str],
) -> dict[str, Any]:
    """Parse Kaggle v4 kaggle_experiment_summary.json into ExtendedInsightsResponse fields."""
    model_order = ("ResNet50", "MobileNetV2", "ResNet18", "CNN_Scratch")
    main_run = raw.get("main_run_seed42", {})
    val_accs = raw.get("val_accuracy", {})
    val_losses = raw.get("val_loss", {})
    best_epochs = raw.get("training", {}).get("best_epoch_total", {})
    head_accs = raw.get("head_only_frozen_test_accuracy", {})
    tta_rows = {
        row["Mô hình"]: row
        for row in raw.get("tta_and_ensemble", {}).get("tta_table", [])
        if isinstance(row, dict) and "Mô hình" in row
    }
    bench_rows = {
        row["Mô hình"]: row
        for row in raw.get("inference_benchmark", {}).get("rows", [])
        if isinstance(row, dict) and "Mô hình" in row
    }

    models: list[ExtendedMainModel] = []
    for name in model_order:
        entry = main_run.get(name)
        if not isinstance(entry, dict):
            continue
        bench = bench_rows.get(name, {})
        tta = tta_rows.get(name, {})
        models.append(
            ExtendedMainModel(
                name=name,
                val_acc=val_accs.get(name),
                val_loss=val_losses.get(name),
                best_epoch=best_epochs.get(name),
                head_test_acc=head_accs.get(name),
                test_acc=float(entry["test_acc"]),
                test_tta_acc=tta.get("Test acc + TTA"),
                test_macro_f1=entry.get("test_macro_f1"),
                size_mb=bench.get("MB"),
                cpu_ms=bench.get("CPU ms (trung vị)"),
            )
        )

    kfold_raw = raw.get("kfold")
    kfold = (
        KFoldSummary(
            model=kfold_raw.get("model"),
            split=kfold_raw.get("split"),
            n_total=int(kfold_raw["total_images"]),
            folds=[float(f) for f in kfold_raw["fold_acc"]],
            mean=float(kfold_raw["mean"]),
            std=float(kfold_raw["std_ddof1"]),
            oof_macro_f1=float(kfold_raw["oof_macro_f1"]),
        )
        if isinstance(kfold_raw, dict) and "fold_acc" in kfold_raw
        else None
    )

    multi_seed_raw = raw.get("multi_seed", {})
    multi_seed: list[MultiSeedMetric] = []
    for name in model_order:
        vals = multi_seed_raw.get(name)
        if not isinstance(vals, dict):
            continue
        multi_seed.append(
            MultiSeedMetric(
                model=name,
                acc_mean=float(vals["Test acc TB"]),
                acc_std=float(vals["SD"]),
                f1_mean=float(vals["Macro-F1 TB"]),
                f1_std=None,
                n_seeds=int(vals["Số seed"]),
                ci95=str(vals["CI95 của TB"]) if vals.get("CI95 của TB") is not None else None,
                runs=[],
            )
        )

    ext_test_raw = raw.get("extended_test_20pct")
    extended_test_20pct = (
        ExtendedTestMetric(
            n=int(ext_test_raw["n"]),
            acc=float(ext_test_raw["acc"]),
            macro_f1=float(ext_test_raw["macro_f1"]),
            wilson_95_ci=[float(v) for v in ext_test_raw.get("wilson_95_ci", ext_test_raw.get("wilson_95", []))],
        )
        if isinstance(ext_test_raw, dict)
        else None
    )

    ph_raw = raw.get("phash_check")
    test_lock = raw.get("test_lock", {})
    mnv2_main = main_run.get("MobileNetV2", {})
    phash_check = (
        PhashCheckMetric(
            near_pairs_le_5=int(ph_raw.get("near_pairs_le_5", 0)),
            bad_test_removed=int(ph_raw.get("bad_test_removed", ph_raw.get("bad_test", 0))),
            clean_test_n=int(test_lock.get("n_test", 500)),
            clean_acc=float(mnv2_main.get("test_acc", 0.0)),
            clean_macro_f1=float(mnv2_main.get("test_macro_f1", 0.0)),
        )
        if isinstance(ph_raw, dict)
        else None
    )

    anh_ngoai_raw = raw.get("anh_ngoai", {})
    external_eval: list[ExternalEvalMetric] = []
    if isinstance(anh_ngoai_raw, dict):
        for name in model_order:
            entry = anh_ngoai_raw.get(name)
            if isinstance(entry, dict) and "top1" in entry:
                external_eval.append(
                    ExternalEvalMetric(
                        model=str(entry.get("model", name)),
                        n=int(entry["n"]),
                        top1=float(entry["top1"]),
                        top1_correct=int(entry["top1_correct"]),
                        top5=float(entry["top5"]),
                        top5_correct=int(entry["top5_correct"]),
                        per_class={str(k): str(v) for k, v in entry.get("per_class", {}).items()},
                    )
                )

    ab_raw = raw.get("ablation_deeplabv3")
    ablation_deeplabv3 = None
    if isinstance(ab_raw, dict) and isinstance(ab_raw.get("acc"), dict):
        ablation_deeplabv3 = AblationSummaryMetric(
            model=str(ab_raw["model"]),
            n=int(ab_raw["n"]),
            acc_orig=float(ab_raw["acc"]["orig"]),
            acc_bg_only=float(ab_raw["acc"]["mask_person"]),
            acc_person_only=float(ab_raw["acc"]["only_person"]),
            gradcam_in_person_mean=float(ab_raw.get("gradcam", {}).get("person", {}).get("mean_cam_energy", 0.0)),
        )

    cal_raw = raw.get("calibration")
    calibration = None
    if isinstance(cal_raw, dict) and "temperature" in cal_raw:
        at_thr = cal_raw.get("test_at_threshold") or {}
        calibration = CalibrationMetric(
            model=str(cal_raw["model"]),
            temperature=float(cal_raw["temperature"]),
            threshold=float(cal_raw["threshold"]),
            ece_test_before=float(cal_raw["ece_test_before"]),
            ece_test_after=float(cal_raw["ece_test_after"]),
            accepted_rate=float(at_thr["ty_le_chap_nhan"]) if "ty_le_chap_nhan" in at_thr else None,
            accepted_accuracy=float(at_thr["acc_tren_anh_chap_nhan"]) if "acc_tren_anh_chap_nhan" in at_thr else None,
        )

    cnnv2_raw = raw.get("cnn_scratch_v2")
    cnn_scratch_v2 = (
        CnnV2Metric(
            test_acc=float(cnnv2_raw["test_acc"]),
            val_acc=float(cnnv2_raw["val_acc"]),
            epochs=int(cnnv2_raw["epochs"]),
        )
        if isinstance(cnnv2_raw, dict) and "test_acc" in cnnv2_raw
        else None
    )

    tta_ens = raw.get("tta_and_ensemble", {})
    ensemble_acc = tta_ens.get("ensemble_avg_noTTA_test_acc", tta_ens.get("ensemble_test_acc"))
    run_marker = raw.get("run_marker", {})
    train_dedup = raw.get("train_dedup", {})
    fp = raw.get("dataset_fingerprint", {}).get("all", "")

    return {
        "dataset": f"kienmaitrung287/sportsnap-v4-6900 (v4 sạch · 6.900 ảnh · 20 lớp · fp {fp})",
        "run_id": run_marker.get("run_id"),
        "test_lock_hash": test_lock.get("test_fingerprint"),
        "max_sim_to_train": train_dedup.get("max_sim_valid_test_to_train_after"),
        "class_names": known_labels,
        "models": models,
        "ensemble_test_acc": float(ensemble_acc) if ensemble_acc is not None else None,
        "kfold": kfold,
        "multi_seed": multi_seed,
        "extended_test_20pct": extended_test_20pct,
        "phash_check": phash_check,
        "external_eval": external_eval,
        "ablation_deeplabv3": ablation_deeplabv3,
        "calibration": calibration,
        "cnn_scratch_v2": cnn_scratch_v2,
    }


@router.get("/insights/extended", response_model=ExtendedInsightsResponse)
def extended_insights(request: Request) -> ExtendedInsightsResponse:
    data_dir = request.app.state.settings.EXPERIMENTS_PATH.parent
    summary_path = data_dir / "kaggle_experiment_summary.json"
    if not summary_path.is_file():
        raise APIError(404, "extended_insights_missing", "Chưa có dữ liệu thực nghiệm mở rộng từ Kaggle.")
    try:
        raw = json.loads(summary_path.read_text(encoding="utf-8"))
        known_labels = list(getattr(request.app.state, "labels", []) or [])
        if not known_labels and request.app.state.settings.LABELS_PATH.is_file():
            known_labels = json.loads(request.app.state.settings.LABELS_PATH.read_text(encoding="utf-8"))
        known_set = set(known_labels)

        if "main_run_seed42" in raw:
            parsed = _parse_extended_v4(raw, known_labels)
        else:
            main_v3 = raw.get("main_v3_verified", {})
            cpu_bench = raw.get("cpu_benchmark", {})
            models: list[ExtendedMainModel] = []
            for name in ("ResNet50", "MobileNetV2", "CNN_Scratch"):
                entry = main_v3.get(name)
                if not isinstance(entry, dict):
                    continue
                bench = cpu_bench.get(name, {}) if isinstance(cpu_bench, dict) else {}
                models.append(
                    ExtendedMainModel(
                        name=name,
                        val_acc=entry.get("val_acc"),
                        val_loss=entry.get("val_loss"),
                        best_epoch=entry.get("best_epoch"),
                        head_test_acc=entry.get("head_test_acc"),
                        test_acc=entry["test_acc"],
                        test_tta_acc=entry.get("test_tta_acc"),
                        test_macro_f1=entry.get("test_macro_f1"),
                        size_mb=bench.get("size_mb", entry.get("deploy_mb")),
                        cpu_ms=bench.get("cpu_ms"),
                    )
                )
            multi_seed = [
                MultiSeedMetric(model=model_name, **vals)
                for model_name, vals in raw.get("multi_seed", {}).items()
                if isinstance(vals, dict)
            ]
            external_eval = [
                ExternalEvalMetric(**raw[key])
                for key in ("anh_ngoai_resnet50", "anh_ngoai", "anh_ngoai_cnn_scratch")
                if isinstance(raw.get(key), dict)
            ]
            ens = main_v3.get("Ensemble_MNV2_ResNet50", {})
            parsed = {
                "dataset": str(raw.get("dataset", "")),
                "class_names": [str(c) for c in raw.get("class_names", known_labels)],
                "models": models,
                "ensemble_test_acc": ens.get("test_acc") if isinstance(ens, dict) else None,
                "kfold": main_v3.get("kfold_5_resnet50"),
                "multi_seed": multi_seed,
                "extended_test_20pct": raw.get("extended_test_20pct"),
                "phash_check": raw.get("phash_check"),
                "external_eval": external_eval,
                "ablation_deeplabv3": raw.get("ablation_deeplabv3"),
            }

        ablation_rows: list[AblationClassRow] = []
        ablation_csv = data_dir / "ablation_per_class.csv"
        if ablation_csv.is_file():
            with ablation_csv.open("r", encoding="utf-8-sig", newline="") as fh:
                for row in csv.DictReader(fh):
                    raw_label = row.get("lop") or row.get("cls") or ""
                    ablation_rows.append(
                        AblationClassRow(
                            label=_normalize_label(raw_label, known_set),
                            orig_ok=float(row.get("acc_orig", row.get("orig_ok", 0.0))),
                            bg_ok=float(row.get("acc_mask_person", row.get("bg_ok", 0.0))),
                            person_ok=float(row.get("acc_only_person", row.get("person_ok", 0.0))),
                            gradcam_in_person=float(row.get("cam_in_person", row.get("gradcam_in_person", 0.0))),
                        )
                    )

        insights_dir = request.app.state.settings.INSIGHTS_DIR
        gradcam_img: str | None = None
        for candidate in ("gradcam_compare_4models.png", "gradcam_compare_3models.png"):
            if (insights_dir / candidate).is_file():
                gradcam_img = candidate
                break

        color_ablation: ColorAblationSummary | None = None
        color_path = data_dir / "color_ablation.json"
        if color_path.is_file():
            color_raw = json.loads(color_path.read_text(encoding="utf-8"))
            chart_name = color_raw.get("chart_image")
            if chart_name and not (insights_dir / str(chart_name)).is_file():
                color_raw["chart_image"] = None
            color_ablation = ColorAblationSummary.model_validate(color_raw)

        return ExtendedInsightsResponse(
            **parsed,
            ablation_per_class=ablation_rows,
            gradcam_comparison_image=gradcam_img,
            color_ablation=color_ablation,
        )
    except (OSError, KeyError, ValueError, ValidationError) as exc:
        logger.exception("Failed to build extended insights: %s", exc)
        raise APIError(500, "internal_error", "Không thể đọc dữ liệu thực nghiệm mở rộng.") from exc


@router.get("/insights/files/{name:path}")
def insight_file(request: Request, name: str) -> FileResponse:
    directory = request.app.state.settings.INSIGHTS_DIR
    path = (directory / name).resolve()
    if path.parent != directory or path.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"} or not path.is_file():
        raise APIError(404, "image_not_found", "Không tìm thấy ảnh phân tích.")
    return FileResponse(path)
