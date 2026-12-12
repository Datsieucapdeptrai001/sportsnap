import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { ModelViewerElement } from '@google/model-viewer'
import { Box, Edit3, LoaderCircle, Pause, Play, RotateCcw, TriangleAlert, X } from 'lucide-react'
import { AR_VIEWER_ATTRIBUTES, getArAvailability, modelLoadProgress, modelSource, type ArAsset } from '../lib/ar'
import { loadViewer } from '../lib/model-viewer'
import { sportNameVi } from '../lib/sport-names'
import { getSport3DMeta, sports3d } from '../lib/sports3d'
import { BASKETBALL_LABEL, SOCCER_LABEL, hasInteractiveGame, interactiveTabLabel } from '../lib/interactive-ar/games'
import { CorrectSportDialog } from './correct-sport-dialog'
import { Button } from './ui/button'
import { Progress } from './ui/progress'

// Games are code-split so three.js and the canvas engine load only when a player opens one.
const BasketballGame = lazy(() => import('./ar/basketball-game').then((module) => ({ default: module.BasketballGame })))
const SoccerGame = lazy(() => import('./ar/soccer-game').then((module) => ({ default: module.SoccerGame })))
const SportGame = lazy(() => import('./ar/sport-game').then((module) => ({ default: module.SportGame })))

let retrySequence = 0

type LoadState =
  | { phase: 'library' | 'model'; progress: number }
  | { phase: 'ready'; progress: 100 }
  | { phase: 'error'; message: string }

export function SportArDialog({ label, predictedLabel, confidence, top3, asset, initialTab, classes, onChangeSport, onMarkNotSport, returnFocusRef, onClose, onArReturn }: {
  label: string; predictedLabel?: string; confidence?: number; top3?: ReadonlyArray<{ label: string; confidence: number }>; asset: ArAsset; initialTab?: 'model' | 'interactive'
  classes?: readonly string[]; onChangeSport?: (newLabel: string) => void; onMarkNotSport?: () => void
  returnFocusRef: RefObject<HTMLButtonElement | null>; onClose: () => void
  onArReturn?: () => void
}) {
  const initialLabelRef = useRef(label)
  const [overrideLabel, setOverrideLabel] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const effectiveOverride = overrideLabel && overrideLabel !== label ? overrideLabel : null
  const isPreviewingOther = effectiveOverride !== null
  const currentLabel = effectiveOverride ?? label
  const currentAsset = effectiveOverride ? (sports3d[effectiveOverride] ?? asset) : asset
  const sportName = sportNameVi(currentLabel)
  const displayRawLabel = currentLabel === 'canoe slamon' ? 'canoe slalom' : currentLabel
  const meta = getSport3DMeta(currentLabel)
  const maxDim = meta ? Math.max(...meta.dimensions_m) : 0
  const dimText = meta ? `${meta.dimensions_m.map((d) => d.toFixed(2).replace('.', ',')).join('×')} m` : ''
  const placementHint = meta
    ? maxDim >= 1.5
      ? `Mô hình kích thước thật (${dimText}). Khi mở AR trên điện thoại, hãy hướng camera về mặt sàn rộng.`
      : maxDim <= 0.12
        ? `Mô hình kích thước thật (${dimText}). Khi mở AR, đặt lên bàn hoặc sàn rồi véo hai ngón để phóng to.`
        : `Mô hình tỷ lệ trưng bày (${dimText}). Khi mở AR, hướng camera về mặt bàn hoặc sàn.`
    : 'Kéo để xoay mô hình 3D, véo để phóng to hoặc thu nhỏ. Khi mở AR, hướng camera về mặt bàn hoặc sàn.'
  const dialogRef = useRef<HTMLDialogElement>(null)
  const viewerRef = useRef<ModelViewerElement>(null)
  const arReturnRef = useRef(onArReturn)
  const sessionStartedRef = useRef(false)
  const [attempt, setAttempt] = useState(0)
  const [libraryReady, setLibraryReady] = useState(false)
  const [state, setState] = useState<LoadState>({ phase: 'library', progress: 0 })
  const [arSupported, setArSupported] = useState<boolean | null>(null)
  const [arMessage, setArMessage] = useState('')
  const [launching, setLaunching] = useState(false)
  const [spinning, setSpinning] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const hasGame = hasInteractiveGame(currentLabel)
  const [activeTab, setActiveTab] = useState<'model' | 'interactive'>(
    initialTab === 'model' ? 'model' : hasGame ? 'interactive' : 'model',
  )
  const titleId = useId()
  const descriptionId = useId()
  const supportId = useId()
  const secure = window.isSecureContext
  const ready = state.phase === 'ready'
  const isModelTab = activeTab === 'model'
  const viewerActive = isModelTab && libraryReady && state.phase !== 'error'

  function switchRandomSport() {
    const candidates = Object.keys(sports3d).filter(
      (key) => key !== currentLabel && hasInteractiveGame(key),
    )
    if (!candidates.length) return
    const next = candidates[Math.floor(Math.random() * candidates.length)]
    setOverrideLabel(next)
    setActiveTab('interactive')
    if (libraryReady) {
      setState({ phase: 'model', progress: 0 })
      setAttempt(++retrySequence)
    }
  }

  useEffect(() => { arReturnRef.current = onArReturn }, [onArReturn])

  // Open the native <dialog> before child useEffect hooks measure canvas sizes
  // (critical when lazy-loaded 3D mini-games remount synchronously from cache).
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const previousFocus = returnFocusRef.current ?? document.activeElement
    const previousOverflow = document.body.style.overflow
    if (dialog && !dialog.open) dialog.showModal()
    if (import.meta.env.DEV) console.info('[SportSnap AR] shared dialog mounted')
    document.body.style.overflow = 'hidden'
    return () => {
      if (dialog?.open) dialog.close()
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [returnFocusRef])

  // Only load @google/model-viewer when the 3D/AR tab is actually active (prevents 60s timeout during games).
  useEffect(() => {
    if (!isModelTab || libraryReady) return
    let cancelled = false
    const timeout = window.setTimeout(() => {
      cancelled = true
      setState({ phase: 'error', message: 'Tải trình xem quá lâu. Kiểm tra kết nối mạng và bấm Thử lại.' })
    }, 60_000)
    loadViewer().then(() => {
      window.clearTimeout(timeout)
      if (!cancelled) {
        setState({ phase: 'model', progress: 0 })
        setLibraryReady(true)
      }
    }).catch(() => {
      window.clearTimeout(timeout)
      if (!cancelled) setState({ phase: 'error', message: 'Không tải được trình xem 3D. Kiểm tra kết nối mạng rồi thử lại.' })
    })
    return () => { cancelled = true; window.clearTimeout(timeout) }
  }, [attempt, isModelTab, libraryReady])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewerActive || !viewer) return
    const updateSupport = () => setArSupported(secure && viewer.canActivateAR)
    const onLoad = () => { setState({ phase: 'ready', progress: 100 }); updateSupport() }
    const onProgress = (event: Event) => {
      const progress = modelLoadProgress((event as CustomEvent<{ totalProgress?: unknown }>).detail?.totalProgress)
      setState((previous) => previous.phase === 'model' ? { phase: 'model', progress } : previous)
    }
    const onError = () => setState({ phase: 'error', message: 'Không tải hoặc hiển thị được mô hình 3D. Kiểm tra kết nối mạng rồi thử lại.' })
    const onArStatus = (event: Event) => {
      const status = (event as CustomEvent<{ status?: string }>).detail?.status
      if (import.meta.env.DEV) console.debug('[SportSnap AR] dialog ar-status:', status)
      if (status === 'failed') {
        setLaunching(false)
        setArMessage('Chưa mở được AR. Bạn vẫn có thể xoay mô hình 3D hoặc thử mở AR lại.')
      } else if (status === 'session-started') {
        sessionStartedRef.current = true
        setArMessage('Di chuyển điện thoại chậm để tìm mặt phẳng đặt mô hình.')
      } else if (status === 'object-placed') {
        setArMessage('Đã đặt mô hình. Bạn có thể véo để phóng to hoặc thu nhỏ.')
      } else if (status === 'not-presenting') {
        setLaunching(false)
        setArMessage('')
        if (sessionStartedRef.current) {
          sessionStartedRef.current = false
          arReturnRef.current?.()
        }
      }
      updateSupport()
    }
    viewer.addEventListener('load', onLoad)
    viewer.addEventListener('progress', onProgress)
    viewer.addEventListener('error', onError)
    viewer.addEventListener('ar-status', onArStatus)
    const capabilityTimer = window.setInterval(updateSupport, 500)
    if (viewer.loaded) onLoad()
    return () => {
      window.clearInterval(capabilityTimer)
      viewer.removeEventListener('load', onLoad)
      viewer.removeEventListener('progress', onProgress)
      viewer.removeEventListener('error', onError)
      viewer.removeEventListener('ar-status', onArStatus)
    }
  }, [viewerActive, currentAsset.glb, attempt, secure])

  useEffect(() => {
    if (!isModelTab || state.phase !== 'model') return
    const timeout = window.setTimeout(() => {
      setState({ phase: 'error', message: 'Tải mô hình quá lâu. Kiểm tra kết nối mạng và bấm Thử lại.' })
    }, 60_000)
    return () => window.clearTimeout(timeout)
  }, [isModelTab, state.phase])

  useEffect(() => {
    const viewer = viewerRef.current
    if (viewer) viewer.autoRotate = spinning
  }, [spinning, ready])

  function retryLoad() {
    setLibraryReady(false)
    setState({ phase: 'library', progress: 0 })
    setArSupported(null)
    setArMessage('')
    setLaunching(false)
    setAttempt(++retrySequence)
  }

  function resetOrbit() {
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

  function activateAr() {
    const viewer = viewerRef.current
    if (!viewer || !ready || !secure || !viewer.canActivateAR) return
    setLaunching(true)
    setArMessage('Đang mở AR… Nếu trình duyệt yêu cầu, hãy cho phép truy cập camera.')
    void viewer.activateAR().catch(() => {
      setArMessage('Không thể mở AR. Kiểm tra quyền camera hoặc thử lại trên trình duyệt hỗ trợ AR.')
    }).finally(() => setLaunching(false))
  }

  return createPortal(
    <dialog ref={dialogRef} aria-labelledby={titleId} aria-describedby={descriptionId}
      className="fixed inset-0 m-auto max-h-[95svh] w-[calc(100%_-_1rem)] max-w-2xl overflow-y-auto rounded-xl border border-border bg-card p-3.5 text-card-foreground shadow-2xl backdrop:bg-black/75 sm:p-5"
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        if (pickerOpen) {
          setPickerOpen(false)
          return
        }
        onClose()
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => { if (event.target === event.currentTarget && !pickerOpen) onClose() }}>
      <div className="flex items-start justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h2 id={titleId} className="break-words text-2xl leading-tight font-bold tracking-[-0.02em] sm:text-3xl">{sportName}</h2>
            <span className="text-xs text-muted-foreground">{displayRawLabel}</span>
            {confidence !== undefined && currentLabel === initialLabelRef.current && (
              <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
                {(confidence * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">Xem mô hình 3D, đặt AR thực tế &amp; chơi thử</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 px-2.5 text-xs font-semibold"
            onClick={() => setPickerOpen(true)}
          >
            <Edit3 size={14} aria-hidden="true" />
            Đổi môn
          </Button>
          <Button autoFocus variant="outline" className="size-11 shrink-0 p-0" aria-label="Đóng trình xem AR" onClick={onClose}><X size={18} aria-hidden="true" /></Button>
        </div>
      </div>
      {isPreviewingOther && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs">
          <span className="text-foreground">
            Đang xem thử 3D/AR: <strong>{sportName}</strong> · Nhãn của ảnh: <strong>{sportNameVi(label)}</strong>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setOverrideLabel(null)
                if (libraryReady) {
                  setState({ phase: 'model', progress: 0 })
                  setAttempt(++retrySequence)
                }
              }}
              className="inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-primary hover:text-primary"
            >
              Về môn của ảnh
            </button>
            {onChangeSport && (
              <button
                type="button"
                onClick={() => {
                  const chosen = currentLabel
                  setOverrideLabel(null)
                  onChangeSport(chosen)
                }}
                className="inline-flex min-h-11 items-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Đổi nhãn ảnh sang {sportName}
              </button>
            )}
          </div>
        </div>
      )}
      {hasGame && (
        <div className="mt-2.5 flex items-stretch gap-1 rounded-xl bg-muted p-1 text-xs font-medium sm:text-sm">
          <button
            type="button"
            className={`min-h-11 shrink-0 rounded-lg px-2.5 py-1.5 text-center whitespace-nowrap transition-all sm:flex-1 sm:px-3 ${activeTab === 'model' ? 'bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            onClick={() => setActiveTab('model')}
          >
            Mô hình 3D &amp; AR
          </button>
          <button
            type="button"
            className={`flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1.5 text-center leading-tight transition-all sm:flex-row sm:gap-1.5 sm:px-3 ${activeTab === 'interactive' ? 'bg-primary font-semibold text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            onClick={() => setActiveTab('interactive')}
          >
            <span className="leading-snug">{interactiveTabLabel(currentLabel)}</span>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] leading-none font-bold text-slate-950">
              {currentLabel === BASKETBALL_LABEL || currentLabel === SOCCER_LABEL ? '3D AR' : 'Mini-game 2D'}
            </span>
          </button>
        </div>
      )}
      {activeTab === 'interactive' && hasGame ? (
        <div className="mt-3">
          <Suspense fallback={<div role="status" className="flex min-h-48 items-center justify-center gap-2 text-sm"><LoaderCircle className="motion-safe:animate-spin" size={20} aria-hidden="true" />Đang tải trò chơi…</div>}>
            {currentLabel === BASKETBALL_LABEL ? (
              <BasketballGame />
            ) : currentLabel === SOCCER_LABEL ? (
              <SoccerGame />
            ) : (
              <SportGame label={currentLabel} onTryAnotherSport={switchRandomSport} />
            )}
          </Suspense>
        </div>
      ) : (
        <>
          <p id={descriptionId} className="mt-3 text-sm leading-relaxed text-muted-foreground">Kéo để xoay mô hình 3D, cuộn hoặc véo để phóng to. {placementHint}</p>
          <div className="relative mt-3 min-h-48 overflow-hidden rounded-xl border border-border bg-lane" aria-busy={state.phase === 'library' || state.phase === 'model'}>
            {libraryReady && state.phase !== 'error' && (
              <model-viewer
                key={`${currentAsset.glb}-${attempt}`}
                ref={viewerRef}
                src={modelSource(currentAsset.glb, attempt)}
                alt={`Mô hình 3D đại diện môn ${sportName}`}
                {...AR_VIEWER_ATTRIBUTES}
                interaction-prompt="none"
                camera-orbit="0deg 75deg 120%"
                ios-src={currentAsset.usdz}
                auto-rotate={spinning}
                className="block h-[min(50svh,25rem)] min-h-48 w-full"
                style={{ touchAction: 'pan-y' }}
              >
                <span slot="ar-button" hidden />
                <span slot="progress-bar" hidden />
                <div className="pointer-events-none absolute top-3 left-3 max-w-[85%] rounded-lg bg-black/75 px-3 py-2 text-lg font-semibold text-white">{sportName}</div>
              </model-viewer>
            )}
            {ready && (
              <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-full border border-white/15 bg-black/65 p-1 text-white backdrop-blur">
                <button
                  type="button"
                  onClick={() => setSpinning((v) => !v)}
                  aria-label={spinning ? 'Tạm dừng xoay' : 'Xoay tự động'}
                  className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/15"
                >
                  {spinning ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={resetOrbit}
                  aria-label="Đặt lại góc nhìn"
                  className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/15"
                >
                  <RotateCcw size={16} aria-hidden="true" />
                </button>
              </div>
            )}
            {state.phase === 'library' && <div className="flex min-h-48 items-center justify-center gap-2 text-sm"><LoaderCircle className="motion-safe:animate-spin" size={20} aria-hidden="true" />Đang tải trình xem 3D…</div>}
            {state.phase === 'error' && <div role="alert" className="flex min-h-48 flex-col items-center justify-center gap-4 p-5 text-center"><TriangleAlert className="text-destructive" size={28} aria-hidden="true" /><p className="text-sm">{state.message}</p><Button variant="outline" onClick={retryLoad}><RotateCcw size={18} aria-hidden="true" />Thử lại</Button></div>}
          </div>
          {(state.phase === 'library' || state.phase === 'model') && <div className="mt-4 space-y-2" role="status"><p className="text-sm">{state.phase === 'library' ? 'Đang chuẩn bị trình xem…' : `Đang tải mô hình: ${state.progress}%`}</p><Progress value={state.progress} label="Tiến độ tải mô hình 3D" /></div>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button className="min-h-12 flex-1 text-base font-semibold" disabled={!ready || !arSupported || launching} aria-describedby={supportId} onClick={activateAr}><Box size={20} aria-hidden="true" />{launching ? 'Đang mở AR…' : 'Xem trong AR'}</Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-12 shrink-0 px-4 text-sm font-semibold"
              onClick={() => setPickerOpen(true)}
            >
              <Edit3 size={16} aria-hidden="true" />
              Đổi môn
            </Button>
          </div>
          {ready && arSupported && (
            <p className="mt-2 text-center text-sm text-muted-foreground">
              {maxDim >= 1.5 ? 'Chạm để đặt mô hình lên mặt sàn rộng' : 'Chạm để đặt mô hình lên bàn hoặc sàn'}
            </p>
          )}
          <p id={supportId} role="status" className="mt-2.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {state.phase === 'error' ? 'Tải lại mô hình để tiếp tục xem 3D và kiểm tra AR.'
              : !secure ? 'AR cần kết nối HTTPS. Bạn vẫn có thể xem và xoay mô hình 3D tại đây.'
              : ready && arSupported === false ? 'Trình duyệt máy tính chưa hỗ trợ đặt AR không gian thực — mở trang trên điện thoại để đặt mô hình vào phòng, hoặc xoay 3D & chơi thử ngay tại đây.'
                : ready && arSupported ? 'Bấm Xem trong AR để đặt mô hình. Bạn có thể điều chỉnh kích thước bằng hai ngón tay.'
                  : 'Đang kiểm tra khả năng hỗ trợ AR…'}
          </p>
          {arMessage && <p role="status" className="mt-2 text-sm leading-relaxed">{arMessage}</p>}
        </>
      )}
      <CorrectSportDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        currentLabel={currentLabel}
        predictedLabel={predictedLabel ?? label}
        predictedConfidence={confidence}
        top3={top3}
        classes={classes}
        subtitle="Đổi sang môn thể thao đúng để tải ngay mô hình 3D & trò chơi AR tương ứng."
        onPreviewSport={(previewLabel) => {
          setOverrideLabel(previewLabel === label ? null : previewLabel)
          if (libraryReady) {
            setState({ phase: 'model', progress: 0 })
            setAttempt(++retrySequence)
          }
        }}
        onMarkNotSport={onMarkNotSport ? () => {
          onMarkNotSport()
          onClose()
        } : undefined}
        onSelect={(nextLabel) => {
          setOverrideLabel(nextLabel === label ? null : nextLabel)
          if (libraryReady) {
            setState({ phase: 'model', progress: 0 })
            setAttempt(++retrySequence)
          }
          onChangeSport?.(nextLabel)
        }}
      />
    </dialog>, document.body,
  )
}

export function SportArButton({
  label,
  predictedLabel,
  isUncertain,
  confidence,
  top3,
  otherDialogOpen = false,
  hideDisabledNote = false,
  classes,
  onChangeSport,
  onMarkNotSport,
  onOpen,
}: {
  label: string; predictedLabel?: string; isUncertain: boolean; confidence?: number
  top3?: ReadonlyArray<{ label: string; confidence: number }>
  otherDialogOpen?: boolean
  hideDisabledNote?: boolean
  classes?: readonly string[]
  onChangeSport?: (newLabel: string) => void
  onMarkNotSport?: () => void
  onOpen?: () => void
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const noteId = useId()
  const availability = getArAvailability(label, isUncertain, sports3d)
  function openManually() {
    if (otherDialogOpen) return
    if (onOpen) { onOpen(); return }
    setOpen(true)
  }
  const hasEmojiButton = label === BASKETBALL_LABEL || label === SOCCER_LABEL || hasInteractiveGame(label)
  const buttonText = label === BASKETBALL_LABEL
    ? '🏀 Ném bóng rổ 3D AR'
    : label === SOCCER_LABEL
      ? '⚽ Sút phạt đền 3D AR'
      : hasInteractiveGame(label)
        ? '🎮 Mini-game 2D & AR'
        : 'Xem AR'

  return <>
    <div>
      <Button ref={triggerRef} variant="outline" className="min-h-12 w-full" disabled={!availability.enabled} aria-haspopup="dialog" aria-expanded={open}
        aria-describedby={!hideDisabledNote && availability.message ? noteId : undefined} onClick={openManually}>
        {!hasEmojiButton && <Box size={17} aria-hidden="true" />}{buttonText}
      </Button>
      {!hideDisabledNote && availability.message && <p id={noteId} className="mt-2 text-xs leading-relaxed text-muted-foreground">{availability.message}</p>}
    </div>
    {open && availability.enabled && (
      <SportArDialog
        label={label}
        predictedLabel={predictedLabel}
        confidence={confidence}
        top3={top3}
        asset={availability.asset}
        classes={classes}
        onChangeSport={onChangeSport}
        onMarkNotSport={onMarkNotSport}
        returnFocusRef={triggerRef}
        onClose={() => setOpen(false)}
      />
    )}
  </>
}
