import { useEffect, useRef, useState } from 'react'
import type { ModelViewerElement } from '@google/model-viewer'
import { Camera, Gamepad2, LoaderCircle, Pause, Play, RotateCcw, Smartphone, X } from 'lucide-react'
import { toast } from 'sonner'
import { AR_VIEWER_ATTRIBUTES, modelLoadProgress, modelSource, type ArAsset } from '../lib/ar'
import { loadViewer } from '../lib/model-viewer'
import { nextFallbackSrc } from '../lib/sport-models'
import { sportNameVi } from '../lib/sport-names'
import { hasInteractiveGame } from '../lib/interactive-ar/games'
import { Button } from './ui/button'

type LoadPhase = 'library' | 'model' | 'ready' | 'error'
let retrySequence = 0

const SCALE_STEPS = [
  { factor: 0.7, fov: '42deg', label: '0.7×' },
  { factor: 1.0, fov: '30deg', label: '1.0×' },
  { factor: 1.4, fov: '21deg', label: '1.4×' },
] as const

/**
 * Live camera AR overlay: a transparent, auto-rotating, drag-to-rotate
 * <model-viewer> floating over the running camera video, with live zoom/scale,
 * pause/play spin, AR snapshot capture, and 1-tap mini-game launch.
 */
export function CameraArOverlay({
  label,
  confidence,
  asset,
  cameraReady,
  videoRef,
  onNativeAr,
  onOpenGame,
  onDismiss,
  onRescan,
}: {
  label: string
  confidence?: number
  asset: ArAsset
  cameraReady: boolean
  videoRef?: React.RefObject<HTMLVideoElement | null>
  /** Called inside the click gesture with the loaded viewer, so it can call activateAR(). */
  onNativeAr: (viewer: ModelViewerElement) => void
  onOpenGame?: () => void
  /** Dismisses the AR overlay without immediately capturing new frames. */
  onDismiss?: () => void
  onRescan: () => void
}) {
  const viewerRef = useRef<ModelViewerElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [src, setSrc] = useState(asset.glb)
  const [phase, setPhase] = useState<LoadPhase>('library')
  const [progress, setProgress] = useState(0)
  const [scaleIndex, setScaleIndex] = useState<number>(1)
  const [spinning, setSpinning] = useState(true)
  const [capturing, setCapturing] = useState(false)
  const name = sportNameVi(label)
  const viewerActive = phase === 'model' || phase === 'ready'
  const isFallback = src !== asset.glb
  const currentScale = SCALE_STEPS[scaleIndex]
  const scaleFactor = currentScale.factor

  useEffect(() => {
    let cancelled = false
    const timeout = window.setTimeout(() => {
      cancelled = true
      setPhase('error')
    }, 60_000)
    loadViewer().then(() => {
      if (!cancelled) setPhase('model')
    }).catch(() => {
      if (!cancelled) setPhase('error')
    }).finally(() => window.clearTimeout(timeout))
    return () => { cancelled = true; window.clearTimeout(timeout) }
  }, [attempt])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewerActive || !viewer) return
    const onLoad = () => { window.clearTimeout(timeout); setPhase('ready') }
    const onError = () => {
      window.clearTimeout(timeout)
      const next = nextFallbackSrc(src)
      if (next) { setProgress(0); setSrc(next) } else setPhase('error')
    }
    const onProgress = (event: Event) => {
      setProgress(modelLoadProgress((event as CustomEvent<{ totalProgress?: unknown }>).detail?.totalProgress))
    }
    const timeout = window.setTimeout(onError, 60_000)
    viewer.addEventListener('load', onLoad)
    viewer.addEventListener('error', onError)
    viewer.addEventListener('progress', onProgress)
    if (viewer.loaded) onLoad()
    return () => {
      window.clearTimeout(timeout)
      viewer.removeEventListener('load', onLoad)
      viewer.removeEventListener('error', onError)
      viewer.removeEventListener('progress', onProgress)
    }
  }, [viewerActive, attempt, src])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewerActive || !viewer) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncRotation = () => {
      try {
        viewer.autoRotate = spinning && !document.hidden && !motion.matches
      } catch {
        // Ignore teardown race when model-viewer detaches
      }
    }
    document.addEventListener('visibilitychange', syncRotation)
    motion.addEventListener('change', syncRotation)
    syncRotation()
    return () => {
      document.removeEventListener('visibilitychange', syncRotation)
      motion.removeEventListener('change', syncRotation)
      try { viewer.autoRotate = false } catch { /* ignore */ }
    }
  }, [viewerActive, spinning, phase])

  function retry() {
    setSrc(asset.glb)
    setProgress(0)
    setPhase('library')
    setAttempt(++retrySequence)
  }

  async function captureArSnapshot() {
    const viewer = viewerRef.current as (ModelViewerElement & { toDataURL?: (type?: string) => string }) | null
    if (!viewer || phase !== 'ready' || capturing) return
    setCapturing(true)
    try {
      const video = videoRef?.current
      const w = video && video.videoWidth > 0 ? video.videoWidth : 960
      const h = video && video.videoHeight > 0 ? video.videoHeight : 720
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('no-canvas')

      if (video && video.videoWidth > 0) {
        ctx.drawImage(video, 0, 0, w, h)
      } else {
        ctx.fillStyle = '#0d161d'
        ctx.fillRect(0, 0, w, h)
      }

      const modelDataUrl = viewer.toDataURL?.('image/png')
      if (modelDataUrl) {
        await new Promise<void>((resolve) => {
          const img = new Image()
          img.onload = () => {
            const boxW = w * 0.78
            const boxH = h * 0.78
            const aspect = img.width / Math.max(img.height, 1)
            let drawW = boxW
            let drawH = boxW / aspect
            if (drawH > boxH) {
              drawH = boxH
              drawW = boxH * aspect
            }
            ctx.drawImage(img, (w - drawW) / 2, (h - drawH) / 2, drawW, drawH)
            resolve()
          }
          img.onerror = () => resolve()
          img.src = modelDataUrl
        })
      }

      // Draw crisp SportSnap Vietnamese HUD badge at bottom-left
      const pad = Math.round(w * 0.03)
      const badgeW = Math.min(w - pad * 2, Math.round(w * 0.56))
      const badgeH = Math.round(h * 0.13)
      ctx.fillStyle = 'rgba(13, 22, 29, 0.78)'
      ctx.beginPath()
      ctx.roundRect(pad, h - badgeH - pad, badgeW, badgeH, 16)
      ctx.fill()
      ctx.fillStyle = '#34d399'
      ctx.font = `700 ${Math.round(badgeH * 0.36)}px system-ui, -apple-system, sans-serif`
      ctx.fillText(name, pad + 18, h - pad - badgeH * 0.52)
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.font = `500 ${Math.round(badgeH * 0.24)}px system-ui, -apple-system, sans-serif`
      const pct = confidence === undefined ? 'Đã chọn môn' : (confidence * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%'
      ctx.fillText(`SportSnap AR · ${pct}`, pad + 18, h - pad - badgeH * 0.18)

      const link = document.createElement('a')
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '_')
      link.download = `sportsnap-ar-${slug}.png`
      link.href = canvas.toDataURL('image/png')
      link.click()
      toast.success('Đã lưu ảnh chụp AR!')
    } catch {
      toast.error('Chưa chụp được ảnh AR trên trình duyệt này.')
    } finally {
      setCapturing(false)
    }
  }

  return (
    <div className="absolute inset-0 grid grid-rows-[auto_minmax(0,1fr)_auto] gap-1 p-2" aria-label="Mô hình 3D trên camera">
      <div className="flex items-start justify-between gap-1">
        <div className="pointer-events-none min-w-0 rounded-2xl bg-black/70 px-2 py-1.5 text-white shadow-lg backdrop-blur" role="status">
          <p className="text-sm leading-tight font-bold sm:text-lg">{name}</p>
          <p className="truncate text-xs text-white/80">
            <span className="tabular-nums">{confidence === undefined ? 'Đã chọn môn' : (confidence * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%'}</span>
            {isFallback && ' · mô hình thay thế'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {phase === 'ready' && (
            <Button
              variant="outline"
              className="size-11 min-h-11 border-white/30 bg-black/70 p-0 text-white hover:bg-black/85"
              aria-label={spinning ? 'Tạm dừng xoay 3D' : 'Tiếp tục xoay 3D'}
              onClick={() => setSpinning((v) => !v)}
            >
              {spinning ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            </Button>
          )}
          <Button
            variant="outline"
            className="min-h-11 min-w-11 border-white/30 bg-black/70 px-2 text-xs text-white hover:bg-black/85" title="Quét lại"
            disabled={!cameraReady}
            onClick={onRescan}
          >
            <RotateCcw size={14} aria-hidden="true" /><span className="max-sm:sr-only">Quét lại</span>
          </Button>
          {onDismiss && (
            <Button
              variant="outline"
              className="size-11 min-h-11 border-white/30 bg-black/70 p-0 text-white hover:bg-black/85"
              aria-label="Tắt lớp 3D trên camera"
              title="Tắt lớp 3D trên camera"
              onClick={onDismiss}
            >
              <X size={16} aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
      <div className="relative flex min-h-0 items-center justify-center">
        {viewerActive && (
          <model-viewer
            key={`${src}:${attempt}`}
            ref={viewerRef}
            src={modelSource(src, attempt)}
            alt={isFallback ? 'Mô hình 3D cúp thay thế' : `Mô hình 3D môn ${name}`}
            {...AR_VIEWER_ATTRIBUTES}
            scale={`${scaleFactor} ${scaleFactor} ${scaleFactor}`}
            field-of-view={currentScale.fov}
            min-field-of-view="16deg"
            max-field-of-view="50deg"
            auto-rotate={spinning}
            rotation-per-second="20deg"
            interaction-prompt="none"
            shadow-intensity="0"
            loading="eager"
            className={`block h-full w-4/5 max-w-md ${phase === 'ready' ? 'camera-model-enter' : 'opacity-0'}`}
            style={{ backgroundColor: 'transparent', touchAction: 'pan-y' }}
          >
            <span slot="ar-button" hidden />
            <span slot="progress-bar" hidden />
          </model-viewer>
        )}
        {(phase === 'library' || phase === 'model') && (
          <p role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-white drop-shadow-lg">
            <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />
            {phase === 'library' ? 'Đang chuẩn bị mô hình 3D…' : `Đang tải mô hình 3D… ${progress}%`}
          </p>
        )}
        {phase === 'error' && (
          <div role="alert" className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-black/75 px-4 py-3 text-center text-xs text-white">
            <p>Chưa tải được mô hình 3D.</p>
            <Button onClick={retry}><RotateCcw size={15} aria-hidden="true" />Thử lại</Button>
          </div>
        )}
      </div>

      <div className="flex flex-col items-center gap-1">
        {phase === 'ready' && (
          <div className="flex items-center gap-1 rounded-full border border-white/20 bg-black/70 px-2 py-1 text-xs text-white backdrop-blur" role="group" aria-label="Thu phóng mô hình 3D">
            {SCALE_STEPS.map((step, idx) => (
              <button
                key={step.label}
                type="button"
                aria-pressed={scaleIndex === idx}
                onClick={() => setScaleIndex(idx)}
                className={`min-h-11 min-w-11 rounded-full px-2.5 py-0.5 font-medium tabular-nums transition-colors ${scaleIndex === idx ? 'bg-primary text-primary-foreground' : 'text-white/80 hover:bg-white/15'}`}
              >
                {step.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex w-full items-center justify-center gap-1 [&>button]:min-w-0 [&>button]:flex-1 [&>button]:gap-1 [&>button]:px-1 [&>button]:py-1 max-sm:[&>button]:flex-col">
          <Button
            className="min-h-11 px-2 text-xs shadow-lg sm:text-sm"
            disabled={phase !== 'ready'}
            onClick={() => { if (viewerRef.current) onNativeAr(viewerRef.current) }}
          >
            <Smartphone size={16} aria-hidden="true" />AR thật
          </Button>
          {onOpenGame && hasInteractiveGame(label) && (
            <Button
              variant="outline"
              className="min-h-11 border-white/30 bg-black/70 px-2 text-xs text-white shadow-lg hover:bg-black/85 sm:text-sm"
              disabled={phase !== 'ready'}
              onClick={onOpenGame}
            >
              <Gamepad2 size={16} aria-hidden="true" />Mini-game
            </Button>
          )}
          <Button
            variant="outline"
            className="min-h-11 border-white/30 bg-black/70 px-2 text-xs text-white shadow-lg hover:bg-black/85"
            disabled={phase !== 'ready' || capturing}
            aria-label="Chụp ảnh AR"
            onClick={() => void captureArSnapshot()}
          >
            <Camera size={16} aria-hidden="true" />Chụp ảnh
          </Button>
        </div>
      </div>
    </div>
  )
}
