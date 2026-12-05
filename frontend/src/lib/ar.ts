import { sportModelAsset } from './sport-models.ts'

export interface ArAsset { glb: string; usdz?: string }

export const AR_VIEWER_ATTRIBUTES = {
  ar: true,
  'ar-modes': 'webxr scene-viewer quick-look',
  'ar-placement': 'floor',
  'ar-scale': 'auto',
  'camera-controls': true,
  'shadow-intensity': '1',
  'environment-image': 'neutral',
  loading: 'lazy',
} as const

export type CameraArPhase = 'camera' | 'releasing' | 'dialog' | 'restoring'
export const CAMERA_AR_RELEASE_MS = 400

export function releaseCameraForAr(
  video: Pick<HTMLVideoElement, 'pause' | 'srcObject'> | null,
  stream?: MediaStream,
): void {
  // A cancelled getUserMedia request may resolve after a replacement stream.
  // Stop that stale stream without detaching the replacement from the video.
  const ownsVideo = video && (!video.srcObject || video.srcObject === stream)
  if (ownsVideo) video.pause()
  stream?.getTracks().forEach((track) => track.stop())
  if (ownsVideo) video.srcObject = null
}

// React acknowledges each viewer's removal after its DOM and effect cleanup.
// Only open a dialog after that acknowledgement and the camera release delay.
export function createCameraArHandoff(options: {
  stopCamera: () => void
  resumeCamera: () => void
  isVisible: () => boolean
  onChange: (phase: CameraArPhase) => void
  log?: (step: string) => void
}) {
  let phase: CameraArPhase = 'camera'
  let timeout: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  let leftPage = false
  let settled = false
  const clear = () => { clearTimeout(timeout); timeout = undefined }
  const change = (next: CameraArPhase) => { phase = next; options.onChange(next) }
  const settle = () => {
    if (disposed || !settled || !options.isVisible()) return
    if (phase === 'releasing') {
      settled = false
      leftPage = false
      options.log?.('open shared AR dialog')
      change('dialog')
    } else if (phase === 'restoring') {
      settled = false
      options.log?.('resume camera')
      change('camera')
      options.resumeCamera()
    }
  }
  const close = () => {
    if (disposed || phase === 'camera' || phase === 'restoring') return
    clear()
    settled = false
    leftPage = false
    change('restoring')
  }
  const returned = () => {
    if (disposed || !options.isVisible()) return
    if (phase === 'dialog' && leftPage) close()
    else settle()
  }
  return {
    begin(): void {
      if (disposed || phase !== 'camera') return
      options.stopCamera()
      options.log?.('stop camera: tracks stopped, video paused, srcObject cleared')
      settled = false
      change('releasing')
    },
    overlayRemoved(): void {
      if (disposed || phase !== 'releasing' || timeout !== undefined || settled) return
      options.log?.('unmount overlay model-viewer')
      timeout = setTimeout(() => { timeout = undefined; settled = true; settle() }, CAMERA_AR_RELEASE_MS)
    },
    dialogRemoved(): void {
      if (disposed || phase !== 'restoring' || timeout !== undefined || settled) return
      options.log?.('unmount shared AR dialog')
      timeout = setTimeout(() => { timeout = undefined; settled = true; settle() }, CAMERA_AR_RELEASE_MS)
    },
    visibilityChanged(hidden: boolean): void {
      if (disposed) return
      if (hidden && phase === 'dialog') leftPage = true
      else if (!hidden) returned()
    },
    blurred(): void { if (!disposed && phase === 'dialog') leftPage = true },
    focused: returned,
    close,
    dispose(): void { disposed = true; clear() },
  }
}

export function getCameraOverlayAsset(
  result: { label: string; is_uncertain: boolean } | null,
  enabled: boolean,
  assets: Readonly<Partial<Record<string, ArAsset>>>,
): ArAsset | null {
  if (!enabled || !result) return null
  const availability = getArAvailability(result.label, result.is_uncertain, assets)
  return availability.enabled ? availability.asset : null
}

const AUTO_OPEN_AR_KEY = 'sportsnap.auto-open-ar'

export function readAutoOpenArPreference(storage?: Pick<Storage, 'getItem'>): boolean {
  try {
    return (storage ?? globalThis.localStorage)?.getItem(AUTO_OPEN_AR_KEY) !== 'false'
  } catch {
    return true
  }
}

export function saveAutoOpenArPreference(enabled: boolean, storage?: Pick<Storage, 'setItem'>): void {
  try {
    (storage ?? globalThis.localStorage)?.setItem(AUTO_OPEN_AR_KEY, String(enabled))
  } catch {
    // Keep the in-memory choice when storage is unavailable or blocked.
  }
}

export type ArAvailability =
  | { enabled: true; asset: ArAsset; message: '' }
  | { enabled: false; message: string }

export const UNCERTAIN_AR_MESSAGE =
  'Kết quả chưa chắc chắn. Hãy chọn môn trong 3 gợi ý hoặc chụp lại trước khi mở 3D & AR.'

export const OUT_OF_SCOPE_LABEL = '__out_of_scope__'

export const OUT_OF_SCOPE_AR_MESSAGE =
  'Ảnh đã được đánh dấu không thuộc 20 môn thể thao hỗ trợ nên mô hình 3D & AR đang tạm khóa.'

export interface ResolvedPrediction {
  label: string
  is_uncertain: boolean
  needsConfirmation: boolean
  confirmedByUser: boolean
  outOfScope?: boolean
}

export interface SportSuggestion {
  label: string
  confidence: number
}

/**
 * Returns true when overriding a high-confidence AI prediction (>= 85%) to a sport
 * outside Top-3 should trigger an explicit inline confirmation / preview option.
 */
export function shouldWarnHighConfidenceOverride(
  predictedLabel: string | undefined,
  predictedConfidence: number | undefined,
  top3: ReadonlyArray<{ label: string }> | undefined,
  nextLabel: string,
): boolean {
  if (!predictedLabel || typeof predictedConfidence !== 'number') return false
  if (predictedConfidence < 0.85) return false
  if (nextLabel === predictedLabel) return false
  const inTop3 = (top3 ?? []).some((item) => item.label === nextLabel)
  return !inTop3
}

/**
 * Resolves the effective sport label and uncertainty state for 3D/AR gating.
 * An uncertain or out-of-scope prediction stays gated until a valid sport is selected.
 */
export function resolvePredictionForAr(
  result: { label: string; is_uncertain: boolean } | null,
  confirmedLabel: string | null,
): ResolvedPrediction | null {
  if (!result) return null
  const confirmed = confirmedLabel?.trim() || null
  if (confirmed === OUT_OF_SCOPE_LABEL) {
    return {
      label: result.label,
      is_uncertain: true,
      needsConfirmation: false,
      confirmedByUser: false,
      outOfScope: true,
    }
  }
  if (confirmed) {
    return {
      label: confirmed,
      is_uncertain: false,
      needsConfirmation: false,
      confirmedByUser: true,
    }
  }
  return {
    label: result.label,
    is_uncertain: result.is_uncertain,
    needsConfirmation: result.is_uncertain,
    confirmedByUser: false,
  }
}

/** Up to 3 deduplicated suggestions from top3 (falling back to top-1 if empty). */
export function topSportSuggestions(result: {
  label: string
  confidence?: number
  top3?: ReadonlyArray<SportSuggestion>
}): SportSuggestion[] {
  const seen = new Set<string>()
  const out: SportSuggestion[] = []
  for (const item of result.top3 ?? []) {
    if (!item?.label || seen.has(item.label)) continue
    seen.add(item.label)
    out.push({ label: item.label, confidence: item.confidence })
    if (out.length === 3) break
  }
  if (out.length === 0 && result.label) {
    out.push({ label: result.label, confidence: result.confidence ?? 0 })
  }
  return out
}

// Enable AR only for certain (or user-confirmed) predictions; a missing GLB is
// still handled at load time by the trophy/podium fallback chain.
export function getArAvailability(
  label: string,
  isUncertain: boolean,
  assets: Readonly<Partial<Record<string, ArAsset>>>,
): ArAvailability {
  if (isUncertain) {
    return { enabled: false, message: UNCERTAIN_AR_MESSAGE }
  }
  return { enabled: true, asset: sportModelAsset(label, assets), message: '' }
}

export function modelLoadProgress(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(1, Math.max(0, value)) * 100)
    : 0
}

export function modelSource(glb: string, retryToken: number): string {
  // model-viewer caches failed GLB loads too; a new URL forces a real retry.
  return retryToken > 0 ? `${glb}?ar-retry=${retryToken}` : glb
}

// Retry a failed import, and share successful/in-flight loads across dialogs.
export function createViewerLoader(importViewer: () => Promise<unknown>): () => Promise<void> {
  let pending: Promise<void> | undefined
  return () => {
    pending ??= Promise.resolve().then(importViewer).then(() => undefined).catch((error: unknown) => {
      pending = undefined
      throw error
    })
    return pending
  }
}
