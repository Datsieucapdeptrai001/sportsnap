import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent } from 'react'
import { Camera, Download, Focus, History, ImageUp, Layers, LoaderCircle, ScanLine, ShieldCheck, TriangleAlert, X } from 'lucide-react'
import { toast } from 'sonner'
import { CameraScanner, type CameraScannerHandle } from '../components/camera-scanner'
import { CorrectSportDialog } from '../components/correct-sport-dialog'
import { UploadPanel } from '../components/home/upload-panel'
import { ImageCropDialog } from '../components/image-crop-dialog'
import { ModelCompareCard } from '../components/model-compare-card'
import { ModelSelector } from '../components/model-selector'
import { shortModelName } from '../lib/model-name'
import { PredictionCard } from '../components/prediction-card'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Skeleton } from '../components/ui/skeleton'
import {
  explainImage,
  getClasses,
  isNonRetryableFileError,
  predictImage,
  scanFrames,
  type Explanation,
  type ModelInfo,
  type Prediction,
  type ScanResult,
} from '../lib/api'
import { OUT_OF_SCOPE_LABEL, readAutoOpenArPreference, resolvePredictionForAr, saveAutoOpenArPreference } from '../lib/ar'
import { selectBestFrame } from '../lib/explain'
import { isAcceptedImage, isHeicFile, type SamplePhoto } from '../lib/samples'
import { detectDefaultScanMode } from '../lib/scan-mode'
import { sportNameVi } from '../lib/sport-names'
import { warnAboutUnmappedClasses } from '../lib/sports3d'
import { cn } from '../lib/utils'
import type { GameExperienceRequest } from '../App'

type ScanState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; result: Prediction | ScanResult; image: Blob | null; source: 'camera' | 'image'; resultId: number; modelId: string | null }
  | { status: 'error'; message: string; retryable: boolean }

interface SessionHistoryEntry {
  id: number
  modelId: string | null
  frames?: Blob[]
  result: Prediction | ScanResult
  image: Blob | null
  source: 'camera' | 'image'
  thumbUrl: string | null
  ownedThumb: boolean
  timeText: string
  confirmedLabel: string | null
}

function formatIntPercent(value: number): string {
  return `${Math.round(value * 100)}%`
}

export function ScanPage({
  active = true,
  activeModelId = null,
  models = [],
  loadingModels = false,
  switchingModel = false,
  modelsError = '',
  onSelectModel,
  onRetryModels,
  onOpenRulesTab,
  onOpenBulkTab,
  onOpenGamePage,
  onForwardToBulk,
}: {
  active?: boolean
  activeModelId?: string | null
  models?: ModelInfo[]
  loadingModels?: boolean
  switchingModel?: boolean
  modelsError?: string
  onSelectModel?: (modelId: string) => void
  onRetryModels?: () => void
  isDevMode?: boolean
  onOpenRuleDetail?: (sportKey: string) => void
  onOpenRuleDrawer?: (sportKey: string) => void
  onCompareRules?: (labelA: string, labelB: string) => void
  onOpenRulesTab?: () => void
  onOpenBulkTab?: () => void
  onOpenGamePage?: (req: GameExperienceRequest) => void
  onForwardToBulk?: (files: File[]) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<CameraScannerHandle>(null)
  const resultSectionRef = useRef<HTMLDivElement>(null)
  const lastScrolledResultIdRef = useRef<number | null>(null)
  const requestRef = useRef<AbortController | null>(null)
  const gradcamAbortRef = useRef<AbortController | null>(null)
  const resultSequence = useRef(0)
  const previousModelRef = useRef<string | null>(activeModelId)

  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<{ url: string; owned: boolean; sampleId: string | null } | null>(null)
  const [mode, setMode] = useState<'camera' | 'gallery'>(detectDefaultScanMode)
  const [autoOverlay, setAutoOverlay] = useState(() => readAutoOpenArPreference())
  const [dismissedResultId, setDismissedResultId] = useState<number | null>(null)
  const [cameraFrames, setCameraFrames] = useState<Blob[] | null>(null)
  const [confirmedLabel, setConfirmedLabel] = useState<string | null>(null)
  const [correctDialogOpen, setCorrectDialogOpen] = useState(false)
  const [cropDialogOpen, setCropDialogOpen] = useState(false)
  const [availableClasses, setAvailableClasses] = useState<string[]>([])
  const [history, setHistory] = useState<SessionHistoryEntry[]>([])
  const [state, setState] = useState<ScanState>({ status: 'idle' })

  const [gradcamOpen, setGradcamOpen] = useState(false)
  const [gradcamLoading, setGradcamLoading] = useState(false)
  const [gradcamError, setGradcamError] = useState('')
  const [gradcamData, setGradcamData] = useState<Explanation | null>(null)
  const [gradcamOpacity, setGradcamOpacity] = useState(100)

  const stateRef = useRef<ScanState>(state)
  const historyRef = useRef<SessionHistoryEntry[]>([])
  const takeImageRef = useRef<(selected: File, sample?: SamplePhoto | null) => void>(() => {})

  useEffect(() => () => {
    requestRef.current?.abort()
    gradcamAbortRef.current?.abort()
    for (const item of historyRef.current) {
      if (item.ownedThumb && item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
    }
  }, [])

  useEffect(() => () => { if (preview?.owned) URL.revokeObjectURL(preview.url) }, [preview])

  useEffect(() => {
    const controller = new AbortController()
    getClasses(controller.signal)
      .then((classes) => {
        if (!controller.signal.aborted) {
          setAvailableClasses(classes)
          warnAboutUnmappedClasses(classes)
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [activeModelId])

  // Read the current render's model and input, including restored history entries.
  const rerunRecognition = useEffectEvent(() => {
    const input = mode === 'gallery' ? file : cameraFrames
    if (input) void recognize(input)
  })

  useEffect(() => {
    const previous = previousModelRef.current
    previousModelRef.current = activeModelId
    if (previous === null || !activeModelId || previous === activeModelId) return
    rerunRecognition()
  }, [activeModelId])

  function resetGradcam() {
    gradcamAbortRef.current?.abort()
    setGradcamOpen(false)
    setGradcamLoading(false)
    setGradcamError('')
    setGradcamData(null)
  }

  async function toggleGradcam() {
    if (state.status !== 'success' || !state.image) return
    if (gradcamOpen) {
      gradcamAbortRef.current?.abort()
      setGradcamOpen(false)
      return
    }
    setGradcamOpen(true)
    if (gradcamData) return

    gradcamAbortRef.current?.abort()
    const controller = new AbortController()
    gradcamAbortRef.current = controller
    setGradcamLoading(true)
    setGradcamError('')
    try {
      const explained = await explainImage(state.image, controller.signal, state.modelId)
      if (!controller.signal.aborted) {
        setGradcamData(explained)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setGradcamError(error instanceof Error ? error.message : 'Chưa thể tạo bản đồ Grad-CAM.')
      }
    } finally {
      if (!controller.signal.aborted) {
        setGradcamLoading(false)
      }
    }
  }

  function downloadGradcam() {
    if (!gradcamData) return
    const slug = gradcamData.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sport'
    const link = document.createElement('a')
    link.href = `data:image/png;base64,${gradcamData.overlay_png_base64}`
    link.download = `sportsnap-gradcam-${slug}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  function pushSessionHistory(
    id: number,
    result: Prediction | ScanResult,
    image: Blob | null,
    source: 'camera' | 'image',
    sampleUrl?: string | null,
    frames?: Blob[],
  ) {
    const thumbUrl = sampleUrl ?? (image ? URL.createObjectURL(image) : null)
    const ownedThumb = !sampleUrl && Boolean(thumbUrl)
    const timeText = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    setHistory((prev) => {
      const next: SessionHistoryEntry[] = [
        { id, modelId: activeModelId, frames, result, image, source, thumbUrl, ownedThumb, timeText, confirmedLabel: null },
        ...prev,
      ]
      const dropped = next.slice(6)
      for (const item of dropped) {
        if (item.ownedThumb && item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
      }
      return next.slice(0, 6)
    })
  }

  function updateHistoryConfirmation(resultId: number, label: string | null) {
    setHistory((prev) => prev.map((entry) => (
      entry.id === resultId ? { ...entry, confirmedLabel: label } : entry
    )))
  }

  function handleResetSport() {
    if (state.status !== 'success') return
    const { result, resultId } = state
    setConfirmedLabel(null)
    updateHistoryConfirmation(resultId, null)
    toast.info(`Đã khôi phục dự đoán AI (${sportNameVi(result.label)}).`)
  }

  function handleMarkOutOfScope() {
    if (state.status !== 'success') return
    const { resultId } = state
    setConfirmedLabel(OUT_OF_SCOPE_LABEL)
    updateHistoryConfirmation(resultId, OUT_OF_SCOPE_LABEL)
    toast.info('Đã đánh dấu ảnh không thuộc 20 môn thể thao hỗ trợ.')
  }

  function handleSelectSport(newLabel: string) {
    if (state.status !== 'success') return
    const { result, resultId } = state
    const prevConfirmed = confirmedLabel === OUT_OF_SCOPE_LABEL ? null : confirmedLabel

    setConfirmedLabel(newLabel)
    updateHistoryConfirmation(resultId, newLabel)

    if (newLabel === result.label && !result.is_uncertain) {
      toast.success(`Đã xác nhận môn ${sportNameVi(newLabel)}!`)
      return
    }

    toast.success(`Đã chọn môn ${sportNameVi(newLabel)}`, {
      action: {
        label: 'Hoàn tác',
        onClick: () => {
          if (stateRef.current.status === 'success' && stateRef.current.resultId === resultId) {
            setConfirmedLabel(prevConfirmed)
          }
          updateHistoryConfirmation(resultId, prevConfirmed)
        },
      },
    })
  }

  function handleRetryCapture() {
    if (state.status === 'success' && state.source === 'camera') {
      setConfirmedLabel(null)
      resetGradcam()
      cameraRef.current?.rescan()
      return
    }
    inputRef.current?.click()
  }

  useEffect(() => {
    if (!active) return
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items
      if (!items) return
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const pasted = item.getAsFile()
          if (!pasted) continue
          event.preventDefault()
          setMode('gallery')
          takeImageRef.current(pasted)
          return
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [active])

  function acceptCameraResult(result: ScanResult, frames: Blob[]) {
    resetGradcam()
    setConfirmedLabel(null)
    setCorrectDialogOpen(false)
    const resultId = ++resultSequence.current
    const image = selectBestFrame(frames, result)
    setCameraFrames(frames)
    setPreview(image ? { url: URL.createObjectURL(image), owned: true, sampleId: null } : null)
    setState({ status: 'success', result, image, source: 'camera', resultId, modelId: activeModelId })
    pushSessionHistory(resultId, result, image, 'camera', null, frames)
  }

  async function recognize(selected: File | Blob[], sampleUrl?: string) {
    requestRef.current?.abort()
    resetGradcam()
    const controller = new AbortController()
    requestRef.current = controller
    setConfirmedLabel(null)
    setCorrectDialogOpen(false)
    setState({ status: 'loading' })
    try {
      if (Array.isArray(selected)) {
        const result = await scanFrames(selected, controller.signal, activeModelId)
        if (!controller.signal.aborted) acceptCameraResult(result, selected)
        return
      }
      const result = await predictImage(selected, controller.signal, activeModelId)
      if (!controller.signal.aborted) {
        const resultId = ++resultSequence.current
        setState({ status: 'success', result, image: selected, source: 'image', resultId, modelId: activeModelId })
        pushSessionHistory(resultId, result, selected, 'image', sampleUrl)
      }
    } catch (error) {
      if (controller.signal.aborted) return
      const message = error instanceof Error ? error.message : 'Chưa thể nhận diện ảnh. Vui lòng thử lại.'
      const permanentFileError = isNonRetryableFileError(error)
      if (permanentFileError && !Array.isArray(selected)) {
        setPreview(null)
        setFile(null)
      }
      setState({ status: 'error', message, retryable: !permanentFileError })
    }
  }

  function takeImage(selected: File, sample: SamplePhoto | null = null) {
    if (state.status === 'loading') return
    if (mode !== 'gallery') setMode('gallery')
    setCameraFrames(null)
    if (!isAcceptedImage(selected)) {
      requestRef.current?.abort()
      resetGradcam()
      setFile(null)
      setPreview(null)
      setConfirmedLabel(null)
      setCorrectDialogOpen(false)
      setState({
        status: 'error',
        message: isHeicFile(selected)
          ? 'Ảnh iPhone định dạng HEIC/HEIF chưa hỗ trợ trực tiếp. Hãy chọn từ Thư viện ảnh Safari (iOS tự chuyển JPEG) hoặc lưu sang JPG/PNG.'
          : 'Tệp này không phải ảnh JPG, PNG hoặc WebP. Vui lòng chọn ảnh khác.',
        retryable: false,
      })
      return
    }
    setFile(selected)
    setPreview(sample ? { url: sample.src, owned: false, sampleId: sample.id } : { url: URL.createObjectURL(selected), owned: true, sampleId: null })
    void recognize(selected, sample?.src)
  }

  useEffect(() => {
    stateRef.current = state
    historyRef.current = history
    takeImageRef.current = takeImage
  })

  function selectImage(event: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!list.length) return
    const isZip = list.length === 1 && list[0].name.toLowerCase().endsWith('.zip')
    if ((list.length > 1 || isZip) && onForwardToBulk) {
      onForwardToBulk(list)
      return
    }
    takeImage(list[0])
  }

  async function selectSample(sample: SamplePhoto) {
    if (state.status === 'loading') return
    try {
      const response = await fetch(sample.src)
      if (!response.ok) throw new Error('sample missing')
      const blob = await response.blob()
      takeImageRef.current(new File([blob], sample.src.split('/').pop() ?? 'sample.jpg', { type: blob.type || 'image/jpeg' }), sample)
    } catch {
      setState({ status: 'error', message: 'Không mở được ảnh mẫu. Kiểm tra kết nối hoặc chọn ảnh từ máy của bạn.', retryable: false })
    }
  }

  function clearImage() {
    requestRef.current?.abort()
    resetGradcam()
    setFile(null)
    setCameraFrames(null)
    setPreview(null)
    setConfirmedLabel(null)
    setCorrectDialogOpen(false)
    setState({ status: 'idle' })
  }

  function changeMode(nextMode: 'camera' | 'gallery') {
    clearImage()
    setMode(nextMode)
  }

  function restoreHistoryEntry(entry: SessionHistoryEntry) {
    requestRef.current?.abort()
    resetGradcam()
    setConfirmedLabel(entry.confirmedLabel)
    setCorrectDialogOpen(false)
    setMode(entry.source === 'camera' ? 'camera' : 'gallery')
    setFile(entry.image instanceof File ? entry.image : null)
    setCameraFrames(entry.frames ?? null)
    setPreview(entry.image ? { url: URL.createObjectURL(entry.image), owned: true, sampleId: null } : null)
    setState({ status: 'success', result: entry.result, image: entry.image, source: entry.source, resultId: entry.id, modelId: entry.modelId })
  }

  const activeResultId = state.status === 'success' ? state.resultId : null

  useEffect(() => {
    if (!active || activeResultId === null) return
    if (lastScrolledResultIdRef.current === activeResultId) return
    lastScrolledResultIdRef.current = activeResultId
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [active, activeResultId])

  const resolvedResult = state.status === 'success'
    ? resolvePredictionForAr(state.result, confirmedLabel)
    : null
  const cameraResult = state.status === 'success' && state.source === 'camera' && 'per_frame' in state.result
    ? state.result : null
  const retryInput = mode === 'gallery' ? file : cameraFrames
  const HeadingTag = active ? 'h1' : 'p'

  return (
    <>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <HeadingTag className="font-display text-2xl leading-tight font-bold tracking-tight sm:text-3xl">
            Phân loại &amp; Giải thích AI
          </HeadingTag>
          <p className="text-sm text-muted-foreground">
            Nhận diện 20 môn thể thao, bật Grad-CAM xem vùng AI chú ý và đối chiếu mô hình.
          </p>
        </div>
        {onOpenBulkTab && (
          <button
            type="button"
            onClick={onOpenBulkTab}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-card/85 px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 hover:text-primary"
          >
            <Layers size={15} aria-hidden="true" />
            Hàng loạt &amp; Kho ảnh
          </button>
        )}
      </header>

      {history.length > 0 && (
        <section aria-label="Lịch sử quét trong phiên" className="mb-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <History size={13} aria-hidden="true" />Quét gần đây trong phiên ({history.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                for (const item of history) {
                  if (item.ownedThumb && item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
                }
                setHistory([])
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Xóa lịch sử
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {history.map((item) => {
              const selected = activeResultId === item.id
              const isOutOfScope = item.confirmedLabel === OUT_OF_SCOPE_LABEL
              const isManualDiff = Boolean(item.confirmedLabel && !isOutOfScope && item.confirmedLabel !== item.result.label)
              const isUncertainEntry = isOutOfScope || (item.result.is_uncertain && !item.confirmedLabel)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => restoreHistoryEntry(item)}
                  className={cn(
                    'flex shrink-0 items-center gap-2 rounded-2xl border px-2.5 py-1.5 text-left transition-colors',
                    selected
                      ? isUncertainEntry
                        ? 'border-warning-line bg-warning-surface/70'
                        : 'border-primary bg-primary/10'
                      : isUncertainEntry
                        ? 'border-warning-line/70 bg-warning-surface/35 hover:border-warning-line'
                        : 'border-border bg-card/80 hover:border-primary/50',
                  )}
                >
                  {item.thumbUrl && (
                    <img src={item.thumbUrl} alt="" className="size-9 rounded-lg object-cover" />
                  )}
                  <div className="min-w-0">
                    <p className="flex max-w-36 items-center gap-1 truncate text-xs font-semibold">
                      {isUncertainEntry && (
                        <TriangleAlert size={11} className="shrink-0 text-warning" aria-label="Cần kiểm tra" />
                      )}
                      <span className="truncate">
                        {isOutOfScope ? 'Ngoài 20 môn' : sportNameVi(item.confirmedLabel ?? item.result.label)}
                      </span>
                    </p>
                    <p className={cn('text-[11px] tabular-nums', isUncertainEntry ? 'text-warning' : 'text-muted-foreground')}>
                      {isOutOfScope
                        ? `AI: ${formatIntPercent(item.result.confidence)} · ${item.timeText}`
                        : isManualDiff
                          ? `Đã sửa (${formatIntPercent(item.result.confidence)}) · ${item.timeText}`
                          : `${formatIntPercent(item.result.confidence)} · ${item.timeText}`}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* 2-Column Wide Projector Layout: Left = Image + Grad-CAM; Right = Sport name, %, Top-3, Model Switcher */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-6">
        <Card aria-label="Camera và thư viện ảnh" className="hud-panel min-w-0 rounded-3xl p-3 sm:p-5 lg:sticky lg:top-6">
          <div className="mb-3 flex gap-2" role="group" aria-label="Chế độ nhận diện">
            <Button className="flex-1" variant={mode === 'camera' ? 'default' : 'outline'} aria-pressed={mode === 'camera'} onClick={() => changeMode('camera')}>
              <Camera size={18} aria-hidden="true" />Camera
            </Button>
            <Button className="flex-1" variant={mode === 'gallery' ? 'default' : 'outline'} aria-pressed={mode === 'gallery'} onClick={() => changeMode('gallery')}>
              <ImageUp size={18} aria-hidden="true" />Ảnh thư viện
            </Button>
          </div>

          <input
            ref={inputRef}
            id="scan-image"
            type="file"
            multiple
            accept="image/*,.zip,application/zip"
            aria-label="Chọn ảnh từ thư viện"
            onChange={selectImage}
            className="sr-only"
            tabIndex={-1}
          />

          {mode === 'camera' ? (
            <>
              {active && (
                <CameraScanner
                  ref={cameraRef}
                  autoOverlay={autoOverlay && activeResultId !== dismissedResultId}
                  onDismiss={() => setDismissedResultId(activeResultId)}
                  result={cameraResult}
                  confirmedLabel={confirmedLabel}
                  activeModelId={activeModelId}
                  onReset={clearImage}
                  onResult={acceptCameraResult}
                />
              )}
              <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  role="switch"
                  className="size-5 accent-primary"
                  checked={autoOverlay}
                  onChange={(event) => {
                    setDismissedResultId(null)
                    setAutoOverlay(event.target.checked)
                    saveAutoOpenArPreference(event.target.checked)
                  }}
                />
                Tự hiện AR sau khi quét
              </label>
              {state.status === 'success' && gradcamOpen && preview && (
                <div className="mt-3 overflow-hidden rounded-2xl border border-border bg-black/5">
                  <div className="relative aspect-[4/3] w-full">
                    <img src={preview.url} alt="Khung hình camera tốt nhất" className="size-full object-contain" />
                    {gradcamData && (
                      <img
                        src={`data:image/png;base64,${gradcamData.overlay_png_base64}`}
                        alt="Bản đồ nhiệt Grad-CAM"
                        style={{ opacity: gradcamOpacity / 100 }}
                        className="pointer-events-none absolute inset-0 size-full object-contain"
                      />
                    )}
                    {gradcamLoading && (
                      <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/45 text-sm font-medium text-white">
                        <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />
                        Đang tính bản đồ Grad-CAM…
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <UploadPanel
              previewUrl={preview?.url ?? null}
              previewName={null}
              busy={state.status === 'loading'}
              activeSampleId={preview?.sampleId ?? null}
              gradcamOverlayBase64={gradcamOpen ? gradcamData?.overlay_png_base64 ?? null : null}
              gradcamOpacity={gradcamOpacity}
              gradcamLoading={gradcamOpen && gradcamLoading}
              onFile={(selected) => takeImage(selected)}
              onBatchFiles={onForwardToBulk}
              onSample={(sample) => void selectSample(sample)}
              onCrop={file && preview ? () => setCropDialogOpen(true) : undefined}
            />
          )}

          {/* Prominent inline Grad-CAM toggle + caption in Left Column */}
          {state.status === 'success' && state.image && (
            <div className="mt-4 space-y-2.5 rounded-2xl border border-primary/30 bg-primary-soft/55 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  variant={gradcamOpen ? 'default' : 'ink'}
                  className="min-h-11 flex-1 text-sm font-semibold"
                  onClick={() => void toggleGradcam()}
                >
                  <Focus size={18} aria-hidden="true" />
                  {gradcamOpen ? 'Tắt Grad-CAM · Vùng AI chú ý' : 'Bật Grad-CAM · Vùng AI chú ý'}
                </Button>
              </div>
              {gradcamOpen && (
                <div className="space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-primary sm:text-sm">Vùng đỏ là nơi AI chú ý</p>
                    {gradcamData && (
                      <button
                        type="button"
                        onClick={downloadGradcam}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-primary/30 bg-card px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                      >
                        <Download size={13} aria-hidden="true" />
                        Tải PNG
                      </button>
                    )}
                  </div>
                  {gradcamError && (
                    <p role="alert" className="text-destructive">{gradcamError}</p>
                  )}
                  {gradcamData && (
                    <label className="flex items-center justify-between gap-3 text-muted-foreground">
                      <span>Độ đậm lớp phủ ({gradcamOpacity}%)</span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={gradcamOpacity}
                        onChange={(e) => setGradcamOpacity(Number(e.target.value))}
                        className="h-2 w-40 accent-[var(--primary)]"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {mode === 'gallery' && (
            <div className="mt-4 flex gap-2">
              <Button className="flex-1" disabled={state.status === 'loading'} onClick={() => inputRef.current?.click()}>
                <ImageUp size={18} aria-hidden="true" />{file && preview ? 'Chọn ảnh khác' : 'Chọn ảnh từ thư viện'}
              </Button>
              {file && preview && (
                <Button variant="outline" onClick={clearImage} disabled={state.status === 'loading'} aria-label="Xóa ảnh đã chọn" className="size-11 shrink-0 p-0">
                  <X size={18} aria-hidden="true" />
                </Button>
              )}
            </div>
          )}

          {mode === 'camera' && (
            <Button variant="outline" className="mt-3 w-full" onClick={() => { changeMode('gallery'); inputRef.current?.click() }}>
              <ImageUp size={18} aria-hidden="true" />Chọn ảnh từ thư viện
            </Button>
          )}
          {mode === 'gallery' && (
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Hỗ trợ JPG, JPEG, PNG, WebP · Kéo thả hoặc dán ảnh (Ctrl+V)
            </p>
          )}
        </Card>

        <div ref={resultSectionRef} className="min-w-0 scroll-mt-4 space-y-5">
          {onSelectModel && onRetryModels && (
            <ModelSelector
              models={models}
              activeModelId={activeModelId}
              loading={loadingModels}
              switching={switchingModel}
              error={modelsError}
              onSelect={onSelectModel}
              onRetry={onRetryModels}
            />
          )}

          <p role="status" aria-live="polite" className="sr-only">
            {state.status === 'loading'
              ? 'Đang nhận diện ảnh. Vui lòng đợi.'
              : state.status === 'success' && resolvedResult
                ? resolvedResult.outOfScope
                  ? 'Đã đánh dấu ảnh không thuộc 20 môn thể thao hỗ trợ.'
                  : `Đã có kết quả: ${sportNameVi(resolvedResult.label)}.`
                : ''}
          </p>

          <div className="space-y-5" aria-busy={state.status === 'loading'}>
            {state.status === 'idle' && (
              <Card className="rounded-3xl border p-6 text-muted-foreground">
                <div className="flex gap-3">
                  <ScanLine size={22} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                  <div className="space-y-2">
                    <h2 className="text-base font-bold text-foreground sm:text-lg">
                      Kết quả nhận diện sẽ hiển thị tại đây
                    </h2>
                    <p className="text-sm leading-relaxed">
                      Hãy chọn 1 trong 6 ảnh mẫu ở cột bên trái (hoặc thử ảnh khó &lt;60%) để xem tên môn, độ tin cậy, Top-3 dự đoán và bật bản đồ nhiệt Grad-CAM.
                    </p>
                  </div>
                </div>
              </Card>
            )}

            {state.status === 'loading' && (
              <Card aria-label="Đang nhận diện ảnh" className="rounded-3xl">
                <p className="mb-5 flex items-center gap-2 text-sm font-medium text-primary">
                  <ScanLine size={18} aria-hidden="true" />Đang nhận diện ảnh…
                </p>
                <Skeleton className="h-10 w-2/3" />
                <Skeleton className="mt-6 h-3 w-full" />
                <div className="mt-6 space-y-3">
                  <Skeleton className="h-6 w-full" />
                  <Skeleton className="h-6 w-5/6" />
                  <Skeleton className="h-6 w-4/6" />
                </div>
              </Card>
            )}

            {state.status === 'error' && (
              <Card className="border-destructive/40 hover:border-destructive/50">
                <div role="alert" className="flex items-start gap-3">
                  <TriangleAlert size={21} className="mt-0.5 shrink-0 text-destructive" aria-hidden="true" />
                  <div>
                    <h2 className="font-semibold">Chưa thể nhận diện</h2>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{state.message}</p>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  {state.retryable && retryInput ? (
                    <Button variant="outline" onClick={() => void recognize(retryInput)}>Thử lại</Button>
                  ) : (
                    <Button variant="outline" onClick={() => inputRef.current?.click()}>
                      <ImageUp size={16} aria-hidden="true" />Chọn ảnh khác
                    </Button>
                  )}
                </div>
              </Card>
            )}

            {state.status === 'success' && resolvedResult && (
              <>
                <PredictionCard
                  key={`card-${state.resultId}`}
                  result={state.result}
                  confirmedLabel={confirmedLabel}
                  modelName={shortModelName(models.find((m) => m.id === state.modelId))}
                  onSelectSport={(label) => handleSelectSport(label)}
                  onResetSport={() => handleResetSport()}
                  onOpenOtherSports={() => setCorrectDialogOpen(true)}
                  onOpenGamePage={(sport) => {
                    onOpenGamePage?.({
                      sport,
                      confidence: state.result.confidence,
                      predictedLabel: state.result.label,
                      top3: state.result.top3,
                      classes: availableClasses,
                      onSelectSport: (newLabel) => handleSelectSport(newLabel),
                      onMarkNotSport: () => handleMarkOutOfScope(),
                    })
                  }}
                  onRetryCapture={handleRetryCapture}
                  onCropImage={mode === 'gallery' && file ? () => setCropDialogOpen(true) : undefined}
                  onOpenRulesTab={onOpenRulesTab}
                />
                {models.length > 1 && (
                  <ModelCompareCard image={state.image} activeModelId={activeModelId} />
                )}
                <CorrectSportDialog
                  open={correctDialogOpen}
                  onOpenChange={setCorrectDialogOpen}
                  currentLabel={resolvedResult.label}
                  predictedLabel={state.result.label}
                  predictedConfidence={state.result.confidence}
                  top3={state.result.top3}
                  classes={availableClasses}
                  onPreviewSport={onOpenGamePage ? (sport) => onOpenGamePage({ sport, classes: availableClasses }) : undefined}
                  onMarkNotSport={() => handleMarkOutOfScope()}
                  onSelect={(newLabel) => handleSelectSport(newLabel)}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {cropDialogOpen && file && (
        <ImageCropDialog
          file={file}
          onClose={() => setCropDialogOpen(false)}
          onApply={(cropped) => {
            setCropDialogOpen(false)
            takeImage(cropped)
          }}
        />
      )}

      <p className="mt-6 flex items-start justify-center gap-2 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck size={16} className="shrink-0" aria-hidden="true" />Ảnh chỉ được gửi đến hệ thống để nhận diện; lịch sử phiên tự xóa khi tải lại trang.
      </p>
    </>
  )
}
