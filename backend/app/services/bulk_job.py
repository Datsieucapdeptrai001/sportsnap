"""Disk-backed bulk jobs; only a single inference batch is held in memory."""

import csv
import io
import logging
import re
import shutil
import tempfile
import unicodedata
import warnings
from collections.abc import Callable, Iterator
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from threading import Event, Lock
from time import monotonic
from typing import BinaryIO
from uuid import uuid4
from zipfile import BadZipFile, ZipFile

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.datastructures import UploadFile

from app.core.config import Settings
from app.core.errors import APIError
from app.schemas import (
    BulkItem,
    BulkItemPatchRequest,
    BulkItemPatchResponse,
    BulkResultItem,
    BulkResults,
    BulkResultsQuery,
    BulkStatus,
    BulkSummary,
    ClassConfidence,
)
from app.services.inference import Classifier, SUPPORTED_CONTENT_TYPES, SUPPORTED_FORMATS, preprocess_image


logger = logging.getLogger(__name__)
TERMINAL = {"done", "error", "cancelled"}


def safe_filename(name: str, used: set[str]) -> str:
    name = name.replace("\\", "/").rsplit("/", 1)[-1]
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]', "_", name).strip().rstrip(". ")
    name = name.encode("utf-8")[:180].decode("utf-8", errors="ignore").rstrip(". ")
    if not name or name in {".", ".."}:
        name = "file"
    if re.fullmatch(r"(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])", name.split(".")[0]):
        name = "_" + name
    path = Path(name)
    candidate, index = name, 2
    while candidate.casefold() in used:
        candidate = f"{path.stem}_{index}{path.suffix}"
        index += 1
    used.add(candidate.casefold())
    return candidate


def label_folder(label: str) -> str:
    normal = unicodedata.normalize("NFKD", label.lower().replace("đ", "d"))
    normal = "".join(char for char in normal if not unicodedata.combining(char))
    return re.sub(r"[^a-z0-9_]", "", re.sub(r"\s+", "_", normal)) or "sport"


def normalize_search(text: str) -> str:
    normal = unicodedata.normalize("NFKD", text.casefold().replace("đ", "d"))
    stripped = "".join(char for char in normal if not unicodedata.combining(char))
    return re.sub(r"[\s_-]+", " ", stripped).strip()


def csv_cell(value: object) -> str:
    text = "" if value is None else str(value)
    return "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text


@dataclass
class InputImage:
    filename: str
    path: Path
    error: str | None = None


@dataclass
class BulkJob:
    job_id: str
    directory: Path
    status: str = "queued"
    inputs: list[InputImage] = field(default_factory=list)
    items: list[BulkItem] = field(default_factory=list)
    originals: dict[int, BulkItem] = field(default_factory=dict)
    edit_version: int = 0
    built_version: int = 0
    error: str | None = None
    finished_at: float | None = None
    cancel: Event = field(default_factory=Event)
    io_lock: Lock = field(default_factory=Lock)
    future: Future[None] | None = None
    downloads: int = 0
    files_removed: bool = False


class BulkJobStore:
    def __init__(
        self, config: Settings, model: Classifier | None, labels: list[str], model_lock: Lock,
    ) -> None:
        self.config = config
        self.model = model
        self.labels = labels
        self.preprocess = config.PREPROCESS
        self.model_lock = model_lock
        self.lock = Lock()
        self.jobs: dict[str, BulkJob] = {}
        self.expired: set[str] = set()
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="sportsnap-bulk")

    def set_active_model(
        self, model: Classifier | None, labels: list[str], preprocess: str
    ) -> None:
        self.model = model
        self.labels = labels
        self.preprocess = preprocess

    def reserve(self) -> BulkJob:
        with self.lock:
            if sum(job.status not in TERMINAL for job in self.jobs.values()) >= self.config.BULK_MAX_ACTIVE_JOBS:
                raise APIError(409, "job_not_ready", "Đã đủ lượt phân loại đang chờ hoặc chạy. Vui lòng đợi.")
            self.config.BULK_TEMP_DIR.mkdir(parents=True, exist_ok=True)
            directory = Path(tempfile.mkdtemp(prefix="job-", dir=self.config.BULK_TEMP_DIR))
            job = BulkJob(uuid4().hex, directory)
            self.jobs[job.job_id] = job
            return job

    def discard(self, job: BulkJob) -> None:
        with self.lock:
            self.jobs.pop(job.job_id, None)
        self._remove_files(job)

    def _remove_files(self, job: BulkJob) -> None:
        with job.io_lock:
            if job.downloads == 0 and job.directory.exists():
                shutil.rmtree(job.directory, ignore_errors=True)

    def stage(self, job: BulkJob, files: list[UploadFile]) -> None:
        used: set[str] = set()
        limit = self.config.MAX_UPLOAD_MB * 1024 * 1024
        source_dir = job.directory / "input"
        source_dir.mkdir()

        def save(source: BinaryIO, name: str, supported: bool, size: int | None) -> None:
            if len(job.inputs) >= self.config.MAX_BULK_FILES:
                raise APIError(413, "too_many_files", f"Chỉ được gửi tối đa {self.config.MAX_BULK_FILES} tệp mỗi lượt.")
            filename = safe_filename(name, used)
            path = source_dir / filename
            actual = 0
            error = None
            try:
                with path.open("wb") as target:
                    while chunk := source.read(1024 * 1024):
                        actual += len(chunk)
                        target.write(chunk)
            except (BadZipFile, RuntimeError, NotImplementedError):
                error = "corrupt"
            if actual > limit or (size is not None and size > limit):
                error = "too_large"
            if error is None and not supported:
                error = "unsupported_format"
            job.inputs.append(InputImage(filename, path, error))

        archive = len(files) == 1 and (files[0].filename or "").lower().endswith(".zip")
        if archive:
            try:
                with ZipFile(files[0].file) as zipped:
                    entries = [entry for entry in zipped.infolist() if not entry.is_dir()]
                    if len(entries) > self.config.MAX_BULK_FILES:
                        raise APIError(413, "too_many_files", f"ZIP vượt giới hạn {self.config.MAX_BULK_FILES} tệp.")
                    for entry in entries:
                        try:
                            with zipped.open(entry) as source:
                                save(source, entry.filename, Path(entry.filename).suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}, entry.file_size)
                        except (BadZipFile, RuntimeError, NotImplementedError):
                            # Unreadable members still receive an individual error row.
                            filename = safe_filename(entry.filename, used)
                            path = source_dir / filename
                            path.touch()
                            job.inputs.append(InputImage(filename, path, "corrupt"))
            except BadZipFile as exc:
                raise APIError(422, "invalid_image", "Không đọc được tệp ZIP. Vui lòng chọn tệp khác.") from exc
        else:
            for upload in files:
                save(upload.file, upload.filename or "file", upload.content_type in SUPPORTED_CONTENT_TYPES, upload.size)
        if not job.inputs:
            raise APIError(400, "bad_request", "Vui lòng chọn ảnh hoặc ZIP chứa ảnh.")

    def submit(self, job: BulkJob) -> None:
        job.future = self.executor.submit(self._run, job)

    def _run(self, job: BulkJob) -> None:
        try:
            with self.lock:
                if job.cancel.is_set():
                    return
                job.status = "running"
            for offset in range(0, len(job.inputs), self.config.BULK_BATCH_SIZE):
                if job.cancel.is_set():
                    return
                inputs = job.inputs[offset:offset + self.config.BULK_BATCH_SIZE]
                items = [BulkItem(filename=image.filename, error=image.error) for image in inputs]
                valid: list[int] = []
                arrays: list[np.ndarray] = []
                with self.model_lock:
                    if job.cancel.is_set():
                        return
                    active_model = self.model
                    active_labels = list(self.labels)
                    active_preprocess = self.preprocess
                for index, image in enumerate(inputs):
                    if job.cancel.is_set():
                        return
                    if image.error:
                        continue
                    try:
                        with job.io_lock:
                            if job.cancel.is_set() or job.files_removed:
                                return
                            raw_bytes = image.path.read_bytes()
                        arrays.append(preprocess_image(raw_bytes, preprocess=active_preprocess))
                        valid.append(index)
                    except APIError as exc:
                        items[index].error = "unsupported_format" if exc.body.error.code == "unsupported_format" else "corrupt"
                    except OSError:
                        items[index].error = "corrupt"
                if valid:
                    batch = np.concatenate(arrays, axis=0)
                    del arrays
                    with self.model_lock:
                        if job.cancel.is_set():
                            return
                        if active_model is None:
                            raise RuntimeError("Model is not available")
                        outputs = np.asarray(active_model.predict(batch, verbose=0))
                    del batch
                    if (outputs.shape != (len(valid), len(active_labels)) or not active_labels
                            or not np.isfinite(outputs).all() or (outputs < 0).any() or (outputs > 1).any()):
                        raise ValueError("Invalid model output")
                    for index, probabilities in zip(valid, outputs):
                        top3 = [ClassConfidence(label=active_labels[int(i)], confidence=float(probabilities[i]))
                                for i in np.argsort(-probabilities, kind="stable")[:3]]
                        uncertain = top3[0].confidence < self.config.CONFIDENCE_THRESHOLD
                        items[index] = BulkItem(
                            filename=inputs[index].filename, label=top3[0].label,
                            confidence=top3[0].confidence, is_uncertain=uncertain, top3=top3,
                            folder="chua_chac_chan" if uncertain else label_folder(top3[0].label),
                        )
                with self.lock:
                    if job.cancel.is_set():
                        return
                    job.items.extend(items)
            with self.lock:
                ver_snap = job.edit_version
                inputs_snap = list(job.inputs)
                items_snap = [it.model_copy(deep=True) for it in job.items]
            with job.io_lock:
                if job.cancel.is_set():
                    return
                self._write_zip(job, inputs_snap, items_snap)
                job.built_version = ver_snap
            with self.lock:
                if not job.cancel.is_set():
                    job.status = "done"
                    job.finished_at = monotonic()
        except Exception:
            if not job.cancel.is_set():
                logger.exception("Bulk inference failed.")
                with self.lock:
                    if not job.cancel.is_set():
                        job.status = "error"
                        job.error = "Không thể hoàn tất phân loại. Vui lòng thử lại."
                        job.finished_at = monotonic()
        finally:
            if job.cancel.is_set():
                self._remove_files(job)

    @staticmethod
    def _format_csv_text(items: list[BulkItem]) -> str:
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["filename", "predicted", "confidence", "top2", "top2_confidence", "folder", "error"])
        for item in items:
            if item.excluded:
                continue
            second = item.top3[1] if len(item.top3) > 1 else None
            writer.writerow([csv_cell(value) for value in (
                item.filename, item.label, item.confidence, second.label if second else None,
                second.confidence if second else None, item.folder, item.error,
            )])
        return buf.getvalue()

    def _write_zip(self, job: BulkJob, inputs: list[InputImage], items: list[BulkItem]) -> None:
        report = job.directory / "report.csv"
        report.write_bytes(self._format_csv_text(items).encode("utf-8-sig"))
        with ZipFile(job.directory / "result.zip", "w") as archive:
            for image, item in zip(inputs, items):
                if job.cancel.is_set():
                    return
                if item.excluded:
                    continue
                archive.write(image.path, f"{item.folder}/{item.filename}")
            archive.write(report, "report.csv")

    def _get(self, job_id: str) -> BulkJob:
        if job_id in self.expired:
            raise APIError(410, "job_expired", "Lượt phân loại đã hết hạn. Vui lòng gửi lại ảnh.")
        job = self.jobs.get(job_id)
        if job is None:
            raise APIError(404, "job_not_found", "Không tìm thấy lượt phân loại.")
        return job

    def snapshot(self, job_id: str) -> BulkStatus:
        self.cleanup()
        with self.lock:
            job = self._get(job_id)
            return BulkStatus(
                status=job.status, **self._summary(job).model_dump(),
                # Keep the old status payload compatible; result browsing uses results().
                items=[item.model_copy(deep=True) for item in job.items[:50]], error=job.error,
                files_removed=job.files_removed,
            )

    @staticmethod
    def _summary(job: BulkJob) -> BulkSummary:
        counts: dict[str, int] = {}
        for item in job.items:
            if not item.excluded and item.label:
                counts[item.label] = counts.get(item.label, 0) + 1
        return BulkSummary(
            total=len(job.inputs), processed=len(job.items), counts=counts,
            uncertain=sum(not item.excluded and item.is_uncertain for item in job.items),
            errors=sum(not item.excluded and item.error is not None for item in job.items),
        )

    @staticmethod
    def _representatives(job: BulkJob) -> dict[str, int]:
        best: dict[str, tuple[tuple[bool, float, int], int]] = {}
        for index, item in enumerate(job.items):
            if item.excluded or item.error is not None or not item.label:
                continue
            # Prefer natural AI predictions for representative folder thumbnails unless only manual overrides exist.
            rank = (not item.manual_override, item.confidence if item.confidence is not None else 0.0, -index)
            prev = best.get(item.label)
            if prev is None or rank > prev[0]:
                best[item.label] = (rank, index)
        return {label: pair[1] for label, pair in best.items()}

    def results(self, job_id: str, query: BulkResultsQuery) -> BulkResults:
        limit = query.limit if query.limit is not None else self.config.BULK_RESULTS_PAGE_SIZE
        if limit > self.config.BULK_RESULTS_MAX_LIMIT:
            raise APIError(400, "bad_request", f"Mỗi trang chỉ được có tối đa {self.config.BULK_RESULTS_MAX_LIMIT} kết quả.")
        needle = normalize_search(query.q.strip()) if query.q else ""
        self.cleanup()
        with self.lock:
            job = self._get(job_id)
            summary = self._summary(job)
            representatives = self._representatives(job)
            excluded_count = sum(item.excluded for item in job.items)
            classes = list(self.labels)
            # Snapshot all processed results before filtering, sorting or paging.
            rows = [
                (index, item.model_copy(deep=True))
                for index, item in enumerate(job.items)
                if item.excluded == query.excluded
                and (not query.label or item.label == query.label)
                and (not query.uncertain or item.is_uncertain)
                and (not needle or needle in normalize_search(item.filename))
            ]
        if query.sort == "filename":
            rows.sort(key=lambda row: (row[1].filename.casefold(), row[0]))
        else:
            direction = -1 if query.sort == "confidence_desc" else 1
            rows.sort(key=lambda row: (
                row[1].confidence is None,
                direction * row[1].confidence if row[1].confidence is not None else 0,
                row[0],
            ))
        return BulkResults(
            items=[BulkResultItem(index=index, **item.model_dump()) for index, item in rows[query.offset:query.offset + limit]],
            total=len(rows),
            offset=query.offset,
            limit=limit,
            summary=summary,
            representatives=representatives,
            excluded_count=excluded_count,
            classes=classes,
        )

    def update_item(self, job_id: str, index: int, patch: BulkItemPatchRequest) -> BulkItemPatchResponse:
        self.cleanup()
        with self.lock:
            job = self._get(job_id)
            if job.files_removed or job.status in {"cancelled", "error"}:
                raise APIError(409, "job_not_ready", "Không thể chỉnh sửa kết quả khi tệp tạm đã xóa hoặc lượt đã hủy.")
            if index < 0 or index >= len(job.items):
                raise APIError(404, "image_not_found", "Không tìm thấy ảnh trong lượt phân loại.")
            if index not in job.originals:
                job.originals[index] = job.items[index].model_copy(deep=True)
            orig = job.originals[index]
            current = job.items[index]

            if patch.reset:
                job.items[index] = orig.model_copy(deep=True)
                job.originals.pop(index, None)
                job.edit_version += 1
            else:
                if patch.label is None and patch.excluded is None:
                    raise APIError(400, "bad_request", "Vui lòng cung cấp môn thể thao hoặc trạng thái loại bỏ.")
                if patch.label is not None:
                    if current.error is not None:
                        raise APIError(400, "bad_request", "Không thể gán môn thể thao cho tệp bị lỗi.")
                    clean_label = patch.label.strip()
                    if clean_label not in self.labels:
                        raise APIError(400, "bad_request", "Môn thể thao được chọn không hợp lệ.")
                    current.label = clean_label
                    current.is_uncertain = False
                    current.manual_override = True
                    current.original_label = orig.label
                    current.folder = label_folder(clean_label)
                    if patch.excluded is None:
                        current.excluded = False
                if patch.excluded is not None:
                    current.excluded = patch.excluded
                job.edit_version += 1

            updated = job.items[index].model_copy(deep=True)
            summary = self._summary(job)
            representatives = self._representatives(job)
            excluded_count = sum(it.excluded for it in job.items)
        return BulkItemPatchResponse(
            item=BulkResultItem(index=index, **updated.model_dump()),
            summary=summary,
            representatives=representatives,
            excluded_count=excluded_count,
        )

    def export_csv(self, job_id: str) -> bytes:
        self.cleanup()
        with self.lock:
            job = self._get(job_id)
            if job.status != "done":
                raise APIError(409, "job_not_ready", "Chỉ có thể xuất CSV khi phân loại đã hoàn tất.")
            items_snap = [it.model_copy(deep=True) for it in job.items]
        return self._format_csv_text(items_snap).encode("utf-8-sig")

    def image(self, job_id: str, index: int, thumbnail: bool) -> bytes:
        self.cleanup()
        with self.lock:
            job = self._get(job_id)
            if index < 0 or index >= len(job.inputs):
                raise APIError(404, "image_not_found", "Không tìm thấy ảnh trong lượt phân loại.")
            source = job.inputs[index]
            invalid = source.error is not None or (index < len(job.items) and job.items[index].error is not None)
        # Serialise cache generation with deletion, without holding the store lock.
        with job.io_lock:
            if (invalid or job.files_removed or job.cancel.is_set()
                    or job_id in self.expired or not source.path.is_file()):
                raise APIError(404, "image_not_found", "Ảnh không còn tồn tại hoặc không thể đọc được.")
            directory = job.directory / ("thumbs" if thumbnail else "images")
            cached = directory / f"{index}.jpg"
            if cached.is_file():
                return cached.read_bytes()
            side = self.config.BULK_THUMB_MAX_SIDE if thumbnail else self.config.BULK_IMAGE_MAX_SIDE
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("error", Image.DecompressionBombWarning)
                    with Image.open(source.path) as original:
                        if original.format not in SUPPORTED_FORMATS:
                            raise ValueError("Unsupported display image format")
                        original.verify()
                    with Image.open(source.path) as original:
                        # Display-only resizing; model preprocessing stays untouched.
                        image = ImageOps.exif_transpose(original).convert("RGB")
                        image.thumbnail((side, side), Image.Resampling.LANCZOS)
                        directory.mkdir(exist_ok=True)
                        image.save(cached, format="JPEG", quality=self.config.BULK_PREVIEW_JPEG_QUALITY)
                return cached.read_bytes()
            except (OSError, ValueError, SyntaxError, UnidentifiedImageError,
                    Image.DecompressionBombWarning, Image.DecompressionBombError) as exc:
                cached.unlink(missing_ok=True)
                raise APIError(404, "image_not_found", "Ảnh bị hỏng hoặc không thể đọc được.") from exc

    def cancel_job(self, job_id: str) -> BulkStatus:
        self.cleanup()
        with self.lock:
            job = self._get(job_id)
            job.cancel.set()
            # Deleting files after completion is cleanup, not cancellation.
            if job.status not in TERMINAL:
                job.status = "cancelled"
            job.files_removed = True
            if job.finished_at is None:
                job.finished_at = monotonic()
            if job.future:
                job.future.cancel()
        self._remove_files(job)
        return self.snapshot(job_id)

    def download(self, job_id: str) -> tuple[Iterator[bytes], Callable[[], None]]:
        self.cleanup()
        with self.lock:
            job = self._get(job_id)
            if job.status != "done" or job.files_removed:
                raise APIError(409, "job_not_ready", "Chỉ có thể tải ZIP khi phân loại đã hoàn tất.")
            target_ver = job.edit_version
            needs_rebuild = job.built_version != target_ver
            inputs_snap = list(job.inputs) if needs_rebuild else []
            items_snap = [it.model_copy(deep=True) for it in job.items] if needs_rebuild else []

        if needs_rebuild:
            with job.io_lock:
                if not job.files_removed and not job.cancel.is_set() and job.built_version != target_ver:
                    self._write_zip(job, inputs_snap, items_snap)
                    job.built_version = target_ver

        # Open before responding, and keep a lease until streaming finishes.
        with self.lock:
            job = self._get(job_id)
            if job.status != "done" or job.files_removed:
                raise APIError(409, "job_not_ready", "Chỉ có thể tải ZIP khi phân loại đã hoàn tất.")
            with job.io_lock:
                stream = (job.directory / "result.zip").open("rb")
                job.downloads += 1

        def release() -> None:
            with job.io_lock:
                if not stream.closed:
                    stream.close()
                    job.downloads -= 1
            if job.cancel.is_set() or job.job_id in self.expired:
                self._remove_files(job)

        def chunks() -> Iterator[bytes]:
            try:
                while chunk := stream.read(1024 * 1024):
                    yield chunk
            finally:
                release()

        return chunks(), release

    def cleanup(self) -> None:
        now = monotonic()
        with self.lock:
            old = [job for job in self.jobs.values() if job.finished_at is not None
                   and now >= job.finished_at + self.config.BULK_TTL_SECONDS]
            for job in old:
                self.expired.add(job.job_id)
                del self.jobs[job.job_id]
        for job in old:
            self._remove_files(job)

    def close(self) -> None:
        with self.lock:
            jobs = list(self.jobs.values())
            for job in jobs:
                job.cancel.set()
        self.executor.shutdown(wait=True, cancel_futures=True)
        for job in jobs:
            self._remove_files(job)
