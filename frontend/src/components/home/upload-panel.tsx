import { useRef, useState, type DragEvent } from 'react'
import { Crop, ImagePlus, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react'
import { HARD_SAMPLE_PHOTO, SAMPLE_PHOTOS, type SamplePhoto } from '../../lib/samples'
import { cn } from '../../lib/utils'

export function UploadPanel({
  previewUrl,
  previewName,
  busy,
  activeSampleId,
  gradcamOverlayBase64 = null,
  gradcamOpacity = 100,
  gradcamLoading = false,
  onFile,
  onBatchFiles,
  onSample,
  onCrop,
}: {
  previewUrl: string | null
  previewName: string | null
  busy: boolean
  activeSampleId: string | null
  gradcamOverlayBase64?: string | null
  gradcamOpacity?: number
  gradcamLoading?: boolean
  onFile: (file: File) => void
  onBatchFiles?: (files: File[]) => void
  onSample: (sample: SamplePhoto) => void
  onCrop?: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [failedPreviewUrl, setFailedPreviewUrl] = useState<string | null>(null)
  const previewBroken = Boolean(previewUrl && failedPreviewUrl === previewUrl)

  function pick() {
    if (!busy) inputRef.current?.click()
  }

  function handleSelectedList(list: File[]) {
    if (!list.length) return
    const isZip = list.length === 1 && list[0].name.toLowerCase().endsWith('.zip')
    if ((list.length > 1 || isZip) && onBatchFiles) {
      onBatchFiles(list)
      return
    }
    onFile(list[0])
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    if (busy) return
    handleSelectedList(Array.from(event.dataTransfer.files ?? []))
  }

  return (
    <section aria-labelledby="upload-title">
      <h2 id="upload-title" className="sr-only">Chọn ảnh</h2>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,.zip,application/zip"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const list = Array.from(event.target.files ?? [])
          event.target.value = ''
          handleSelectedList(list)
        }}
      />
      <div className="relative">
        <div
          role="button"
          tabIndex={busy ? -1 : 0}
          aria-disabled={busy}
          aria-label={previewUrl ? 'Chọn ảnh khác' : 'Chọn hoặc kéo thả ảnh vào đây'}
          onClick={pick}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              pick()
            }
          }}
          onDragOver={(event) => {
            event.preventDefault()
            if (!busy) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'group relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-3xl border-2 border-dashed transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-background',
            previewUrl && !previewBroken ? 'border-transparent bg-card' : 'border-border bg-card/40',
            !busy && 'cursor-pointer hover:border-primary/60',
            dragging && 'border-primary bg-primary/10',
            busy && 'cursor-progress',
          )}
        >
          {previewUrl && !previewBroken ? (
            <>
              <img
                src={previewUrl}
                alt={previewName ? `Ảnh đang nhận diện: ${previewName}` : 'Ảnh đang nhận diện'}
                onError={() => setFailedPreviewUrl(previewUrl)}
                className="size-full object-contain"
              />
              {gradcamOverlayBase64 && (
                <img
                  src={`data:image/png;base64,${gradcamOverlayBase64}`}
                  alt="Bản đồ nhiệt Grad-CAM"
                  style={{ opacity: gradcamOpacity / 100 }}
                  className="pointer-events-none absolute inset-0 size-full object-contain"
                />
              )}
              {gradcamLoading && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 bg-black/45 text-sm font-medium text-white backdrop-blur-xs">
                  <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />
                  Đang tạo bản đồ Grad-CAM…
                </div>
              )}
              {busy && (
                <div className="photo-finish" aria-hidden="true">
                  <span className="photo-finish__line" />
                </div>
              )}
            </>
          ) : (
            <div className="pointer-events-none flex max-w-xs flex-col items-center px-6 text-center">
              <span className={cn('mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary transition-transform duration-200', dragging && 'scale-110')}>
                <ImagePlus size={28} strokeWidth={1.6} aria-hidden="true" />
              </span>
              <p className="text-base font-semibold text-foreground">{dragging ? 'Thả ảnh vào đây' : 'Kéo thả ảnh vào đây'}</p>
              <p className="mt-1.5 text-sm text-muted-foreground">hoặc bấm để chọn ảnh JPG, PNG, WebP (thả nhiều ảnh / tệp ZIP để phân loại hàng loạt).</p>
            </div>
          )}
        </div>

        {previewUrl && !previewBroken && !busy && (
          <div className="absolute right-3 bottom-3 z-10 flex items-center gap-1.5">
            {onCrop && (
              <button
                type="button"
                onClick={onCrop}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-slate-950/85 px-3.5 py-2 text-xs font-medium text-slate-100 shadow-sm backdrop-blur transition-colors hover:bg-slate-950"
              >
                <Crop size={14} aria-hidden="true" />Cắt khung
              </button>
            )}
            <button
              type="button"
              onClick={pick}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-slate-950/85 px-3.5 py-2 text-xs font-medium text-slate-100 shadow-sm backdrop-blur transition-colors hover:bg-slate-950"
            >
              <RefreshCw size={14} aria-hidden="true" />Đổi ảnh
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 space-y-2.5">
        <p id="samples-title" className="text-xs font-medium text-muted-foreground">
          {previewUrl && !previewBroken ? 'Hoặc thử nhanh 6 ảnh mẫu:' : 'Chưa có ảnh? Bấm 1 lần vào 6 ảnh mẫu để chạy ngay:'}
        </p>
        <ul aria-labelledby="samples-title" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {SAMPLE_PHOTOS.map((sample) => (
            <li key={sample.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSample(sample)}
                aria-pressed={activeSampleId === sample.id}
                title={sample.credit}
                className={cn(
                  'group block w-full overflow-hidden rounded-xl border-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                  activeSampleId === sample.id ? 'border-primary' : 'border-border/60 enabled:hover:border-primary/60',
                )}
              >
                <img src={sample.src} alt="" loading="eager" decoding="sync" className="aspect-square w-full object-cover" />
                <span className="block truncate bg-card px-1.5 py-1.5 text-xs font-semibold text-foreground">{sample.caption}</span>
              </button>
            </li>
          ))}
        </ul>

        <button
          type="button"
          data-sample-hard="true"
          disabled={busy}
          onClick={() => onSample(HARD_SAMPLE_PHOTO)}
          aria-pressed={activeSampleId === HARD_SAMPLE_PHOTO.id}
          title={HARD_SAMPLE_PHOTO.credit}
          className={cn(
            'flex min-h-11 w-full items-center gap-3 rounded-xl border-2 px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
            activeSampleId === HARD_SAMPLE_PHOTO.id
              ? 'border-warning bg-warning-surface'
              : 'border-warning-line/70 bg-warning-surface/50 hover:border-warning',
          )}
        >
          <img src={HARD_SAMPLE_PHOTO.src} alt="" loading="eager" decoding="sync" className="size-10 shrink-0 rounded-lg object-cover" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-bold text-warning">
              <TriangleAlert size={14} className="shrink-0" aria-hidden="true" />
              Thử ảnh khó (AI chưa chắc dưới 60%)
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              Kiểm chứng ca độ tin cậy thấp để hiệu chỉnh nhãn đúng
            </p>
          </div>
        </button>
      </div>
    </section>
  )
}
