import { useEffect, useRef, useState } from 'react'
import type { ModelViewerElement } from '@google/model-viewer'
import { Box, Camera, CheckCircle2, ChevronRight, Crop, Edit3, Gamepad2, ImageUp, LoaderCircle, Pause, Play, RotateCcw, Smartphone, Sun, TriangleAlert, X } from 'lucide-react'
import { AR_VIEWER_ATTRIBUTES, topSportSuggestions, type SportSuggestion } from '../../lib/ar'
import { loadViewer } from '../../lib/model-viewer'
import { nextFallbackSrc, pickSportModel, type SportModel } from '../../lib/sport-models'
import { getSport3DMeta } from '../../lib/sports3d'
import { splitSportLabel, sportNameVi } from '../../lib/sport-names'
import { hasInteractiveGame } from '../../lib/interactive-ar/games'
import { SportArButton } from '../sport-ar-button'
import { UncertainRulesCompare } from '../quick-rules-card'
import { Button } from '../ui/button'
import { cn } from '../../lib/utils'

type Library = 'loading' | 'ready' | 'error'

const LIGHT_PRESETS = [
  { label: 'Mặc định', exposure: '1.0', shadow: '1' },
  { label: 'Sân sáng', exposure: '1.3', shadow: '0.6' },
  { label: 'Tương phản', exposure: '0.85', shadow: '1.5' },
] as const

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function ModelStage({
  model,
  label,
  onOpenAr,
  onOpenOtherSports,
  showInteractiveButton,
}: {
  model: SportModel
  label: string | null
  onOpenAr?: () => void
  onOpenOtherSports?: () => void
  showInteractiveButton?: boolean
}) {
  const viewerRef = useRef<ModelViewerElement>(null)
  const [src, setSrc] = useState(model.src)
  const [loaded, setLoaded] = useState(false)
  const [broken, setBroken] = useState(false)
  const [canAr, setCanAr] = useState<boolean | null>(null)
  const [arNote, setArNote] = useState('')
  const [spinning, setSpinning] = useState(() => !reducedMotion())
  const [lightIndex, setLightIndex] = useState(0)
  const usingFallback = src !== model.src
  const secure = window.isSecureContext
  const arAllowed = model.arAllowed
  const meta = label && !usingFallback ? getSport3DMeta(label) : null
  const light = LIGHT_PRESETS[lightIndex]

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    const check = () => setCanAr(secure && viewer.canActivateAR)
    const onLoad = () => { setLoaded(true); check() }
    const onError = () => {
      setLoaded(false)
      const next = nextFallbackSrc(src)
      if (next) setSrc(next)
      else setBroken(true)
    }
    const onArStatus = (event: Event) => {
      const status = (event as CustomEvent<{ status?: string }>).detail?.status
      if (status === 'failed') setArNote('Chưa mở được AR. Bạn vẫn có thể xoay mô hình ngay tại đây.')
      else if (status === 'session-started') setArNote('Di chuyển điện thoại chậm để tìm mặt sàn, rồi chạm để đặt mô hình.')
      else if (status === 'not-presenting') setArNote('')
    }
    viewer.addEventListener('load', onLoad)
    viewer.addEventListener('error', onError)
    viewer.addEventListener('ar-status', onArStatus)
    const timer = window.setInterval(check, 600)
    if (viewer.loaded) onLoad()
    return () => {
      window.clearInterval(timer)
      viewer.removeEventListener('load', onLoad)
      viewer.removeEventListener('error', onError)
      viewer.removeEventListener('ar-status', onArStatus)
    }
  }, [src, secure])

  useEffect(() => {
    const viewer = viewerRef.current
    if (viewer) viewer.autoRotate = spinning
  }, [spinning, loaded])

  function resetCamera() {
    const viewer = viewerRef.current as (ModelViewerElement & {
      cameraOrbit?: string
      cameraTarget?: string
      resetTurntableRotation?: () => void
    }) | null
    if (!viewer) return
    viewer.cameraOrbit = 'auto auto auto'
    viewer.cameraTarget = 'auto auto auto'
    viewer.resetTurntableRotation?.()
  }

  function openAr() {
    if (onOpenAr) { if (loaded && arAllowed) onOpenAr(); return }
    const viewer = viewerRef.current
    if (!viewer || !loaded || !arAllowed || !viewer.canActivateAR) return
    setArNote('Đang mở AR… Nếu được hỏi, hãy cho phép dùng camera.')
    void viewer.activateAR().catch(() => setArNote('Chưa mở được AR. Kiểm tra quyền camera rồi thử lại.'))
  }

  const name = label ? sportNameVi(label) : 'Cúp'
  const maxDim = meta ? Math.max(...meta.dimensions_m) : 0
  const scaleTag = meta
    ? maxDim >= 1.5
      ? 'Tỷ lệ thực (đặt sàn rộng)'
      : maxDim <= 0.12
        ? 'Kích thước thật (véo để phóng to)'
        : 'Tỷ lệ sa bàn (để bàn)'
    : null
  const isIdle = model.reason === 'idle'
  const desktopNoAr = !isIdle && !onOpenAr && loaded && canAr === false
  let note = ''
  if (isIdle) note = 'Kéo để xoay mô hình 3D — hoặc chọn một ảnh bên cạnh để bắt đầu nhận diện.'
  else if (usingFallback) note = 'Chưa có mô hình riêng cho môn này, đang hiện mô hình cúp thay thế.'
  else if (!secure) note = 'AR cần trang được mở qua kết nối bảo mật (HTTPS). Bạn vẫn xoay được mô hình 3D tại đây.'
  else if (desktopNoAr) note = ''

  return (
    <>
      <div className="relative overflow-hidden rounded-2xl border border-border/50 bg-[radial-gradient(ellipse_at_50%_75%,rgb(15_23_42/0.05),rgb(15_23_42/0.12))] dark:border-border/40 dark:bg-[radial-gradient(ellipse_at_50%_85%,rgb(52_211_153/0.14),transparent_60%)]">
        {broken ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 px-6 text-center text-sm text-muted-foreground sm:h-80">
            <Box size={28} aria-hidden="true" />
            Chưa hiển thị được mô hình 3D trên thiết bị này. Kết quả nhận diện vẫn chính xác như trên.
          </div>
        ) : (
          <model-viewer
            key={src}
            ref={viewerRef}
            src={src}
            alt={model.isFallback || usingFallback ? 'Mô hình 3D cúp thay thế' : `Mô hình 3D môn ${name}`}
            {...AR_VIEWER_ATTRIBUTES}
            interaction-prompt="none"
            exposure={light.exposure}
            shadow-intensity={light.shadow}
            loading="eager"
            auto-rotate={spinning}
            rotation-per-second="18deg"
            className="block h-64 w-full sm:h-80"
            style={{ touchAction: 'pan-y', background: 'transparent' }}
          >
            <span slot="ar-button" hidden />
            <span slot="progress-bar" hidden />
          </model-viewer>
        )}
        {!loaded && !broken && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />Đang tải mô hình…
          </div>
        )}
        {loaded && !broken && (
          <div className="absolute right-2.5 bottom-2.5 left-2.5 flex flex-wrap items-center justify-between gap-2">
            {meta ? (
              <span className="rounded-full bg-slate-900/75 px-2.5 py-1 text-[11px] font-medium text-white/95 tabular-nums backdrop-blur">
                {meta.dimensions_m.map((d) => d.toFixed(2).replace('.', ',')).join('×')} m · {scaleTag}
              </span>
            ) : <span />}
            <div className="flex items-center gap-1 rounded-full border border-white/15 bg-slate-900/75 p-1 text-white backdrop-blur">
              <button
                type="button"
                onClick={() => setSpinning((v) => !v)}
                aria-label={spinning ? 'Tạm dừng xoay 3D' : 'Tiếp tục xoay 3D'}
                title={spinning ? 'Tạm dừng xoay' : 'Xoay tự động'}
                className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/15"
              >
                {spinning ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={resetCamera}
                aria-label="Đặt lại góc nhìn 3D"
                title="Đặt lại góc nhìn"
                className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/15"
              >
                <RotateCcw size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setLightIndex((i) => (i + 1) % LIGHT_PRESETS.length)}
                aria-label={`Đổi ánh sáng 3D (hiện tại: ${light.label})`}
                title={`Ánh sáng: ${light.label}`}
                className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-xs font-medium hover:bg-white/15"
              >
                <Sun size={14} aria-hidden="true" />
                <span>{light.label}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {!isIdle && (
        <div
          className={cn(
            'mt-4 grid gap-2.5',
            showInteractiveButton && label && hasInteractiveGame(label) && !desktopNoAr
              ? onOpenOtherSports
                ? 'sm:grid-cols-[1fr_1fr_auto]'
                : 'sm:grid-cols-2'
              : !desktopNoAr && onOpenOtherSports
                ? 'sm:grid-cols-[1fr_auto]'
                : '',
          )}
        >
          {desktopNoAr ? (
            <>
              {showInteractiveButton && label && hasInteractiveGame(label) && (
                <SportArButton label={label} isUncertain={false} onOpen={onOpenAr} />
              )}
              <div className={cn('flex flex-col gap-2.5 sm:flex-row sm:items-stretch')}>
                <div role="status" className="flex flex-1 items-start gap-2.5 rounded-xl border border-border/70 bg-lane/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                  <Smartphone size={15} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                  <span>Mở trên điện thoại (Chrome Android / Safari iPhone) để đặt mô hình này vào không gian thật (AR).</span>
                </div>
                {onOpenOtherSports && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-12 shrink-0 px-4 text-sm font-semibold"
                    onClick={onOpenOtherSports}
                  >
                    <Edit3 size={16} aria-hidden="true" />
                    Đổi môn
                  </Button>
                )}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={openAr}
                disabled={!arAllowed || !loaded || (!onOpenAr && !canAr)}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-[15px] font-semibold text-primary-foreground transition-colors enabled:hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
              >
                <Smartphone size={18} aria-hidden="true" />Xem trong không gian thực (AR)
              </button>
              {showInteractiveButton && label && hasInteractiveGame(label) && (
                <SportArButton label={label} isUncertain={false} onOpen={onOpenAr} />
              )}
              {onOpenOtherSports && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-12 shrink-0 px-4 text-sm font-semibold"
                  onClick={onOpenOtherSports}
                >
                  <Edit3 size={16} aria-hidden="true" />
                  Đổi môn
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {(arNote || note) && <p role="status" className="mt-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">{arNote || note}</p>}
    </>
  )
}

function formatConfidence(value: number, maxFraction = 1): string {
  return `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: maxFraction })}%`
}

export function SportViewer({
  result,
  confirmedByUser = false,
  source = 'image',
  onOpenAr,
  onConfirmSport,
  onOpenOtherSports,
  onCropImage,
  onRetryCapture,
  onCompareRules,
  previewMode = false,
  onClosePreview,
}: {
  result: {
    label: string
    is_uncertain: boolean
    confidence?: number
    threshold?: number
    top3?: ReadonlyArray<SportSuggestion>
  } | null
  confirmedByUser?: boolean
  source?: 'camera' | 'image'
  onOpenAr?: () => void
  onConfirmSport?: (label: string) => void
  onOpenOtherSports?: () => void
  onCropImage?: () => void
  onRetryCapture?: () => void
  onCompareRules?: (labelA: string, labelB: string) => void
  previewMode?: boolean
  onClosePreview?: () => void
}) {
  const [library, setLibrary] = useState<Library>('loading')
  const [attempt, setAttempt] = useState(0)
  const model = pickSportModel(previewMode && result ? { ...result, is_uncertain: false } : result)
  const needsConfirmation = !previewMode && model.reason === 'uncertain' && result !== null

  useEffect(() => {
    if (needsConfirmation) return
    let cancelled = false
    loadViewer()
      .then(() => { if (!cancelled) setLibrary('ready') })
      .catch(() => { if (!cancelled) setLibrary('error') })
    return () => { cancelled = true }
  }, [attempt, needsConfirmation])

  if (needsConfirmation && result) {
    const suggestions = topSportSuggestions(result)
    const threshold = result.threshold ?? 0.6
    return (
      <section
        aria-labelledby="viewer-title"
        className="rounded-3xl border border-warning-line/70 bg-warning-surface/40 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warning-line bg-warning-surface px-3 py-1 text-xs font-semibold text-warning tabular-nums">
            <TriangleAlert size={14} aria-hidden="true" />
            Chưa chắc chắn
            {result.confidence !== undefined && (
              <span>· {formatConfidence(result.confidence)}</span>
            )}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            Ngưỡng xác nhận: {formatConfidence(threshold, 0)}
          </span>
        </div>

        <h2 id="viewer-title" className="mt-3 font-display text-2xl leading-tight font-bold tracking-wide sm:text-3xl">
          Xác nhận môn trước khi mở 3D &amp; AR
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          Độ tin cậy dưới {formatConfidence(threshold, 0)} nên mô hình 3D chưa được mở tự động. Ảnh có thể không thuộc 20 môn SportSnap hỗ trợ, hoặc vận động viên/dụng cụ còn nhỏ trong khung hình — hãy chọn đúng môn bên dưới hoặc {source === 'camera' ? 'chụp lại rõ hơn' : 'cắt gọn/chọn ảnh khác'}.
        </p>

        <div className="mt-4 space-y-2" role="group" aria-label="Ba gợi ý môn thể thao">
          {suggestions.map((item, index) => {
            const displayName = sportNameVi(item.label)
            const displayRaw = item.label === 'canoe slamon' ? 'canoe slalom' : item.label
            const showRaw = displayName !== item.label
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => onConfirmSport?.(item.label)}
                className="group flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-warning-line/60 bg-card/95 px-3.5 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary/10"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-warning-line/70 bg-warning-surface text-xs font-bold text-warning tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-foreground">{displayName}</span>
                    {showRaw && (
                      <span className="block truncate text-[11px] text-muted-foreground capitalize">{displayRaw}</span>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                    {formatConfidence(item.confidence)}
                  </span>
                  <ChevronRight size={16} className="text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
                </span>
              </button>
            )
          })}
        </div>

        <UncertainRulesCompare
          suggestions={suggestions}
          onConfirmSport={onConfirmSport}
          onComparePair={onCompareRules}
        />

        <div className="mt-4 flex flex-wrap gap-2">
          {onOpenOtherSports && (
            <Button variant="outline" className="min-h-11 flex-1" onClick={onOpenOtherSports}>
              <Edit3 size={16} aria-hidden="true" />Chọn môn khác
            </Button>
          )}
          {onCropImage && source === 'image' && (
            <Button variant="outline" className="min-h-11 flex-1 border-primary/40 bg-primary-soft text-primary enabled:hover:bg-primary enabled:hover:text-primary-foreground" onClick={onCropImage}>
              <Crop size={16} aria-hidden="true" />Cắt gọn ảnh
            </Button>
          )}
          {onRetryCapture && (
            <Button variant="outline" className="min-h-11 flex-1" onClick={onRetryCapture}>
              {source === 'camera' ? (
                <><Camera size={16} aria-hidden="true" />Chụp lại</>
              ) : (
                <><ImageUp size={16} aria-hidden="true" />Chọn ảnh khác</>
              )}
            </Button>
          )}
        </div>
      </section>
    )
  }

  return (
    <section aria-labelledby="viewer-title" className="rounded-3xl border border-border bg-card/60 p-5 sm:p-6">
      {result ? (() => {
        const { display, raw } = splitSportLabel(result.label)
        const cleanRaw = raw === 'canoe slamon' ? 'canoe slalom' : raw
        return (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {previewMode ? (
                  <>
                    <Gamepad2 size={13} className="text-primary" aria-hidden="true" />
                    <span>Đang xem trước mô hình 3D &amp; AR</span>
                  </>
                ) : confirmedByUser ? (
                  <>
                    <CheckCircle2 size={13} className="text-primary" aria-hidden="true" />
                    <span>Môn bạn đã xác nhận</span>
                  </>
                ) : 'Mô hình 3D & AR'}
              </p>
              <h2 id="viewer-title" className="mt-0.5 break-words font-display text-2xl leading-tight font-bold tracking-wide sm:text-3xl">{display}</h2>
              {cleanRaw && <p className="mt-0.5 text-xs text-muted-foreground capitalize">{cleanRaw}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {result.confidence !== undefined && !previewMode && !confirmedByUser && (
                <span className="rounded-full bg-primary/15 px-3 py-1 font-display text-lg font-bold text-primary tabular-nums">
                  {formatConfidence(result.confidence)}
                </span>
              )}
              {confirmedByUser && !previewMode && (
                <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
                  Đã xác nhận
                </span>
              )}
              {previewMode && onClosePreview && (
                <button
                  type="button"
                  onClick={onClosePreview}
                  aria-label="Đóng chế độ xem trước 3D"
                  className="inline-flex size-11 items-center justify-center rounded-xl border border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )
      })() : (
        <h2 id="viewer-title" className="font-display text-xl font-semibold tracking-wide">Mô hình 3D</h2>
      )}
      <div className={cn('mt-4', library !== 'ready' && 'min-h-64')}>
        {library === 'loading' && (
          <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground sm:h-80">
            <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />Đang chuẩn bị trình xem 3D…
          </div>
        )}
        {library === 'error' && (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground sm:h-80">
            Không tải được trình xem 3D. Kiểm tra kết nối mạng rồi thử lại.
            <button type="button" onClick={() => { setLibrary('loading'); setAttempt((n) => n + 1) }}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 font-medium text-foreground hover:border-primary/50">
              <RotateCcw size={16} aria-hidden="true" />Thử lại
            </button>
          </div>
        )}
        {library === 'ready' && (
          <ModelStage
            key={model.src + model.reason}
            model={model}
            label={result?.label ?? null}
            onOpenAr={onOpenAr}
            onOpenOtherSports={!previewMode ? onOpenOtherSports : undefined}
            showInteractiveButton={previewMode}
          />
        )}
      </div>
    </section>
  )
}
