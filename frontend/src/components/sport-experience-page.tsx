import { Suspense, lazy, useEffect, useId, useRef, useState } from 'react'
import type { ModelViewerElement } from '@google/model-viewer'
import { ArrowLeft, BookOpen, Box, Edit3, Gamepad2, LoaderCircle, Pause, Play, RotateCcw, TriangleAlert } from 'lucide-react'
import { AR_VIEWER_ATTRIBUTES, getArAvailability, modelLoadProgress, modelSource } from '../lib/ar'
import { loadViewer } from '../lib/model-viewer'
import { BASKETBALL_LABEL, SOCCER_LABEL, hasInteractiveGame } from '../lib/interactive-ar/games'
import { sportNameVi } from '../lib/sport-names'
import { sports3d } from '../lib/sports3d'
import { CorrectSportDialog } from './correct-sport-dialog'
import { QuickRulesCard } from './quick-rules-card'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Progress } from './ui/progress'

const BasketballGame = lazy(() => import('./ar/basketball-game').then((m) => ({ default: m.BasketballGame })))
const SoccerGame = lazy(() => import('./ar/soccer-game').then((m) => ({ default: m.SoccerGame })))
const SportGame = lazy(() => import('./ar/sport-game').then((m) => ({ default: m.SportGame })))

export function SportExperiencePage({
  sport,
  confidence,
  predictedLabel,
  top3,
  classes,
  onBack,
  onChangeSport,
  onMarkNotSport,
  onOpenFullRule,
}: {
  sport: string
  confidence?: number
  predictedLabel?: string
  top3?: ReadonlyArray<{ label: string; confidence: number }>
  classes?: readonly string[]
  onBack: () => void
  onChangeSport?: (newLabel: string) => void
  onMarkNotSport?: () => void
  onOpenFullRule?: (sportKey: string) => void
}) {
  const [overrideLabel, setOverrideLabel] = useState<string | null>(null)
  const currentLabel = overrideLabel ?? sport
  const sportName = sportNameVi(currentLabel)
  const hasGame = hasInteractiveGame(currentLabel)
  const [activeSubTab, setActiveSubTab] = useState<'interactive' | 'model' | 'rules'>(() =>
    hasGame ? 'interactive' : 'model',
  )
  const [pickerOpen, setPickerOpen] = useState(false)

  const availability = getArAvailability(currentLabel, false, sports3d)
  const viewerRef = useRef<ModelViewerElement>(null)
  const [viewerReady, setViewerReady] = useState(false)
  const [loadPhase, setLoadPhase] = useState<'library' | 'model' | 'ready' | 'error'>('library')
  const [loadError, setLoadError] = useState('')
  const [progress, setProgress] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [spinning, setSpinning] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [arSupported, setArSupported] = useState(false)
  const [arMessage, setArMessage] = useState('')
  const supportId = useId()

  useEffect(() => {
    let cancelled = false
    if (activeSubTab !== 'model' || viewerReady) return
    loadViewer()
      .then(() => {
        if (!cancelled) {
          setViewerReady(true)
          setLoadPhase('model')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadPhase('error')
          setLoadError('Không tải được trình xem mô hình 3D.')
        }
      })
    return () => {
      cancelled = true
    }
  }, [activeSubTab, viewerReady, attempt])

  const viewerActive = activeSubTab === 'model' && viewerReady && loadPhase !== 'error'
  useEffect(() => {
    if (!viewerActive) return
    const viewer = viewerRef.current
    if (!viewer) return
    const updateSupport = () => setArSupported(window.isSecureContext && viewer.canActivateAR)
    const onLoad = () => {
      setLoadPhase('ready')
      updateSupport()
    }
    // WebXR capability detection can complete after the model load event.
    const capabilityTimer = window.setInterval(updateSupport, 500)
    const onStatus = (event: Event) => {
      if ((event as CustomEvent).detail?.status === 'failed') {
        setArMessage('Không thể mở AR trên thiết bị này. Bạn vẫn có thể xem mô hình 3D.')
      }
    }
    viewer.addEventListener('ar-status', onStatus)
    const onProgress = (e: Event) => {
      setProgress(modelLoadProgress((e as CustomEvent<{ totalProgress?: unknown }>).detail?.totalProgress))
    }
    const onError = () => {
      setLoadPhase('error')
      setLoadError('Không tải được tệp mô hình 3D.')
    }
    viewer.addEventListener('load', onLoad)
    viewer.addEventListener('progress', onProgress)
    viewer.addEventListener('error', onError)
    if (viewer.loaded) onLoad()
    return () => {
      window.clearInterval(capabilityTimer)
      viewer.removeEventListener('ar-status', onStatus)
      viewer.removeEventListener('load', onLoad)
      viewer.removeEventListener('progress', onProgress)
      viewer.removeEventListener('error', onError)
    }
  }, [viewerActive, attempt, currentLabel])

  useEffect(() => {
    if (activeSubTab !== 'model' || loadPhase === 'error' || loadPhase === 'ready') return
    const timer = window.setTimeout(() => {
      setLoadPhase('error')
      setLoadError('Tải mô hình quá lâu. Kiểm tra kết nối rồi thử lại.')
    }, 60_000)
    return () => window.clearTimeout(timer)
  }, [activeSubTab, loadPhase, currentLabel, attempt])

  function resetViewer() {
    setLoadPhase(viewerReady ? 'model' : 'library')
    setProgress(0)
    setArMessage('')
    setArSupported(false)
  }

  function switchRandomSport() {
    const all = Object.keys(sports3d).filter((k) => k !== currentLabel && hasInteractiveGame(k))
    if (!all.length) return
    const pick = all[Math.floor(Math.random() * all.length)]
    setOverrideLabel(pick)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={onBack} className="min-h-11 px-4 text-sm font-semibold">
          <ArrowLeft size={16} aria-hidden="true" />
          Quay lại kết quả
        </Button>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setPickerOpen(true)}
            className="min-h-11 px-4 text-sm font-semibold"
          >
            <Edit3 size={16} aria-hidden="true" />
            Đổi môn
          </Button>
        </div>
      </div>

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl leading-tight font-bold tracking-tight sm:text-4xl">
              {sportName}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Trải nghiệm trò chơi 3D tương tác, mô hình 3D/AR và luật thi đấu.
            </p>
          </div>
          {confidence !== undefined && currentLabel === (predictedLabel ?? sport) && (
            <span className="rounded-full bg-primary-soft px-3.5 py-1 text-sm font-bold text-primary tabular-nums">
              {(confidence * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%
            </span>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2 rounded-xl bg-muted p-1.5" role="tablist" aria-label="Chế độ trải nghiệm môn thể thao">
          {hasGame && (
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === 'interactive'}
              onClick={() => setActiveSubTab('interactive')}
              className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                activeSubTab === 'interactive'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Gamepad2 size={16} aria-hidden="true" />
              Trò chơi 3D tương tác
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'model'}
            onClick={() => {
              if (activeSubTab !== 'model') resetViewer()
              setActiveSubTab('model')
            }}
            className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
              activeSubTab === 'model'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Box size={16} aria-hidden="true" />
            Mô hình 3D &amp; AR
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'rules'}
            onClick={() => setActiveSubTab('rules')}
            className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
              activeSubTab === 'rules'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <BookOpen size={16} aria-hidden="true" />
            Luật thi đấu
          </button>
        </div>

        {activeSubTab === 'interactive' && hasGame && (
          <div className="mt-4">
            <Suspense
              fallback={
                <div className="flex min-h-64 items-center justify-center gap-2 rounded-2xl border border-border bg-lane text-sm text-muted-foreground">
                  <LoaderCircle size={18} className="motion-safe:animate-spin text-primary" aria-hidden="true" />
                  Đang tải trò chơi 3D tương tác…
                </div>
              }
            >
              {currentLabel === BASKETBALL_LABEL ? (
                <BasketballGame />
              ) : currentLabel === SOCCER_LABEL ? (
                <SoccerGame />
              ) : (
                <SportGame label={currentLabel} onTryAnotherSport={switchRandomSport} />
              )}
            </Suspense>
          </div>
        )}

        {activeSubTab === 'model' && availability.enabled && (
          <div className="mt-4 space-y-3">
            <div className="relative min-h-64 overflow-hidden rounded-xl border border-border bg-lane">
              {viewerReady && loadPhase !== 'error' && (
                <model-viewer
                  key={`${availability.asset.glb}-${attempt}`}
                  ref={viewerRef}
                  src={modelSource(availability.asset.glb, attempt)}
                  alt={`Mô hình 3D môn ${sportName}`}
                  {...AR_VIEWER_ATTRIBUTES}
                  interaction-prompt="none"
                  camera-orbit="0deg 75deg 120%"
                  ios-src={availability.asset.usdz}
                  auto-rotate={spinning}
                  className="block h-[min(55svh,28rem)] min-h-64 w-full"
                  style={{ touchAction: 'pan-y' }}
                >
                  <span slot="ar-button" hidden />
                  <span slot="progress-bar" hidden />
                </model-viewer>
              )}
              {loadPhase === 'ready' && (
                <div className="absolute right-3 bottom-3 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/65 p-1 text-white backdrop-blur">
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
                    onClick={() => {
                      const viewer = viewerRef.current as (ModelViewerElement & { resetTurntableRotation?: () => void }) | null
                      if (!viewer) return
                      viewer.cameraOrbit = 'auto auto auto'
                      viewer.cameraTarget = 'auto auto auto'
                      viewer.resetTurntableRotation?.()
                    }}
                    aria-label="Đặt lại góc nhìn"
                    className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/15"
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                  </button>
                </div>
              )}
              {(loadPhase === 'library' || loadPhase === 'model') && (
                <div className="flex min-h-48 items-center justify-center gap-2 text-sm">
                  <LoaderCircle className="motion-safe:animate-spin" size={20} aria-hidden="true" />
                  {loadPhase === 'library' ? 'Đang chuẩn bị trình xem 3D…' : `Đang tải mô hình: ${progress}%`}
                </div>
              )}
              {loadPhase === 'error' && (
                <div role="alert" className="flex min-h-48 flex-col items-center justify-center gap-3 p-5 text-center">
                  <TriangleAlert className="text-destructive" size={28} aria-hidden="true" />
                  <p className="text-sm">{loadError}</p>
                  <Button variant="outline" onClick={() => { resetViewer(); setAttempt((n) => n + 1) }}>
                    <RotateCcw size={16} aria-hidden="true" />
                    Thử lại
                  </Button>
                </div>
              )}
            </div>
            {(loadPhase === 'library' || loadPhase === 'model') && (
              <Progress value={progress} label="Tiến độ tải mô hình 3D" />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                className="min-h-11"
                disabled={loadPhase !== 'ready' || !arSupported}
                aria-describedby={supportId}
                onClick={() => {
                  const viewer = viewerRef.current
                  if (!viewer || !viewer.canActivateAR) {
                    setArMessage('Trình duyệt máy tính chưa hỗ trợ đặt AR trực tiếp; hãy mở trên điện thoại có AR.')
                    return
                  }
                  void viewer.activateAR().catch(() => {
                    setArMessage('Không thể mở AR trên thiết bị này.')
                  })
                }}
              >
                <Box size={18} aria-hidden="true" />
                Xem trong không gian AR
              </Button>
              <span id={supportId} className="text-xs text-muted-foreground">
                {arMessage || (loadPhase === 'ready' && !arSupported
                  ? 'Bạn có thể xoay và phóng to mô hình 3D. Để đặt trong AR, hãy dùng điện thoại hỗ trợ AR qua HTTPS.'
                  : 'Kéo để xoay mô hình 3D, cuộn hoặc véo để phóng to.')}
              </span>
            </div>
          </div>
        )}

        {activeSubTab === 'rules' && (
          <div className="mt-4">
            <QuickRulesCard
              label={currentLabel}
              collapsible={false}
              onOpenFullRule={(key) => {
                onOpenFullRule?.(key)
              }}
            />
          </div>
        )}
      </Card>

      <CorrectSportDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        currentLabel={currentLabel}
        predictedLabel={predictedLabel ?? sport}
        predictedConfidence={confidence}
        top3={top3}
        classes={classes}
        subtitle="Chọn môn thể thao khác để trải nghiệm 3D hoặc cập nhật nhãn ảnh."
        onPreviewSport={(nextLabel) => {
          resetViewer()
          setOverrideLabel(nextLabel)
          setActiveSubTab('model')
        }}
        onMarkNotSport={onMarkNotSport ? () => {
          onMarkNotSport()
          onBack()
        } : undefined}
        onSelect={(nextLabel) => {
          if (nextLabel !== currentLabel) resetViewer()
          setOverrideLabel(nextLabel === sport ? null : nextLabel)
          onChangeSport?.(nextLabel)
        }}
      />
    </div>
  )
}
