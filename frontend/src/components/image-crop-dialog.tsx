import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Crop, RotateCcw, X, ZoomIn } from 'lucide-react'
import { Button } from './ui/button'

const CROP_VIEW_PX = 340
const EXPORT_SIZE_PX = 640

function clampOffset(
  x: number,
  y: number,
  imgW: number,
  imgH: number,
  zoom: number,
  viewSize: number,
): { x: number; y: number } {
  const baseScale = Math.max(viewSize / imgW, viewSize / imgH)
  const drawnW = imgW * baseScale * zoom
  const drawnH = imgH * baseScale * zoom
  const maxX = Math.max(0, (drawnW - viewSize) / 2)
  const maxY = Math.max(0, (drawnH - viewSize) / 2)
  return {
    x: Math.max(-maxX, Math.min(maxX, x)),
    y: Math.max(-maxY, Math.min(maxY, y)),
  }
}

export function ImageCropDialog({
  file,
  onClose,
  onApply,
}: {
  file: File
  onClose: () => void
  onApply: (croppedFile: File) => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)
  const titleId = useId()
  const zoomId = useId()

  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [zoom, setZoom] = useState(1.2)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    const prevOverflow = document.body.style.overflow
    dialog?.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog?.close()
      document.body.style.overflow = prevOverflow
    }
  }, [])

  useEffect(() => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      imgRef.current = img
      setImgSize({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 })
      setOffset({ x: 0, y: 0 })
      setLoadFailed(false)
    }
    img.onerror = () => {
      imgRef.current = null
      setLoadFailed(true)
    }
    img.src = url
    return () => {
      URL.revokeObjectURL(url)
      imgRef.current = null
    }
  }, [file])

  useEffect(() => {
    const canvas = canvasRef.current
    const img = imgRef.current
    if (!canvas || !img || !imgSize) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = CROP_VIEW_PX * dpr
    canvas.height = CROP_VIEW_PX * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, CROP_VIEW_PX, CROP_VIEW_PX)

    const clamped = clampOffset(offset.x, offset.y, imgSize.w, imgSize.h, zoom, CROP_VIEW_PX)
    const baseScale = Math.max(CROP_VIEW_PX / imgSize.w, CROP_VIEW_PX / imgSize.h)
    const drawW = imgSize.w * baseScale * zoom
    const drawH = imgSize.h * baseScale * zoom
    const dx = (CROP_VIEW_PX - drawW) / 2 + clamped.x
    const dy = (CROP_VIEW_PX - drawH) / 2 + clamped.y

    ctx.drawImage(img, dx, dy, drawW, drawH)

    // Subtle rule-of-thirds crop guide lines
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const frac of [1 / 3, 2 / 3]) {
      const pos = Math.round(CROP_VIEW_PX * frac) + 0.5
      ctx.moveTo(pos, 0); ctx.lineTo(pos, CROP_VIEW_PX)
      ctx.moveTo(0, pos); ctx.lineTo(CROP_VIEW_PX, pos)
    }
    ctx.stroke()
  }, [imgSize, zoom, offset])

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!imgSize) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      origX: offset.x,
      origY: offset.y,
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const drag = dragRef.current
    if (!drag || !imgSize) return
    const rect = event.currentTarget.getBoundingClientRect()
    const scaleRatio = rect.width > 0 ? CROP_VIEW_PX / rect.width : 1
    const nextX = drag.origX + (event.clientX - drag.startX) * scaleRatio
    const nextY = drag.origY + (event.clientY - drag.startY) * scaleRatio
    setOffset(clampOffset(nextX, nextY, imgSize.w, imgSize.h, zoom, CROP_VIEW_PX))
  }

  function handlePointerUp() {
    dragRef.current = null
  }

  function handleZoomChange(nextZoom: number) {
    setZoom(nextZoom)
    if (imgSize) {
      setOffset((prev) => clampOffset(prev.x, prev.y, imgSize.w, imgSize.h, nextZoom, CROP_VIEW_PX))
    }
  }

  function handleApply() {
    const img = imgRef.current
    if (!img || !imgSize || exporting) return
    setExporting(true)
    const out = document.createElement('canvas')
    out.width = EXPORT_SIZE_PX
    out.height = EXPORT_SIZE_PX
    const ctx = out.getContext('2d')
    if (!ctx) {
      setExporting(false)
      return
    }
    const clamped = clampOffset(offset.x, offset.y, imgSize.w, imgSize.h, zoom, CROP_VIEW_PX)
    const ratio = EXPORT_SIZE_PX / CROP_VIEW_PX
    const baseScale = Math.max(EXPORT_SIZE_PX / imgSize.w, EXPORT_SIZE_PX / imgSize.h)
    const drawW = imgSize.w * baseScale * zoom
    const drawH = imgSize.h * baseScale * zoom
    const dx = (EXPORT_SIZE_PX - drawW) / 2 + clamped.x * ratio
    const dy = (EXPORT_SIZE_PX - drawH) / 2 + clamped.y * ratio

    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, EXPORT_SIZE_PX, EXPORT_SIZE_PX)
    ctx.drawImage(img, dx, dy, drawW, drawH)

    out.toBlob((blob) => {
      setExporting(false)
      if (!blob) return
      const stem = file.name.replace(/\.[^.]+$/, '') || 'photo'
      const cropped = new File([blob], `${stem}-crop.jpg`, { type: 'image/jpeg' })
      onApply(cropped)
    }, 'image/jpeg', 0.92)
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="fixed inset-0 m-auto max-h-[95svh] w-[calc(100%_-_1rem)] max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-2xl backdrop:bg-black/75 sm:p-5"
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id={titleId} className="flex items-center gap-2 text-lg font-semibold">
            <Crop size={18} className="text-primary" aria-hidden="true" />
            Cắt khung ảnh
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Kéo ảnh để đặt vận động viên hoặc dụng cụ vào giữa khung.
          </p>
        </div>
        <Button autoFocus variant="outline" className="size-10 shrink-0 p-0" aria-label="Đóng hộp thoại cắt ảnh" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </Button>
      </div>

      <div className="mt-4 flex justify-center">
        {loadFailed ? (
          <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive-surface px-4 py-8 text-center text-sm text-destructive">
            Không thể đọc tệp ảnh này để cắt.
          </p>
        ) : (
          <div className="relative aspect-square w-full max-w-[340px] overflow-hidden rounded-2xl border-2 border-primary/60 bg-slate-950 shadow-inner">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              aria-label="Khung cắt ảnh vuông — kéo để di chuyển vùng ảnh"
              className="size-full cursor-grab touch-none active:cursor-grabbing"
            />
          </div>
        )}
      </div>

      <div className="mt-4 space-y-2">
        <label htmlFor={zoomId} className="flex items-center justify-between text-xs font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ZoomIn size={14} aria-hidden="true" />Thu phóng
          </span>
          <span className="tabular-nums text-foreground">{zoom.toFixed(1).replace('.', ',')}×</span>
        </label>
        <input
          id={zoomId}
          type="range"
          min="1"
          max="3"
          step="0.05"
          value={zoom}
          disabled={!imgSize}
          onChange={(event) => handleZoomChange(Number(event.target.value))}
          className="min-h-10 w-full accent-[var(--primary)]"
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          disabled={!imgSize}
          onClick={() => { setZoom(1); setOffset({ x: 0, y: 0 }) }}
          className="min-h-10 px-3 text-xs"
        >
          <RotateCcw size={14} aria-hidden="true" />Đặt lại
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose} className="min-h-10 px-3 text-xs">
            Hủy
          </Button>
          <Button disabled={!imgSize || exporting} onClick={handleApply} className="min-h-10 px-4 text-xs">
            <Crop size={14} aria-hidden="true" />
            {exporting ? 'Đang cắt…' : 'Áp dụng & nhận diện lại'}
          </Button>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
