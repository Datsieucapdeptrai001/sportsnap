import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import type { ModelViewerElement } from '@google/model-viewer'
import { Camera, ScanLine, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { scanFrames, type ScanResult } from '../lib/api'
import { CAMERA_CONSTRAINTS, cameraErrorMessage, captureFrames, checkCameraSupport, getCropOverlay, type CameraCaptureMode } from '../lib/camera'
import { Button } from './ui/button'
import { Skeleton } from './ui/skeleton'
import { createCameraArHandoff, getArAvailability, getCameraOverlayAsset, resolvePredictionForAr, releaseCameraForAr, type CameraArPhase } from '../lib/ar'
import { sports3d } from '../lib/sports3d'
import { CameraArOverlay } from './camera-ar-overlay'
import { SportArDialog } from './sport-ar-button'

export interface CameraScannerHandle {
  openAr: (tab?: 'model' | 'interactive') => void
  rescan: () => void
}

type CameraState =
  | { status: 'starting' | 'ready' | 'sending' | 'ar-paused' }
  | { status: 'capturing'; count: number }
  | { status: 'error'; message: string }

export function CameraScanner({ onResult, result: prediction, confirmedLabel, autoOverlay, onDismiss, onReset, activeModelId = null, ref }: {
  confirmedLabel: string | null
  onResult: (result: ScanResult, frames: Blob[]) => void
  result: ScanResult | null
  autoOverlay: boolean
  onDismiss: () => void
  onReset: () => void
  activeModelId?: string | null
  ref?: Ref<CameraScannerHandle>
}) {
  const result = useMemo(() => {
    const resolved = resolvePredictionForAr(prediction, confirmedLabel)
    return prediction && resolved ? { ...prediction, label: resolved.label, is_uncertain: resolved.is_uncertain } : null
  }, [prediction, confirmedLabel])
  const guideId = useId()
  const previewRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const requestRef = useRef<AbortController | null>(null)
  const busyRef = useRef(false)
  const stopForArRef = useRef<(() => void) | null>(null)
  const arHandoffRef = useRef<ReturnType<typeof createCameraArHandoff> | null>(null)
  const returnFocusRef = useRef<HTMLButtonElement>(null)
  const nativeArRef = useRef<AbortController | null>(null)
  const scanFnRef = useRef<() => Promise<void>>(async () => {})
  const [arPhase, setArPhase] = useState<CameraArPhase>('camera')
  const [dialogTab, setDialogTab] = useState<'model' | 'interactive'>('interactive')
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<CameraState>({ status: 'starting' })
  const [scanError, setScanError] = useState<string | null>(null)
  const [overlay, setOverlay] = useState<ReturnType<typeof getCropOverlay>>(null)
  const [captureMode, setCaptureMode] = useState<CameraCaptureMode>('full')

  useImperativeHandle(ref, () => ({
    openAr: (tab = 'interactive') => {
      if (result && getArAvailability(result.label, result.is_uncertain, sports3d).enabled) {
        setDialogTab(tab)
        arHandoffRef.current?.begin()
      }
    },
    rescan: () => {
      setScanError(null)
      void scanFnRef.current()
    },
  }), [result])

  useEffect(() => {
    const video = videoRef.current
    const preview = previewRef.current
    if (!video || !preview) return
    const updateOverlay = () => {
      const { width, height } = preview.getBoundingClientRect()
      setOverlay(getCropOverlay(video.videoWidth, video.videoHeight, width, height))
    }
    const observer = new ResizeObserver(updateOverlay)
    observer.observe(preview)
    video.addEventListener('loadedmetadata', updateOverlay)
    // Video resize fires when intrinsic dimensions change, including rotation.
    video.addEventListener('resize', updateOverlay)
    return () => {
      observer.disconnect()
      video.removeEventListener('loadedmetadata', updateOverlay)
      video.removeEventListener('resize', updateOverlay)
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current
    let disposed = false
    let failed = false
    let stream: MediaStream | undefined
    const stop = () => {
      stream?.getVideoTracks().forEach((track) => track.removeEventListener('ended', interrupted))
      releaseCameraForAr(video, stream)
      stream = undefined
    }
    const fail = (message: string) => {
      if (disposed || failed) return
      failed = true
      window.clearTimeout(startTimeout)
      requestRef.current?.abort()
      stop()
      setState({ status: 'error', message })
      toast.error(message)
    }
    const interrupted = () => fail('Camera đã ngắt kết nối. Vui lòng mở lại camera hoặc chọn ảnh từ thư viện.')
    const videoError = () => fail('Không thể hiển thị hình ảnh từ camera. Vui lòng mở lại camera hoặc chọn ảnh từ thư viện.')
    const startTimeout = window.setTimeout(() => fail('Mở camera quá lâu. Camera có thể vẫn đang được trình xem AR sử dụng. Hãy đóng AR rồi bấm Quay lại camera.'), 15_000)
    stopForArRef.current = () => {
      failed = true
      window.clearTimeout(startTimeout)
      requestRef.current?.abort()
      stop()
    }
    async function start() {
      try {
        checkCameraSupport()
      } catch (error) {
        fail(error instanceof Error ? error.message : cameraErrorMessage(error))
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS)
        if (disposed || failed) { stop(); return }
        if (!video) { stop(); return }
        stream.getVideoTracks().forEach((track) => track.addEventListener('ended', interrupted))
        video.srcObject = stream
        await video.play()
        if (!disposed && !failed) {
          window.clearTimeout(startTimeout)
          setState({ status: 'ready' })
        }
      } catch (error) {
        fail(cameraErrorMessage(error))
      }
    }
    video?.addEventListener('error', videoError)
    void start()
    return () => {
      disposed = true
      window.clearTimeout(startTimeout)
      stopForArRef.current = null
      requestRef.current?.abort()
      video?.removeEventListener('error', videoError)
      stream?.getVideoTracks().forEach((track) => track.removeEventListener('ended', interrupted))
      stop()
      if (video) video.srcObject = null
    }
  }, [attempt])

  useEffect(() => {
    const handoff = createCameraArHandoff({
      stopCamera: () => {
        stopForArRef.current?.()
        setState({ status: 'ar-paused' })
      },
      resumeCamera: () => {
        setState({ status: 'starting' })
        setAttempt((current) => current + 1)
      },
      isVisible: () => !document.hidden,
      onChange: setArPhase,
      log: import.meta.env.DEV ? (step) => console.info('[SportSnap AR]', step) : undefined,
    })
    arHandoffRef.current = handoff
    const visibility = () => handoff.visibilityChanged(document.hidden)
    const focus = () => handoff.focused()
    const blur = () => handoff.blurred()
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('focus', focus)
    window.addEventListener('blur', blur)
    return () => {
      handoff.dispose()
      arHandoffRef.current = null
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('focus', focus)
      window.removeEventListener('blur', blur)
    }
  }, [])

  // Native AR (Scene Viewer / WebXR / Quick Look) launched straight from the overlay
  // viewer: the camera is released first and restarted when the user comes back.
  function resumeAfterNativeAr() {
    if (!nativeArRef.current) return
    nativeArRef.current.abort()
    nativeArRef.current = null
    setState({ status: 'starting' })
    setAttempt((current) => current + 1)
  }

  function openNativeAr(viewer: ModelViewerElement) {
    if (!window.isSecureContext || !viewer.canActivateAR) {
      // No native AR here (desktop, plain http): fall back to the shared 3D/AR dialog on the 3D Model tab.
      setDialogTab('model')
      arHandoffRef.current?.begin()
      return
    }
    if (nativeArRef.current) return
    const controller = new AbortController()
    nativeArRef.current = controller
    stopForArRef.current?.()
    let started = false
    const onStatus = (event: Event) => {
      const status = (event as CustomEvent<{ status?: string }>).detail?.status
      if (status === 'session-started') started = true
      if (status === 'failed' || (status === 'not-presenting' && started)) {
        viewer.removeEventListener('ar-status', onStatus)
        if (status === 'failed') toast.error('Chưa mở được AR. Kiểm tra quyền camera rồi thử lại.')
        resumeAfterNativeAr()
      }
    }
    viewer.addEventListener('ar-status', onStatus, { signal: controller.signal })
    const onReturn = () => { if (!document.hidden && !started) resumeAfterNativeAr() }
    window.addEventListener('focus', onReturn, { signal: controller.signal })
    window.addEventListener('pageshow', onReturn, { signal: controller.signal })
    // Must stay inside the click gesture for Scene Viewer and Quick Look.
    void viewer.activateAR().catch(() => {
      if (controller.signal.aborted) return
      viewer.removeEventListener('ar-status', onStatus)
      toast.error('Không thể mở AR trên thiết bị này.')
      resumeAfterNativeAr()
    })
  }

  useEffect(() => {
    // Scene Viewer and Quick Look leave the page; restart the camera on return.
    const onVisible = () => { if (!document.hidden) resumeAfterNativeAr() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      nativeArRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    // Passive effects run after React has removed the previous viewer and cleaned it up.
    if (arPhase === 'releasing') arHandoffRef.current?.overlayRemoved()
    else if (arPhase === 'restoring') arHandoffRef.current?.dialogRemoved()
  }, [arPhase])

  useEffect(() => {
    // Discard in-flight frames if the user switches classifiers mid-scan.
    return () => { requestRef.current?.abort() }
  }, [activeModelId])

  async function scan() {
    if (busyRef.current || state.status !== 'ready' || arPhase !== 'camera' || !videoRef.current) return
    busyRef.current = true
    onReset()
    setScanError(null)
    const controller = new AbortController()
    requestRef.current = controller
    setState({ status: 'capturing', count: 0 })
    try {
      const frames = await captureFrames(videoRef.current, controller.signal, (count) => {
        if (!controller.signal.aborted) setState({ status: 'capturing', count })
      }, captureMode)
      controller.signal.throwIfAborted()
      setState({ status: 'sending' })
      const result = await scanFrames(frames, controller.signal, activeModelId)
      if (!controller.signal.aborted) {
        setState({ status: 'ready' })
        onResult(result, frames)
      }
    } catch (error) {
      if (controller.signal.aborted) return
      const message = error instanceof Error ? error.message : 'Chưa thể quét khung hình. Vui lòng thử lại.'
      setState({ status: 'ready' })
      toast.error(message)
      setScanError(message)
    } finally {
      if (controller.signal.aborted) {
        setState((current) => current.status === 'sending' || current.status === 'capturing' ? { status: 'ready' } : current)
      }
      busyRef.current = false
    }
  }
  useEffect(() => {
    scanFnRef.current = scan
  })

  const scanning = state.status === 'capturing' || state.status === 'sending'
  const arAsset = getCameraOverlayAsset(result, autoOverlay && arPhase === 'camera' && state.status === 'ready' && !scanning, sports3d)
  const dialogAvailability = result ? getArAvailability(result.label, result.is_uncertain, sports3d) : null
  const statusText = state.status === 'capturing' ? `Đang quét: ${state.count}/4…`
    : state.status === 'sending' ? 'Đang nhận diện khung hình…'
      : state.status === 'starting' ? 'Đang mở camera…'
        : state.status === 'ar-paused' ? 'Camera đã nhường cho trình xem AR.' : 'Camera đã sẵn sàng'

  return (
    <div>
      <div ref={previewRef} className={`relative aspect-[4/3] max-h-[50svh] w-full overflow-hidden rounded-3xl bg-black ${arAsset ? 'min-h-[22rem]' : 'min-h-60'}`}>
        <video
          ref={videoRef} playsInline muted autoPlay aria-label="Camera trực tiếp"
          aria-describedby={state.status !== 'error' ? guideId : undefined}
          className="h-full w-full object-contain object-center"
          onCanPlay={() => setState((current) => current.status === 'starting' ? { status: 'ready' } : current)}
        />
        {state.status === 'starting' && !arAsset && <Skeleton className="absolute inset-0 h-full w-full" />}
        {captureMode === 'square' && overlay && !arAsset && state.status !== 'starting' && state.status !== 'error' && (
          <div
            aria-hidden="true"
            className="court-box pointer-events-none absolute"
            style={{
              left: overlay.left, top: overlay.top, width: overlay.size, height: overlay.size,
              boxShadow: '0 0 0 100vmax rgb(0 0 0 / 0.38)',
            }}
          />
        )}
        {arAsset && result && <CameraArOverlay key={`${result.label}:${result.confidence}`} label={result.label}
          confidence={prediction?.label === result.label ? result.confidence : undefined} asset={arAsset} cameraReady={state.status === 'ready'}
          videoRef={videoRef}
          onNativeAr={openNativeAr}
          onOpenGame={() => {
            setDialogTab('interactive')
            arHandoffRef.current?.begin()
          }}
          onDismiss={onDismiss}
          onRescan={() => void scan()} />}
        {state.status === 'error' && !arAsset && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card/95 px-6 text-center">
            <TriangleAlert className="shrink-0 text-destructive" aria-hidden="true" />
            <p className="text-sm leading-relaxed">{state.message}</p>
          </div>
        )}
      </div>
      {state.status === 'error' && arAsset && <p role="alert" className="mt-3 text-sm text-destructive">{state.message}</p>}
      {arPhase === 'releasing' && <p role="status" className="mt-3 text-sm text-muted-foreground">Đang nhả camera và mở trình xem AR…</p>}
      {state.status !== 'error' && <>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <p id={guideId} className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {captureMode === 'full'
              ? 'Giữ toàn cảnh môn thể thao trong khung hình (khớp lúc huấn luyện). Tránh quay lại màn hình máy tính.'
              : 'Đưa vật thể vào giữa khung vuông, chiếm phần lớn khung hình. Tránh quay lại màn hình.'}
          </p>
          <div className="inline-flex shrink-0 rounded-xl border border-border bg-muted/40 p-0.5 text-xs" role="group" aria-label="Chế độ khung chụp camera">
            <button
              type="button"
              aria-pressed={captureMode === 'full'}
              disabled={scanning}
              onClick={() => setCaptureMode('full')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${captureMode === 'full' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Toàn khung
            </button>
            <button
              type="button"
              aria-pressed={captureMode === 'square'}
              disabled={scanning}
              onClick={() => setCaptureMode('square')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${captureMode === 'square' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Cắt vuông
            </button>
          </div>
        </div>
        <div className="mt-1.5 text-sm font-medium" role="status" aria-live="polite">
          {statusText}
          {state.status === 'capturing' && (
            <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((frame) => <span key={frame} className={`h-1.5 rounded-full transition-colors duration-150 ${frame <= state.count ? 'bg-primary' : 'bg-muted'}`} />)}
            </div>
          )}
        </div>
      </>}
      {state.status === 'ar-paused' || arPhase !== 'camera' ? (
        <Button ref={returnFocusRef} className="mt-3 w-full" variant="outline" onClick={() => arHandoffRef.current?.close()}>
          <Camera size={18} aria-hidden="true" />Quay lại camera
        </Button>
      ) : state.status === 'error' ? (
        <Button ref={returnFocusRef} className="mt-3 w-full" variant="outline" onClick={() => {
          setScanError(null)
          setState({ status: 'starting' })
          setAttempt((current) => current + 1)
        }}><Camera size={18} aria-hidden="true" />{result ? 'Quay lại camera' : 'Thử mở lại camera'}</Button>
      ) : (
        <Button ref={returnFocusRef} className="mt-3 min-h-12 w-full text-base font-semibold" disabled={state.status !== 'ready'} onClick={() => { setScanError(null); void scan() }}>
          <ScanLine size={18} aria-hidden="true" />{scanning ? statusText : 'Quét đa khung hình'}
        </Button>
      )}
      {scanError && <p role="alert" className="mt-2.5 text-sm text-destructive">{scanError}</p>}
      <p className="mt-2 text-center text-xs text-muted-foreground">Giữ máy yên trong lúc chụp 4 khung hình liên tiếp.</p>
      {arPhase === 'dialog' && result && dialogAvailability?.enabled && <SportArDialog
        label={result.label} predictedLabel={prediction?.label} confidence={result.confidence} top3={result.top3} asset={dialogAvailability.asset}
        initialTab={dialogTab}
        returnFocusRef={returnFocusRef} onClose={() => arHandoffRef.current?.close()}
        onArReturn={() => arHandoffRef.current?.close()} />}
    </div>
  )
}
