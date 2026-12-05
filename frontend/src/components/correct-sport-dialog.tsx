import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Ban, Check, Eye, Search, X } from 'lucide-react'
import { shouldWarnHighConfidenceOverride } from '../lib/ar'
import { SPORT_MODEL_FILES } from '../lib/sport-models'
import { sportNameVi } from '../lib/sport-names'
import { cn } from '../lib/utils'

const DEFAULT_CLASSES = Object.keys(SPORT_MODEL_FILES)

function formatPct(value: number): string {
  return `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim()
}

export function CorrectSportDialog({
  open,
  onOpenChange,
  currentLabel,
  classes = DEFAULT_CLASSES,
  subtitle = 'Cập nhật ngay mô hình 3D, luật môn và ghi nhận phản hồi để cải thiện AI.',
  predictedLabel,
  predictedConfidence,
  top3,
  onPreviewSport,
  onMarkNotSport,
  notSportLabel = 'Ảnh không thuộc 20 môn thể thao',
  onSelect,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentLabel: string
  classes?: readonly string[]
  subtitle?: string
  predictedLabel?: string
  predictedConfidence?: number
  top3?: ReadonlyArray<{ label: string; confidence: number }>
  onPreviewSport?: (previewLabel: string) => void
  onMarkNotSport?: () => void
  notSportLabel?: string
  onSelect: (newLabel: string) => void
}) {
  const [search, setSearch] = useState('')
  const [pendingOverride, setPendingOverride] = useState<string | null>(null)

  function closeDialog() {
    setSearch('')
    setPendingOverride(null)
    onOpenChange(false)
  }

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setSearch('')
        setPendingOverride(null)
        onOpenChange(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onOpenChange])

  const sportsList = useMemo(() => {
    const activeClasses = classes.length > 0 ? classes : DEFAULT_CLASSES
    return activeClasses.map((id) => {
      const displayId = id === 'canoe slamon' ? 'canoe slalom' : id
      const viName = sportNameVi(id)
      return {
        id,
        displayId,
        viName,
        searchText: normalizeSearch(`${id} ${displayId} ${viName}`),
      }
    })
  }, [classes])

  const topRankMap = useMemo(() => {
    const map = new Map<string, { rank: number; confidence: number }>()
    top3?.forEach((entry, index) => {
      if (!map.has(entry.label)) {
        map.set(entry.label, { rank: index + 1, confidence: entry.confidence })
      }
    })
    return map
  }, [top3])

  const filtered = useMemo(() => {
    const q = normalizeSearch(search)
    if (!q) return sportsList
    return sportsList.filter((s) => s.searchText.includes(q))
  }, [search, sportsList])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="correct-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm"
      onClick={closeDialog}
    >
      <div
        className="relative w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2 id="correct-dialog-title" className="text-lg font-semibold tracking-tight">
              Chọn môn thể thao đúng
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={closeDialog}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        {pendingOverride ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <div className="space-y-1.5">
                  <p className="font-semibold text-foreground">
                    Xác nhận đổi từ {predictedLabel ? sportNameVi(predictedLabel) : 'dự đoán AI'} sang {sportNameVi(pendingOverride)}?
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    AI đang nhận diện ảnh này là{' '}
                    <strong className="text-foreground">
                      {predictedLabel ? sportNameVi(predictedLabel) : ''}
                      {predictedConfidence !== undefined ? ` (${formatPct(predictedConfidence)})` : ''}
                    </strong>
                    . &ldquo;{sportNameVi(pendingOverride)}&rdquo; nằm ngoài Top 3 dự đoán của mô hình.
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Nếu bạn chỉ muốn xem mô hình 3D hoặc chơi thử AR môn {sportNameVi(pendingOverride)}, hãy chọn Xem thử để không làm sai nhãn của bức ảnh.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {onPreviewSport && (
                <button
                  type="button"
                  onClick={() => {
                    onPreviewSport(pendingOverride)
                    closeDialog()
                  }}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Eye size={16} aria-hidden="true" />
                  Chỉ xem thử 3D &amp; AR môn {sportNameVi(pendingOverride)}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onSelect(pendingOverride)
                  closeDialog()
                }}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-amber-500/45 bg-amber-500/12 px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-amber-500/20"
              >
                <Check size={16} aria-hidden="true" />
                Vẫn sửa nhãn ảnh thành {sportNameVi(pendingOverride)}
              </button>
              <button
                type="button"
                onClick={() => setPendingOverride(null)}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                Quay lại danh sách
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="relative mt-3">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm kiếm môn thể thao (tiếng Việt hoặc tiếng Anh)..."
                className="w-full rounded-xl border border-border bg-muted/40 py-2 pl-9 pr-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                autoFocus
              />
            </div>

            <div className="mt-4 max-h-72 overflow-y-auto space-y-1 pr-1">
              {filtered.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Không tìm thấy môn phù hợp với từ khóa &ldquo;{search}&rdquo;.
                </p>
              ) : (
                filtered.map((item) => {
                  const selected = item.id === currentLabel
                  const rankInfo = topRankMap.get(item.id)
                  const isPredicted = Boolean(predictedLabel && item.id === predictedLabel)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (shouldWarnHighConfidenceOverride(predictedLabel, predictedConfidence, top3, item.id)) {
                          setPendingOverride(item.id)
                          return
                        }
                        onSelect(item.id)
                        closeDialog()
                      }}
                      className={cn(
                        'flex w-full min-h-11 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors',
                        selected
                          ? 'bg-primary/10 font-semibold text-primary'
                          : 'hover:bg-muted text-foreground',
                      )}
                    >
                      <div className="min-w-0">
                        <span>{item.viName}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isPredicted ? (
                          <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-medium text-primary tabular-nums">
                            Dự đoán AI{predictedConfidence !== undefined ? ` · ${formatPct(predictedConfidence)}` : ''}
                          </span>
                        ) : rankInfo && rankInfo.rank <= 3 ? (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                            Top {rankInfo.rank} · {formatPct(rankInfo.confidence)}
                          </span>
                        ) : null}
                        {selected && <Check size={16} className="text-primary shrink-0" />}
                      </div>
                    </button>
                  )
                })
              )}
            </div>

            {onMarkNotSport && (
              <div className="mt-3 border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => {
                    onMarkNotSport()
                    closeDialog()
                  }}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                >
                  <Ban size={14} aria-hidden="true" />
                  {notSportLabel}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
