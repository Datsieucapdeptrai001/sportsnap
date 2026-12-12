import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileSpreadsheet,
  FolderCheck,
  ImageOff,
  Layers,
  LoaderCircle,
  RotateCcw,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { CorrectSportDialog } from '../components/correct-sport-dialog'
import { ConfidenceLanes } from '../components/confidence-lanes'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Progress } from '../components/ui/progress'
import { SelectField } from '../components/ui/select-field'
import { Skeleton } from '../components/ui/skeleton'
import { SportArButton } from '../components/sport-ar-button'
import { topSportSuggestions } from '../lib/ar'
import {
  cancelBulkJob,
  createBulkJob,
  downloadBulkCsv,
  downloadBulkJob,
  getBulkImageUrl,
  getBulkResults,
  getBulkThumbnailUrl,
  getClasses,
  updateBulkItem,
  type BulkItemPatchPayload,
  type BulkResultItem,
  type BulkResults,
  type BulkSort,
  type BulkState,
  type BulkStatus,
} from '../lib/api'
import {
  BULK_PAGE_SIZE,
  bulkPagination,
  bulkResultsQuery,
  bulkStatusAfterRemoval,
  changeBulkFilters,
  initialBulkView,
  isBulkTerminal,
  moveBulkLightbox,
  pollBulkJob,
  toggleBulkLabel,
} from '../lib/bulk'
import { SPORT_MODEL_FILES } from '../lib/sport-models'
import { isHeicFile } from '../lib/samples'
import { sportNameVi } from '../lib/sport-names'
import { getSportRule } from '../lib/sport-rules'
import { cn } from '../lib/utils'

const DEFAULT_SPORT_CLASSES = Object.keys(SPORT_MODEL_FILES)

const stateLabels: Record<BulkState, string> = {
  queued: 'Đang chờ xử lý',
  running: 'Đang phân loại ảnh',
  done: 'Đã phân loại xong',
  error: 'Phân loại thất bại',
  cancelled: 'Đã hủy lượt phân loại',
}

const fileErrors: Record<string, string> = {
  unsupported_format: 'Định dạng không hỗ trợ',
  corrupt: 'Ảnh hỏng hoặc không đọc được',
  too_large: 'Vượt dung lượng cho phép',
}

function formatPercent(value: number): string {
  return `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} KB`
  return `${(bytes / (1024 * 1024)).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`
}

function BulkImage({ src, filename, large = false }: { src: string; filename: string; large?: boolean }) {
  const [failed, setFailed] = useState(false)
  return failed ? (
    <span className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl bg-lane p-4 text-center text-xs text-muted-foreground">
      <ImageOff size={24} aria-hidden="true" />
      Không thể xem ảnh này
    </span>
  ) : (
    <img
      src={src}
      alt={filename}
      loading={large ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={large ? 'mx-auto max-h-[50svh] max-w-full rounded-xl object-contain' : 'size-full object-cover'}
    />
  )
}

function UncertainBadge() {
  return (
    <span className="inline-block rounded-full border border-warning-line bg-warning-surface px-2 py-0.5 text-[11px] font-medium text-warning">
      Không chắc chắn
    </span>
  )
}

function ManualBadge({ originalLabel, currentLabel }: { originalLabel?: string | null; currentLabel?: string | null }) {
  const changed = Boolean(originalLabel && currentLabel && originalLabel !== currentLabel)
  return (
    <span
      title={changed && originalLabel ? `Dự đoán ban đầu của AI: ${sportNameVi(originalLabel)}` : 'Đã xác nhận thủ công'}
      className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
    >
      <Check size={11} aria-hidden="true" />
      {changed ? 'Đã đổi môn' : 'Đã xác nhận'}
    </span>
  )
}

function BulkLightbox({
  jobId,
  item,
  items,
  sportOptions,
  savingIndex,
  onChange,
  onClose,
  onPatchItem,
  onOpenRuleDrawer,
}: {
  jobId: string
  item: BulkResultItem
  items: BulkResultItem[]
  sportOptions: { value: string; label: string }[]
  savingIndex: number | null
  onChange: Dispatch<SetStateAction<number | null>>
  onClose: () => void
  onPatchItem: (target: BulkResultItem, payload: BulkItemPatchPayload, opts?: { advanceLightbox?: boolean }) => Promise<void>
  onOpenRuleDrawer?: (label: string) => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  function close() {
    dialogRef.current?.close()
    onClose()
  }

  function move(direction: -1 | 1) {
    onChange((current) => moveBulkLightbox(items, current ?? item.index, direction))
  }

  const position = items.findIndex((entry) => entry.index === item.index)
  const displayLabel = item.label ?? ''
  const suggestions = item.label
    ? topSportSuggestions({ label: item.label, confidence: item.confidence ?? 0, top3: item.top3 })
    : []
  const isSaving = savingIndex === item.index

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Xem ảnh ${item.filename}`}
      className="fixed inset-0 m-auto max-h-[95svh] w-[calc(100%_-_1rem)] max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-2xl backdrop:bg-black/75 sm:p-6"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          move(event.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-all text-sm font-semibold text-foreground">{item.filename}</h2>
          {!item.error && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Thư mục xuất ZIP: <code className="rounded bg-muted px-1.5 py-0.5">{item.excluded ? '(đã loại bỏ)' : `${item.folder}/`}</code>
            </p>
          )}
        </div>
        <Button autoFocus variant="outline" className="size-11 shrink-0 p-0" aria-label="Đóng ảnh" onClick={close}>
          <X size={20} aria-hidden="true" />
        </Button>
      </div>

      {item.error ? (
        <div className="flex min-h-48 w-full flex-col items-center justify-center gap-2 rounded-xl border border-destructive/30 bg-lane p-6 text-center text-sm text-muted-foreground">
          <ImageOff size={32} className="text-destructive/80" aria-hidden="true" />
          <p className="font-medium text-foreground">Tệp không hợp lệ — không thể hiển thị ảnh xem trước</p>
          <p className="text-xs text-destructive">{fileErrors[item.error] ?? 'Không đọc được tệp'}</p>
        </div>
      ) : (
        <BulkImage key={item.index} src={getBulkImageUrl(jobId, item.index)} filename={item.filename} large />
      )}

      <div className="mt-4 flex items-center justify-between gap-3">
        <Button variant="outline" disabled={items.length < 2} aria-label="Ảnh trước" onClick={() => move(-1)}>
          <ChevronLeft size={20} aria-hidden="true" />
        </Button>
        <p className="text-center text-sm tabular-nums">
          Ảnh {position + 1} / {items.length} trong trang
        </p>
        <Button variant="outline" disabled={items.length < 2} aria-label="Ảnh sau" onClick={() => move(1)}>
          <ChevronRight size={20} aria-hidden="true" />
        </Button>
      </div>

      <div className="mt-4 space-y-4">
        {!item.error && (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-2xl font-bold tracking-tight">
                {displayLabel ? sportNameVi(displayLabel) : ''}
              </p>
              {item.manual_override && item.original_label && item.original_label !== item.label ? (
                <span className="rounded-full bg-primary/12 px-2.5 py-0.5 text-xs font-semibold text-primary">
                  Đã sửa tay
                </span>
              ) : (
                <p className={cn('text-xl font-semibold tabular-nums', item.is_uncertain ? 'text-warning' : 'text-primary')}>
                  {formatPercent(item.confidence ?? 0)}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {item.is_uncertain && <UncertainBadge />}
              {item.manual_override && <ManualBadge originalLabel={item.original_label} currentLabel={item.label} />}
              {item.manual_override && item.original_label && item.original_label !== item.label && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  AI dự đoán ban đầu: <strong>{sportNameVi(item.original_label)}</strong>
                  {item.confidence !== null ? ` (${formatPercent(item.confidence)})` : ''}
                </span>
              )}
              {item.manual_override && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void onPatchItem(item, { reset: true })}
                  className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-muted-foreground underline hover:text-foreground disabled:opacity-50"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  Khôi phục nhãn AI
                </button>
              )}
            </div>

            {item.is_uncertain && suggestions.length > 0 && (
              <div className="space-y-2 rounded-xl border border-warning-line/70 bg-warning-surface/40 p-3.5">
                <p className="text-xs font-medium text-warning">
                  Độ tin cậy dưới 60% — bấm chọn nhanh môn đúng (tự động chuyển thư mục ZIP, cập nhật CSV &amp; mở khóa 3D/AR):
                </p>
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((alt, idx) => (
                    <button
                      key={alt.label}
                      type="button"
                      disabled={isSaving}
                      onClick={() => void onPatchItem(item, { label: alt.label })}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-warning-line/70 bg-card px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary hover:bg-primary/10 disabled:opacity-50"
                    >
                      <span className="font-bold text-warning tabular-nums">{idx + 1}.</span>
                      <span>{sportNameVi(alt.label)}</span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">{formatPercent(alt.confidence)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-border/80 bg-lane/60 p-3.5">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-foreground">Chỉnh nhãn thủ công (20 môn)</p>
                  <p className="text-[11px] text-muted-foreground">
                    Đổi môn sẽ cập nhật ngay số đếm các môn, tệp ZIP tải về và bảng CSV.
                  </p>
                </div>
                <SelectField
                  ariaLabel="Chọn môn thể thao cho ảnh này"
                  value={displayLabel}
                  disabled={isSaving}
                  onChange={(nextLabel) => {
                    if (nextLabel && nextLabel !== item.label) {
                      void onPatchItem(item, { label: nextLabel })
                    }
                  }}
                  options={sportOptions}
                  className="h-11 w-full sm:w-64 text-sm"
                />
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold">Ba dự đoán hàng đầu từ AI</h3>
              <ConfidenceLanes predictions={item.top3} uncertain={item.is_uncertain} />
            </div>

            <SportArButton
              key={item.index}
              label={displayLabel}
              predictedLabel={item.original_label ?? displayLabel}
              isUncertain={item.is_uncertain && !item.manual_override}
              confidence={item.confidence ?? undefined}
              top3={item.top3}
            />
            {onOpenRuleDrawer && getSportRule(displayLabel) && (
              <div>
                <Button
                  variant="outline"
                  className="min-h-12 w-full border-primary/30 bg-primary-soft text-primary enabled:hover:bg-primary enabled:hover:text-primary-foreground"
                  onClick={() => onOpenRuleDrawer(displayLabel)}
                >
                  <BookOpen size={17} aria-hidden="true" />
                  Xem luật môn {sportNameVi(displayLabel)}
                </Button>
              </div>
            )}
          </>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
          {item.excluded ? (
            <Button
              variant="outline"
              disabled={isSaving}
              onClick={() => void onPatchItem(item, { excluded: false }, { advanceLightbox: true })}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Khôi phục ảnh vào kết quả
            </Button>
          ) : (
            <Button
              variant="outline"
              disabled={isSaving}
              className="border-destructive/40 text-destructive hover:bg-destructive/10"
              onClick={() => void onPatchItem(item, { excluded: true }, { advanceLightbox: true })}
            >
              <Trash2 size={16} aria-hidden="true" />
              Loại bỏ ảnh này khỏi ZIP &amp; CSV
            </Button>
          )}
        </div>
      </div>
    </dialog>
  )
}

interface ResultsState {
  requestKey: string
  queryKey: string
  data: BulkResults | null
  error: string
}

const BULK_JOB_STORAGE_KEY = 'sportsnap.bulk.job_id'

function readSavedBulkJobId(): string | null {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const fromUrl = (params.get('job') ?? params.get('job_id') ?? '').trim()
      if (/^[A-Za-z0-9_-]{8,64}$/.test(fromUrl)) {
        sessionStorage.setItem(BULK_JOB_STORAGE_KEY, fromUrl)
        return fromUrl
      }
    }
    const id = sessionStorage.getItem(BULK_JOB_STORAGE_KEY)?.trim()
    return id || null
  } catch {
    return null
  }
}

function saveBulkJobId(jobId: string | null): void {
  try {
    if (jobId) sessionStorage.setItem(BULK_JOB_STORAGE_KEY, jobId)
    else sessionStorage.removeItem(BULK_JOB_STORAGE_KEY)
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function BulkPage({
  active,
  incomingFiles = null,
  onIncomingConsumed,
  onOpenRuleDrawer,
}: {
  active: boolean
  incomingFiles?: { files: File[]; nonce: number } | null
  onIncomingConsumed?: () => void
  onOpenRuleDrawer?: (label: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const requestRef = useRef<AbortController | null>(null)
  const resultsRequestRef = useRef<AbortController | null>(null)
  const stopPolling = useRef<(() => void) | null>(null)
  const urls = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const restoredJobRef = useRef(false)
  const [files, setFiles] = useState<File[]>(() => incomingFiles?.files ?? [])
  const [jobId, setJobId] = useState<string | null>(() => {
    const saved = readSavedBulkJobId()
    if (saved) restoredJobRef.current = true
    return saved
  })
  const [job, setJob] = useState<BulkStatus | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadPercent, setUploadPercent] = useState(0)
  const [busy, setBusy] = useState(false)
  const [busyCsv, setBusyCsv] = useState(false)
  const [savingIndex, setSavingIndex] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [retryVersion, setRetryVersion] = useState(0)
  const [filesRemoved, setFilesRemoved] = useState(false)
  const [view, setView] = useState(initialBulkView)
  const [searchInput, setSearchInput] = useState('')
  const [resultsState, setResultsState] = useState<ResultsState | null>(null)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [editingItem, setEditingItem] = useState<BulkResultItem | null>(null)
  const [availableClasses, setAvailableClasses] = useState<string[]>(DEFAULT_SPORT_CLASSES)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [startTime, setStartTime] = useState<number | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)

  const removed = filesRemoved || !!job?.files_removed
  const terminal = job ? isBulkTerminal(job.status) : false
  const running = !!jobId && !terminal
  const disabled = uploading || running || busy
  const readyForResults = !!job && (job.processed > 0 || terminal)
  const queryKey = JSON.stringify([jobId, view])
  const requestKey = JSON.stringify([queryKey, job?.processed, job?.status, retryVersion])
  const results = resultsState?.queryKey === queryKey ? resultsState.data : null
  const resultsError = resultsState?.requestKey === requestKey ? resultsState.error : ''
  const loading = !!jobId && readyForResults && !removed && resultsState?.requestKey !== requestKey

  useEffect(() => {
    const controller = new AbortController()
    getClasses(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted && list.length > 0) setAvailableClasses(list)
      })
      .catch(() => {
        // Keep DEFAULT_SPORT_CLASSES fallback
      })
    return () => controller.abort()
  }, [])

  // Debounce filename search input into BulkView.q
  useEffect(() => {
    const trimmed = searchInput.trim()
    if ((view.q ?? '') === trimmed) return
    const timer = window.setTimeout(() => {
      setLightboxIndex(null)
      setView((cur) => changeBulkFilters(cur, { q: trimmed }))
    }, 220)
    return () => window.clearTimeout(timer)
  }, [searchInput, view.q])

  useEffect(() => {
    const downloads = urls.current
    return () => {
      requestRef.current?.abort()
      resultsRequestRef.current?.abort()
      stopPolling.current?.()
      downloads.forEach((timer, url) => {
        clearTimeout(timer)
        URL.revokeObjectURL(url)
      })
      downloads.clear()
    }
  }, [])

  useEffect(() => {
    if (!active || !jobId || terminal) return
    const stop = pollBulkJob(
      jobId,
      (result) => {
        restoredJobRef.current = false
        // Keep tracking any previous job until it finishes before accepting a new selection.
        if (incomingFiles?.files.length && isBulkTerminal(result.status)) {
          setJobId(null)
          setJob(null)
          setError('')
          return
        }
        setJob(result)
        if (result.files_removed) saveBulkJobId(null)
        setError(result.status === 'error' ? result.error ?? 'Không thể hoàn tất phân loại. Vui lòng thử lại.' : '')
      },
      (reason) => {
        const msg = reason instanceof Error ? reason.message : 'Không thể tải tiến độ. Vui lòng thử lại.'
        if (restoredJobRef.current && (msg.includes('Không tìm thấy') || msg.includes('hết hạn'))) {
          restoredJobRef.current = false
          saveBulkJobId(null)
          setJobId(null)
          setJob(null)
          return
        }
        setError(msg)
      },
    )
    stopPolling.current = stop
    return () => {
      stop()
      stopPolling.current = null
    }
  }, [active, jobId, terminal, retryVersion, incomingFiles])

  useEffect(() => {
    if (!active || !jobId || !readyForResults || removed) return
    const controller = new AbortController()
    resultsRequestRef.current = controller
    getBulkResults(jobId, bulkResultsQuery(view), controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResultsState({ requestKey, queryKey, data, error: '' })
          if (data.classes && data.classes.length > 0) {
            setAvailableClasses(data.classes)
          }
          setLightboxIndex((index) =>
            index !== null && !data.items.some((item) => item.index === index) ? null : index,
          )
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setResultsState({
            requestKey,
            queryKey,
            data: null,
            error: reason instanceof Error ? reason.message : 'Không thể tải kết quả. Vui lòng thử lại.',
          })
        }
      })
    return () => controller.abort()
  }, [active, jobId, readyForResults, removed, requestKey, queryKey, view])

  useEffect(() => {
    if (!running || !startTime) return
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.max(1, Math.round((Date.now() - startTime) / 1000)))
    }, 500)
    return () => window.clearInterval(timer)
  }, [running, startTime])

  function resetResults() {
    resultsRequestRef.current?.abort()
    setResultsState(null)
    setView(initialBulkView)
    setSearchInput('')
    setLightboxIndex(null)
    setEditingItem(null)
    setConfirmRemove(false)
    setFilesRemoved(false)
    setStartTime(null)
    setElapsedSeconds(0)
  }

  function choose(selected: File[]) {
    if (disabled || !selected.length) return
    resetResults()
    saveBulkJobId(null)
    restoredJobRef.current = false
    setJobId(null)
    setJob(null)
    setFiles(selected)
    setError('')
  }

  // Scan mounts Bulk with a fresh selection. Do not replay it on later visits.
  useEffect(() => {
    if (jobId || !incomingFiles?.files.length) return
    saveBulkJobId(null)
    onIncomingConsumed?.()
  }, [jobId, incomingFiles, onIncomingConsumed])

  function showError(reason: unknown) {
    const message = reason instanceof Error ? reason.message : 'Không thể thực hiện. Vui lòng thử lại.'
    setError(message)
    toast.error(message)
  }

  function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    urls.current.set(
      url,
      setTimeout(() => {
        URL.revokeObjectURL(url)
        urls.current.delete(url)
      }, 1000),
    )
  }

  async function start() {
    if (!files.length || disabled) return
    requestRef.current?.abort()
    const controller = new AbortController()
    requestRef.current = controller
    stopPolling.current?.()
    resetResults()
    setUploading(true)
    setUploadPercent(0)
    setError('')
    setJobId(null)
    setJob(null)
    setStartTime(Date.now())
    setElapsedSeconds(0)
    try {
      const result = await createBulkJob(files, setUploadPercent, controller.signal)
      if (!controller.signal.aborted) {
        restoredJobRef.current = false
        saveBulkJobId(result.job_id)
        setJobId(result.job_id)
      }
    } catch (reason) {
      if (!controller.signal.aborted) showError(reason)
    } finally {
      if (!controller.signal.aborted) setUploading(false)
    }
  }

  async function removeJob() {
    if (!jobId || busy || removed) return
    stopPolling.current?.()
    resultsRequestRef.current?.abort()
    setBusy(true)
    setError('')
    const controller = new AbortController()
    requestRef.current = controller
    try {
      const result = await cancelBulkJob(jobId, controller.signal)
      if (!controller.signal.aborted) {
        setJob(bulkStatusAfterRemoval(job, result))
        saveBulkJobId(null)
        setFilesRemoved(true)
        setConfirmRemove(false)
        setLightboxIndex(null)
        setEditingItem(null)
        setFiles([])
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        showError(reason)
        setRetryVersion((value) => value + 1)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  async function download() {
    if (!jobId || busy || removed) return
    setBusy(true)
    setError('')
    const controller = new AbortController()
    requestRef.current = controller
    try {
      const blob = await downloadBulkJob(jobId, controller.signal)
      if (controller.signal.aborted) return
      triggerBlobDownload(blob, 'sportsnap_result.zip')
    } catch (reason) {
      if (!controller.signal.aborted) showError(reason)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  async function exportCsv() {
    if (!jobId || busyCsv) return
    setBusyCsv(true)
    setError('')
    try {
      const blob = await downloadBulkCsv(jobId)
      triggerBlobDownload(blob, 'sportsnap_report.csv')
      toast.success('Đã xuất bảng CSV (hỗ trợ mở trực tiếp bằng Excel).')
    } catch (reason) {
      showError(reason)
    } finally {
      setBusyCsv(false)
    }
  }

  async function handlePatchItem(
    target: BulkResultItem,
    payload: BulkItemPatchPayload,
    opts?: { advanceLightbox?: boolean; silentToast?: boolean },
  ) {
    if (!jobId || removed) return
    const prevSnapshot: BulkItemPatchPayload = target.manual_override
      ? { label: target.label ?? undefined, excluded: Boolean(target.excluded) }
      : { reset: true }

    setSavingIndex(target.index)
    try {
      const updated = await updateBulkItem(jobId, target.index, payload)
      setJob((cur) => (cur ? { ...cur, ...updated.summary } : cur))

      // Advance lightbox smoothly when excluding/restoring from inside the lightbox
      if (opts?.advanceLightbox && lightboxIndex === target.index) {
        const currentItems = resultsState?.data?.items ?? []
        if (currentItems.length <= 1) {
          setLightboxIndex(null)
        } else {
          setLightboxIndex(moveBulkLightbox(currentItems, target.index, 1))
        }
      }

      // Optimistically update current page state and trigger clean re-sync for filters/counts
      setResultsState((cur) => {
        if (!cur || !cur.data) return cur
        const viewingExcluded = Boolean(view.excluded)
        const matchesView =
          Boolean(updated.item.excluded) === viewingExcluded &&
          (!view.label || updated.item.label === view.label) &&
          (!view.uncertain || updated.item.is_uncertain)
        const nextItems = matchesView
          ? cur.data.items.map((it) => (it.index === target.index ? updated.item : it))
          : cur.data.items.filter((it) => it.index !== target.index)
        return {
          ...cur,
          data: {
            ...cur.data,
            items: nextItems,
            summary: updated.summary,
            representatives: updated.representatives,
            excluded_count: updated.excluded_count,
          },
        }
      })
      setRetryVersion((v) => v + 1)

      if (!opts?.silentToast) {
        if (payload.excluded === true) {
          toast.success(`Đã loại "${target.filename}" khỏi bộ tải về`, {
            action: {
              label: 'Hoàn tác',
              onClick: () => {
                void handlePatchItem(updated.item, prevSnapshot, { silentToast: true })
              },
            },
          })
        } else if (payload.excluded === false) {
          toast.success(`Đã khôi phục "${target.filename}".`)
        } else if (payload.reset) {
          toast.info(`Đã khôi phục dự đoán AI cho "${target.filename}".`)
        } else if (payload.label) {
          toast.success(`Đã gán "${target.filename}" → ${sportNameVi(payload.label)}`, {
            action: {
              label: 'Hoàn tác',
              onClick: () => {
                void handlePatchItem(updated.item, prevSnapshot, { silentToast: true })
              },
            },
          })
        }
      }
    } catch (reason) {
      showError(reason)
    } finally {
      setSavingIndex(null)
    }
  }

  const summary = results && results.summary.processed >= (job?.processed ?? 0) ? results.summary : job
  const items = results?.items ?? []
  const representatives = results?.representatives ?? {}
  const excludedCount = results?.excluded_count ?? 0
  const selectedItem = items.find((item) => item.index === lightboxIndex)
  const pagination = bulkPagination(results?.total ?? 0, view.page)
  const progress = job?.total ? Math.round((job.processed / job.total) * 100) : 0
  const totalSelectedBytes = files.reduce((sum, item) => sum + item.size, 0)
  const heicFiles = useMemo(() => files.filter(isHeicFile), [files])
  const HeadingTag = active ? 'h1' : 'p'

  const sportEntries = useMemo(() => {
    if (!summary) return []
    return Object.entries(summary.counts).sort((a, b) => b[1] - a[1] || sportNameVi(a[0]).localeCompare(sportNameVi(b[0]), 'vi'))
  }, [summary])

  const sportSelectOptions = useMemo(() => {
    return availableClasses.map((cls) => ({
      value: cls,
      label: sportNameVi(cls),
    }))
  }, [availableClasses])

  const activeValidCount = useMemo(() => {
    if (!summary) return 0
    return Object.values(summary.counts).reduce((acc, c) => acc + c, 0)
  }, [summary])

  const activeTotalCount = summary ? Math.max(0, summary.processed - excludedCount) : 0

  function goToPage(page: number) {
    setLightboxIndex(null)
    setView({ ...view, page })
  }

  return (
    <>
      <header className="space-y-3">
        <div>
          <HeadingTag className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Phân loại hàng loạt
          </HeadingTag>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Thả hàng trăm ảnh sự kiện hoặc một tệp ZIP — AI tự động chia thư mục theo 20 môn thể thao, cho phép duyệt chỉnh nhanh trước khi tải về.
          </p>
        </div>

        <ol
          aria-label="Quy trình 3 bước"
          className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3"
        >
          {([
            ['1', 'Thả ảnh hoặc tệp ZIP', 'Hỗ trợ tới 2.000 ảnh · 12 MB/ảnh'],
            ['2', 'Xem theo môn & chỉnh tay', 'Đổi môn, lọc ảnh nghi ngờ hoặc loại ảnh hỏng'],
            ['3', 'Tải ZIP hoặc bảng CSV', 'Chia sẵn thư mục từng môn, mở ngay bằng Excel'],
          ] as const).map(([step, title, desc]) => (
            <li
              key={step}
              className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-card/75 px-3 py-2.5"
            >
              <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 font-bold text-primary tabular-nums">
                {step}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-foreground">{title}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </header>

      <Card className="mt-5 space-y-5 p-4 sm:p-6">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,.zip,image/jpeg,image/png,image/webp,application/zip"
          className="sr-only"
          aria-label="Chọn ảnh hoặc ZIP"
          disabled={disabled}
          onChange={(event) => {
            choose(Array.from(event.target.files ?? []))
            event.target.value = ''
          }}
        />
        <div
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            choose(Array.from(event.dataTransfer.files))
          }}
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="court-box flex min-h-44 w-full flex-col items-center justify-center gap-2 rounded-xl bg-lane p-6 text-center [--court-color:var(--primary)] transition-colors hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Upload className="mb-1 text-primary" size={30} strokeWidth={1.5} aria-hidden="true" />
            <span className="text-base font-semibold">Kéo thả hoặc bấm để chọn tệp</span>
            <span className="text-sm text-muted-foreground">JPG, PNG, WebP hoặc một tệp ZIP chứa ảnh</span>
            <span className="text-xs text-muted-foreground/85">Tối đa 2.000 tệp mỗi lượt · 12 MB mỗi ảnh</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <p className="min-w-0 break-all text-sm text-muted-foreground" aria-live="polite">
              {files.length
                ? files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')
                  ? `Đã chọn ZIP: ${files[0].name} (${formatBytes(totalSelectedBytes)})`
                  : `Đã chọn ${files.length} tệp (${formatBytes(totalSelectedBytes)})`
                : 'Chưa có tệp nào được chọn.'}
            </p>
            {files.length > 0 && !disabled && (
              <button
                type="button"
                onClick={() => {
                  setFiles([])
                  setError('')
                }}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X size={13} aria-hidden="true" />
                Xóa lựa chọn
              </button>
            )}
          </div>
          <Button disabled={!files.length || disabled} onClick={() => void start()}>
            <Layers size={18} aria-hidden="true" />
            Bắt đầu phân loại
          </Button>
        </div>
        {heicFiles.length > 0 && !disabled && (
          <div
            role="note"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-line bg-warning-surface/70 p-3 text-xs sm:text-sm"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
              <p className="leading-relaxed text-foreground">
                Phát hiện <strong>{heicFiles.length}</strong> tệp <code className="font-mono text-xs">.HEIC/.HEIF</code> (ảnh gốc iPhone). Định dạng này chưa giải mã trực tiếp nên sẽ được xếp vào thư mục lỗi (<code className="font-mono text-xs">loi/</code>) nếu tải lên nguyên bản — bạn nên chuyển sang JPG/PNG trước.
              </p>
            </div>
            {files.length > heicFiles.length && (
              <button
                type="button"
                onClick={() => {
                  const skipped = heicFiles.length
                  setFiles((cur) => cur.filter((f) => !isHeicFile(f)))
                  toast.info(`Đã bỏ qua ${skipped} tệp HEIC khỏi danh sách tải lên.`)
                }}
                className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-warning-line bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary"
              >
                Bỏ qua {heicFiles.length} tệp HEIC
              </button>
            )}
          </div>
        )}
        {uploading && (
          <div className="space-y-3" role="status">
            <p className="text-sm">
              {uploadPercent === 100 ? 'Đang chuẩn bị lượt phân loại…' : `Đang tải tệp lên: ${uploadPercent}%`}
            </p>
            <Progress value={uploadPercent} label="Tiến độ tải lên" />
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-destructive/50 bg-destructive-surface p-4 text-sm">
            <p>{error}</p>
            {running && (
              <Button
                className="mt-3"
                variant="outline"
                onClick={() => {
                  setError('')
                  setRetryVersion((value) => value + 1)
                }}
              >
                <RotateCcw size={18} aria-hidden="true" />
                Thử lại
              </Button>
            )}
          </div>
        )}
        {running && !job && (
          <Button variant="outline" disabled={busy} onClick={() => void removeJob()}>
            <X size={18} aria-hidden="true" />
            Hủy
          </Button>
        )}
      </Card>

      {jobId && !job && !error && (
        <Card className="mt-5 space-y-3 p-5" aria-label="Đang tải tiến độ">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-full" />
        </Card>
      )}

      {job && summary && (
        <Card className="mt-5 space-y-5 p-3 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              {running && <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />}
              {stateLabels[job.status]}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums sm:text-sm" aria-live="polite">
              {elapsedSeconds > 0 && (
                <span>
                  Thời gian: <strong className="text-foreground">{elapsedSeconds}s</strong>
                </span>
              )}
              {elapsedSeconds > 0 && job.processed > 0 && (
                <span>
                  Tốc độ:{' '}
                  <strong className="text-foreground">
                    {(job.processed / elapsedSeconds).toLocaleString('vi-VN', {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })}{' '}
                    ảnh/s
                  </strong>
                </span>
              )}
              <span>
                {job.processed} / {job.total} tệp
              </span>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
            {([
              ['Tổng ảnh tải lên', summary.total, ''],
              ['Đã xếp môn chắc chắn', Math.max(0, activeValidCount - summary.uncertain), 'text-primary'],
              ['Cần kiểm tra (<60%)', summary.uncertain, 'text-warning'],
              ['Tệp lỗi / bỏ qua', summary.errors + excludedCount, summary.errors > 0 ? 'text-destructive' : 'text-muted-foreground'],
            ] as const).map(([title, count, tone]) => (
              <div key={title} className="bg-card p-3">
                <dt className="text-xs text-muted-foreground">{title}</dt>
                <dd className={cn('mt-1 text-2xl font-semibold tabular-nums', count ? tone : '')}>{count}</dd>
              </div>
            ))}
          </dl>

          <Progress value={progress} label="Tiến độ phân loại" />

          {/* Visual Sport Folders Overview with Representative Thumbnails */}
          {!removed && sportEntries.length > 0 && jobId && (
            <section aria-label="Thư mục theo môn thể thao" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <FolderCheck size={14} className="text-primary" aria-hidden="true" />
                  Thư mục theo môn ({sportEntries.length} môn · bấm để lọc)
                </h3>
                {view.label && (
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxIndex(null)
                      setView(changeBulkFilters(view, { label: '', excluded: false }))
                    }}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Hiện tất cả môn
                  </button>
                )}
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 sm:overflow-visible">
                {sportEntries.map(([label, count]) => {
                  const repIndex = representatives[label]
                  const selected = view.label === label && !view.excluded
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setLightboxIndex(null)
                        setView(toggleBulkLabel(view, label))
                      }}
                      className={cn(
                        'flex min-w-44 shrink-0 items-center gap-2.5 rounded-xl border p-2 text-left transition-all sm:min-w-0',
                        selected
                          ? 'border-primary bg-primary-soft ring-1 ring-primary'
                          : 'border-border bg-lane/55 hover:border-primary/50 hover:bg-card',
                      )}
                    >
                      <span className="size-12 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-card">
                        {repIndex !== undefined ? (
                          <BulkImage src={getBulkThumbnailUrl(jobId, repIndex)} filename={sportNameVi(label)} />
                        ) : (
                          <span className="flex size-full items-center justify-center text-[10px] text-muted-foreground">
                            —
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-foreground">
                          {sportNameVi(label)}
                        </span>
                        <span className="mt-0.5 block text-[11px] font-medium text-muted-foreground tabular-nums">
                          {count} ảnh
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {removed ? (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-lane p-4 text-sm">
              <p>Đã xóa tệp ảnh tạm trên máy chủ. Kết quả tổng hợp vẫn được giữ và bạn vẫn có thể xuất bảng CSV.</p>
              {job.status === 'done' && (
                <Button variant="outline" disabled={busyCsv} onClick={() => void exportCsv()}>
                  <FileSpreadsheet size={16} aria-hidden="true" />
                  {busyCsv ? 'Đang xuất…' : 'Xuất bảng CSV'}
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="-mx-3 space-y-3 border-y border-border bg-card/95 px-3 py-3 backdrop-blur-md sm:sticky sm:top-0 sm:z-20 sm:-mx-5 sm:px-5">
                <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Lọc theo môn thể thao">
                  <Button
                    variant={!view.label && !view.uncertain && !view.excluded ? 'default' : 'outline'}
                    className="shrink-0 rounded-full"
                    aria-pressed={!view.label && !view.uncertain && !view.excluded}
                    onClick={() => {
                      setLightboxIndex(null)
                      setView(changeBulkFilters(view, { label: '', uncertain: false, excluded: false }))
                    }}
                  >
                    Tất cả <span className="tabular-nums opacity-80">{activeTotalCount}</span>
                  </Button>
                  {summary.uncertain > 0 && (
                    <Button
                      variant={view.uncertain && !view.excluded ? 'default' : 'outline'}
                      className={cn(
                        'shrink-0 rounded-full',
                        view.uncertain && !view.excluded
                          ? 'border-amber-400 bg-amber-500 font-semibold text-slate-950 hover:bg-amber-400'
                          : 'border-warning-line text-warning hover:bg-warning-surface',
                      )}
                      aria-pressed={view.uncertain && !view.excluded}
                      onClick={() => {
                        setLightboxIndex(null)
                        setView(changeBulkFilters(view, { uncertain: !view.uncertain, label: '', excluded: false }))
                      }}
                    >
                      ⚠️ Cần kiểm tra <span className="tabular-nums opacity-80">{summary.uncertain}</span>
                    </Button>
                  )}
                  {sportEntries.map(([label, count]) => (
                    <Button
                      key={label}
                      title={label === 'canoe slamon' ? 'canoe slalom' : label}
                      variant={view.label === label && !view.excluded ? 'default' : 'outline'}
                      className="shrink-0 rounded-full"
                      aria-pressed={view.label === label && !view.excluded}
                      onClick={() => {
                        setLightboxIndex(null)
                        setView(toggleBulkLabel(view, label))
                      }}
                    >
                      {sportNameVi(label)} <span className="tabular-nums opacity-80">{count}</span>
                    </Button>
                  ))}
                  {excludedCount > 0 && (
                    <Button
                      variant={view.excluded ? 'default' : 'outline'}
                      className="shrink-0 rounded-full"
                      aria-pressed={!!view.excluded}
                      onClick={() => {
                        setLightboxIndex(null)
                        setView(
                          changeBulkFilters(view, {
                            excluded: !view.excluded,
                            label: '',
                            uncertain: false,
                          }),
                        )
                      }}
                    >
                      Đã loại bỏ <span className="tabular-nums opacity-80">{excludedCount}</span>
                    </Button>
                  )}
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="relative flex-1 sm:max-w-xs">
                    <Search
                      size={15}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      aria-label="Tìm kiếm theo tên tệp"
                      placeholder="Tìm tên tệp (vd: IMG_01, bóng đá)…"
                      className="h-11 w-full rounded-xl border border-border bg-card pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    {searchInput && (
                      <button
                        type="button"
                        aria-label="Xóa từ khóa tìm tệp"
                        onClick={() => {
                          setSearchInput('')
                          setLightboxIndex(null)
                          setView((cur) => changeBulkFilters(cur, { q: '' }))
                        }}
                        className="absolute right-2 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-muted-foreground">Sắp xếp</span>
                      <SelectField
                        ariaLabel="Sắp xếp kết quả"
                        value={view.sort}
                        onChange={(next) => {
                          setLightboxIndex(null)
                          setView(changeBulkFilters(view, { sort: next as BulkSort }))
                        }}
                        options={[
                          { value: 'confidence_desc', label: 'Tin cậy cao trước' },
                          { value: 'confidence_asc', label: 'Tin cậy thấp trước' },
                          { value: 'filename', label: 'Tên tệp A–Z' },
                        ]}
                        className="h-11 min-w-44 text-sm"
                      />
                    </div>
                    {!view.excluded && (
                      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={view.uncertain}
                          onChange={(event) => {
                            setLightboxIndex(null)
                            setView(changeBulkFilters(view, { uncertain: event.target.checked }))
                          }}
                          className="size-4.5 accent-[var(--primary)]"
                        />
                        Chỉ cần kiểm tra
                      </label>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {job.status === 'done' && (
                    <>
                      <Button disabled={busy} onClick={() => void download()}>
                        <Download size={18} aria-hidden="true" />
                        {busy ? 'Đang đóng gói ZIP…' : 'Tải ZIP theo môn'}
                      </Button>
                      <Button variant="outline" disabled={busyCsv} onClick={() => void exportCsv()}>
                        <FileSpreadsheet size={17} aria-hidden="true" />
                        {busyCsv ? 'Đang xuất…' : 'Xuất bảng CSV'}
                      </Button>
                    </>
                  )}
                  {running ? (
                    <Button variant="outline" disabled={busy} onClick={() => void removeJob()}>
                      <X size={18} aria-hidden="true" />
                      Hủy
                    </Button>
                  ) : confirmRemove ? (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-destructive/40 bg-destructive-surface px-2.5 py-1.5 text-xs">
                      <span className="font-medium text-destructive">Xóa tệp tạm (sẽ không tải lại ZIP được)?</span>
                      <Button
                        variant="outline"
                        disabled={busy}
                        className="min-h-11 border-destructive/50 px-3 py-1.5 text-xs text-destructive hover:bg-destructive/10"
                        onClick={() => void removeJob()}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Xác nhận xóa
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        className="min-h-11 px-3 py-1.5 text-xs"
                        onClick={() => setConfirmRemove(false)}
                      >
                        Giữ lại
                      </Button>
                    </div>
                  ) : (
                    <Button variant="outline" disabled={busy} onClick={() => setConfirmRemove(true)}>
                      <Trash2 size={16} aria-hidden="true" />
                      Xóa tệp tạm
                    </Button>
                  )}
                  <span className="text-xs text-muted-foreground" aria-live="polite">
                    {results ? `${results.total} ảnh phù hợp` : 'Đang tải kết quả…'}
                    {loading && results ? ', đang cập nhật…' : ''}
                  </span>
                </div>
              </div>

              {resultsError && (
                <div role="alert" className="space-y-3 rounded-xl border border-destructive/50 bg-destructive-surface p-4 text-sm">
                  <p>{resultsError}</p>
                  <Button variant="outline" onClick={() => setRetryVersion((value) => value + 1)}>
                    <RotateCcw size={18} aria-hidden="true" />
                    Thử lại
                  </Button>
                </div>
              )}

              {loading && !results && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-5" aria-label="Đang tải kết quả">
                  {Array.from({ length: BULK_PAGE_SIZE }, (_, index) => (
                    <Skeleton key={index} className="aspect-[3/4] w-full" />
                  ))}
                </div>
              )}

              {results && (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-5" aria-label="Kết quả phân loại">
                    {items.map((item) => {
                      const isSaving = savingIndex === item.index
                      return (
                        <article
                          key={`${jobId}:${item.index}`}
                          className={cn(
                            'flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-foreground/35',
                            item.excluded
                              ? 'border-border/60 opacity-80'
                              : item.is_uncertain
                                ? 'border-warning-line'
                                : item.manual_override
                                  ? 'border-emerald-500/40'
                                  : 'border-border',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setLightboxIndex(item.index)}
                            aria-label={`Xem chi tiết ảnh ${item.filename}`}
                            className="flex min-w-0 flex-1 flex-col items-stretch justify-start text-left"
                          >
                            <div className="aspect-square w-full shrink-0 overflow-hidden bg-lane">
                              {item.error ? (
                                <span className="flex size-full flex-col items-center justify-center gap-2 p-3 text-center text-xs text-muted-foreground">
                                  <ImageOff size={24} aria-hidden="true" />
                                  Tệp không hợp lệ
                                </span>
                              ) : (
                                <BulkImage src={getBulkThumbnailUrl(jobId!, item.index)} filename={item.filename} />
                              )}
                            </div>
                            <div className="flex w-full flex-1 flex-col gap-1.5 p-2.5">
                              <p className="truncate text-[11px] text-muted-foreground" title={item.filename}>
                                {item.filename}
                              </p>
                              {item.error ? (
                                <p className="text-xs text-destructive">{fileErrors[item.error] ?? 'Không đọc được tệp'}</p>
                              ) : (
                                <>
                                  <div className="flex items-baseline justify-between gap-2">
                                    <p
                                      className="min-w-0 break-words text-[13px] leading-snug font-semibold"
                                      title={item.label ?? undefined}
                                    >
                                      {item.label ? sportNameVi(item.label) : ''}
                                    </p>
                                    {item.manual_override && item.original_label && item.original_label !== item.label ? (
                                      <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                                        Sửa tay
                                      </span>
                                    ) : (
                                      <p
                                        className={cn(
                                          'shrink-0 text-xs font-medium tabular-nums',
                                          item.is_uncertain ? 'text-warning' : 'text-primary',
                                        )}
                                      >
                                        {formatPercent(item.confidence ?? 0)}
                                      </p>
                                    )}
                                  </div>
                                  <Progress
                                    value={(item.confidence ?? 0) * 100}
                                    label={`Độ tin cậy của ${item.filename}`}
                                    className={item.is_uncertain ? 'bg-warning-bar' : undefined}
                                  />
                                  {item.manual_override && item.original_label && item.original_label !== item.label && (
                                    <p className="text-[11px] text-muted-foreground tabular-nums">
                                      AI gốc: {sportNameVi(item.original_label)} ({formatPercent(item.confidence ?? 0)})
                                    </p>
                                  )}
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {item.is_uncertain && <UncertainBadge />}
                                    {item.manual_override && (
                                      <ManualBadge originalLabel={item.original_label} currentLabel={item.label} />
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          </button>

                          {/* Inline Quick Actions: Reassign Sport & Exclude/Restore */}
                          <div className="flex items-center justify-between gap-1 border-t border-border/60 bg-lane/40 px-1.5 py-1">
                            {item.excluded ? (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => void handlePatchItem(item, { excluded: false })}
                                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-primary transition-colors hover:bg-primary-soft disabled:opacity-50"
                              >
                                <RotateCcw size={13} aria-hidden="true" />
                                Khôi phục
                              </button>
                            ) : (
                              <>
                                {!item.error ? (
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => setEditingItem(item)}
                                    aria-label={`Đổi môn cho ảnh ${item.filename}`}
                                    className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-1.5 text-xs font-medium text-foreground transition-colors hover:bg-card hover:text-primary disabled:opacity-50"
                                  >
                                    <Edit3 size={13} className="shrink-0" aria-hidden="true" />
                                    <span className="truncate">Đổi môn</span>
                                  </button>
                                ) : (
                                  <span className="px-1.5 text-[11px] text-muted-foreground">Tệp lỗi</span>
                                )}
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => void handlePatchItem(item, { excluded: true })}
                                  aria-label={`Loại bỏ ảnh ${item.filename} khỏi kết quả`}
                                  title="Loại bỏ tệp này khỏi ZIP & CSV"
                                  className="inline-flex min-h-11 min-w-10 shrink-0 items-center justify-center rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50 sm:min-w-11"
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </div>

                  {!items.length && (
                    <p className="py-10 text-center text-sm text-muted-foreground">
                      {running && !job.processed
                        ? 'Kết quả sẽ xuất hiện ngay khi ảnh đầu tiên được xử lý.'
                        : 'Không có ảnh nào phù hợp với bộ lọc hoặc từ khóa hiện tại.'}
                    </p>
                  )}

                  <nav className="flex flex-wrap items-center justify-center gap-1.5" aria-label="Phân trang kết quả">
                    <Button
                      variant="outline"
                      className="px-2"
                      aria-label="Trang trước"
                      disabled={view.page <= 1}
                      onClick={() => goToPage(view.page - 1)}
                    >
                      <ChevronLeft size={18} aria-hidden="true" />
                    </Button>
                    {pagination.numbers.map((page) => (
                      <Button
                        key={page}
                        variant={page === view.page ? 'default' : 'outline'}
                        className="min-w-11 px-2"
                        aria-current={page === view.page ? 'page' : undefined}
                        aria-label={`Trang ${page}`}
                        onClick={() => goToPage(page)}
                      >
                        {page}
                      </Button>
                    ))}
                    <Button
                      variant="outline"
                      className="px-2"
                      aria-label="Trang sau"
                      disabled={view.page >= pagination.pages}
                      onClick={() => goToPage(view.page + 1)}
                    >
                      <ChevronRight size={18} aria-hidden="true" />
                    </Button>
                    <span className="w-full text-center text-xs text-muted-foreground">
                      Trang {pagination.page} / {pagination.pages}
                    </span>
                  </nav>
                </>
              )}
            </>
          )}
        </Card>
      )}

      {active && jobId && selectedItem && !removed && (
        <BulkLightbox
          jobId={jobId}
          item={selectedItem}
          items={items}
          sportOptions={sportSelectOptions}
          savingIndex={savingIndex}
          onChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onPatchItem={handlePatchItem}
          onOpenRuleDrawer={onOpenRuleDrawer}
        />
      )}

      <CorrectSportDialog
        open={Boolean(editingItem)}
        onOpenChange={(open) => {
          if (!open) setEditingItem(null)
        }}
        currentLabel={editingItem?.label ?? ''}
        predictedLabel={editingItem?.original_label ?? editingItem?.label ?? undefined}
        predictedConfidence={editingItem?.confidence ?? undefined}
        top3={editingItem?.top3}
        classes={availableClasses}
        notSportLabel="Ảnh không thuộc 20 môn (Loại khỏi bộ ảnh)"
        subtitle={
          editingItem
            ? `Đổi môn cho "${editingItem.filename}" — tự động chuyển thư mục trong tệp ZIP và cập nhật bảng CSV.`
            : undefined
        }
        onMarkNotSport={() => {
          const target = editingItem
          setEditingItem(null)
          if (target) {
            void handlePatchItem(target, { excluded: true })
          }
        }}
        onSelect={(newLabel) => {
          const target = editingItem
          setEditingItem(null)
          if (target && newLabel !== target.label) {
            void handlePatchItem(target, { label: newLabel })
          }
        }}
      />
    </>
  )
}
