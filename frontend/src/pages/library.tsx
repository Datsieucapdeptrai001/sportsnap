import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  BookOpen,
  CheckCircle2,
  CopyCheck,
  Database,
  Focus,
  FolderUp,
  ImageOff,
  ImagePlus,
  LoaderCircle,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Progress } from '../components/ui/progress'
import { SelectField } from '../components/ui/select-field'
import { sportNameVi } from '../lib/sport-names'
import { getSportRule, SPORT_RULES } from '../lib/sport-rules'
import {
  decideLibraryDedupGroup,
  explainImage,
  getLibraryDedupGroups,
  getLibraryJob,
  getLibraryStats,
  ingestLibraryFiles,
  ingestLibraryFolder,
  pruneMissingLibraryImages,
  runLibraryDedup,
  searchLibrary,
  searchSimilarByFile,
  searchSimilarById,
  type DedupGroup,
  type DedupSummary,
  type Explanation,
  type LibraryJob,
  type LibrarySearchItem,
  type LibraryStats,
} from '../lib/api'
import { cn } from '../lib/utils'

const CLIP_MIN_SIMILARITY = 0.235

function formatPct(value: number): string {
  return `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`
}

function formatDec(value: number, digits = 2): string {
  return value.toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

function LibraryThumb({ src, alt, className }: { src: string; alt: string; className: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <span className={cn('flex flex-col items-center justify-center gap-1 bg-muted/60 p-2 text-center text-[11px] text-muted-foreground', className)}>
        <ImageOff size={18} aria-hidden="true" />
        <span>Thiếu ảnh</span>
      </span>
    )
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} className={className} />
}

const EXAMPLE_QUERIES = [
  'bắn cung',
  'vận động viên bơi lội',
  'bóng đá trên sân cỏ',
  'đua xe công thức 1',
  'úp rổ bóng rổ',
]

interface LibraryLightboxItem {
  image_id?: number
  file_url?: string
  thumb_url: string
  label: string
  prob: number | null
  status: string
}

export function LibraryPage({
  active,
  isDevMode = false,
  onOpenRuleDrawer,
}: {
  active: boolean
  isDevMode?: boolean
  onOpenRuleDrawer?: (label: string) => void
}) {
  const [subTab, setSubTab] = useState<'search' | 'dedup'>('search')
  const [stats, setStats] = useState<LibraryStats | null>(null)
  const [folder, setFolder] = useState('datasets/anh-ngoai')
  const [pruning, setPruning] = useState(false)
  const [activeJob, setActiveJob] = useState<LibraryJob | null>(null)
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const similarInputRef = useRef<HTMLInputElement>(null)

  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [searchTrigger, setSearchTrigger] = useState(0)
  const [filterLabel, setFilterLabel] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [manualSearching, setManualSearching] = useState(false)
  const [resolvedSearchKey, setResolvedSearchKey] = useState('')
  const [items, setItems] = useState<LibrarySearchItem[]>([])
  const [totalItems, setTotalItems] = useState(0)
  const [expandedQuery, setExpandedQuery] = useState('')
  const [showLowSimilarity, setShowLowSimilarity] = useState(false)

  const [lightboxItem, setCurrentImage] = useState<LibraryLightboxItem | null>(null)
  const [camOpen, setCamOpen] = useState(false)
  const [camLoading, setCamLoading] = useState(false)
  const [camError, setCamError] = useState('')
  const [camResult, setCamResult] = useState<Explanation | null>(null)
  const [camOpacity, setCamOpacity] = useState(100)
  const camAbortRef = useRef<AbortController | null>(null)

  const [dedupRunning, setDedupRunning] = useState(false)
  const [dedupSummary, setDedupSummary] = useState<DedupSummary | null>(null)
  const [dupGroups, setDupGroups] = useState<DedupGroup[]>([])

  const searchRequestKey = JSON.stringify([debouncedQuery, filterLabel, filterStatus, searchTrigger])
  const searching = manualSearching || (active && subTab === 'search' && resolvedSearchKey !== searchRequestKey)

  useEffect(() => () => camAbortRef.current?.abort(), [])

  const setLightboxItem = useCallback((item: LibraryLightboxItem | null) => {
    camAbortRef.current?.abort()
    setCurrentImage(item)
    setCamOpen(false)
    setCamLoading(false)
    setCamError('')
    setCamResult(null)
    setCamOpacity(100)
  }, [])

  useEffect(() => {
    if (!lightboxItem) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setLightboxItem(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightboxItem, setLightboxItem])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query)
      setShowLowSimilarity(false)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [query])

  const refreshStats = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = await getLibraryStats(signal)
      if (!signal?.aborted) setStats(next)
    } catch {
      // Initial stats can wait
    }
  }, [])

  const runSearch = useCallback(async (overrideQuery?: string) => {
    setManualSearching(true)
    try {
      const qVal = overrideQuery !== undefined ? overrideQuery : query
      const res = await searchLibrary({
        q: qVal,
        label: filterLabel || undefined,
        status: filterStatus || undefined,
        limit: 100,
      })
      setItems(res.items)
      setTotalItems(res.total)
      setExpandedQuery(res.expanded_query)
      setShowLowSimilarity(false)
      setDebouncedQuery(qVal)
      setResolvedSearchKey(JSON.stringify([qVal, filterLabel, filterStatus, searchTrigger]))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Tìm kiếm thất bại.')
    } finally {
      setManualSearching(false)
    }
  }, [filterLabel, filterStatus, query, searchTrigger])

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    getLibraryStats(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setStats(next)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [active])

  useEffect(() => {
    if (!active || subTab !== 'search') return
    const controller = new AbortController()
    const key = searchRequestKey
    searchLibrary(
      {
        q: debouncedQuery,
        label: filterLabel || undefined,
        status: filterStatus || undefined,
        limit: 100,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return
        setItems(res.items)
        setTotalItems(res.total)
        setExpandedQuery(res.expanded_query)
        setResolvedSearchKey(key)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setResolvedSearchKey(key)
        toast.error(error instanceof Error ? error.message : 'Tìm kiếm thất bại.')
      })
    return () => controller.abort()
  }, [active, subTab, debouncedQuery, filterLabel, filterStatus, searchRequestKey])

  useEffect(() => {
    if (!active || subTab !== 'dedup') return
    const controller = new AbortController()
    getLibraryDedupGroups(controller.signal)
      .then((res) => { if (!controller.signal.aborted) setDupGroups(res.groups) })
      .catch((error) => {
        if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : 'Không tải được nhóm trùng.')
      })
    return () => controller.abort()
  }, [active, subTab])

  useEffect(() => {
    if (!activeJob || activeJob.state === 'done' || activeJob.state === 'error') return
    const timer = window.setInterval(async () => {
      try {
        const next = await getLibraryJob(activeJob.id)
        setActiveJob(next)
        if (next.state === 'done') {
          toast.success(next.message ?? 'Đã hoàn tất tác vụ!')
          void refreshStats()
          if (subTab === 'search') setSearchTrigger((v) => v + 1)
        } else if (next.state === 'error') {
          toast.error(next.error ?? next.message ?? 'Tác vụ thất bại.')
        }
      } catch {
        // Retry next tick
      }
    }, 800)
    return () => window.clearInterval(timer)
  }, [activeJob, refreshStats, subTab])

  async function handleIngestFolder(event: FormEvent) {
    event.preventDefault()
    if (!folder.trim()) return
    try {
      const { job_id } = await ingestLibraryFolder(folder.trim())
      setActiveJob({ id: job_id, type: 'ingest', state: 'queued', progress: 0, message: 'Đang chuẩn bị nạp ảnh...', error: null })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể nạp thư mục.')
    }
  }

  async function handleUploadIngest(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!selected.length) return
    try {
      const { job_id } = await ingestLibraryFiles(selected)
      setActiveJob({ id: job_id, type: 'ingest', state: 'queued', progress: 0, message: `Đang nạp ${selected.length} ảnh...`, error: null })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tải ảnh lên.')
    }
  }

  async function handleSimilarByFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0]
    event.target.value = ''
    if (!selected) return
    setManualSearching(true)
    try {
      const res = await searchSimilarByFile(selected)
      setItems(res.items)
      setTotalItems(res.items.length)
      setExpandedQuery('Ảnh giống ảnh bạn tải lên')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tìm ảnh tương tự.')
    } finally {
      setManualSearching(false)
    }
  }

  async function handleRunDedup() {
    setDedupRunning(true)
    try {
      const summary = await runLibraryDedup()
      setDedupSummary(summary)
      setDupGroups((await getLibraryDedupGroups()).groups)
      await refreshStats()
      toast.success(`Tìm thấy ${summary.num_groups} nhóm trùng (giảm ${formatPct(summary.reduction_rate)} ảnh).`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Lỗi quét ảnh trùng.')
    } finally {
      setDedupRunning(false)
    }
  }

  async function handlePruneMissing() {
    setPruning(true)
    try {
      const res = await pruneMissingLibraryImages()
      if (res.pruned > 0) {
        toast.success(`Đã dọn ${res.pruned} bản ghi ảnh thiếu tệp khỏi thư viện.`)
        void refreshStats()
        if (subTab === 'search') setSearchTrigger((v) => v + 1)
      } else {
        toast.info('Tất cả ảnh trong thư viện đều còn tệp hợp lệ.')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể dọn ảnh thiếu lúc này.')
    } finally {
      setPruning(false)
    }
  }

  async function handleToggleDetailGradcam() {
    if (!lightboxItem) return
    if (camOpen) {
      camAbortRef.current?.abort()
      setCamOpen(false)
      return
    }
    setCamOpen(true)
    if (camResult) return

    camAbortRef.current?.abort()
    const controller = new AbortController()
    camAbortRef.current = controller
    setCamLoading(true)
    setCamError('')
    try {
      const imgResp = await fetch(lightboxItem.file_url ?? lightboxItem.thumb_url, {
        signal: controller.signal,
      })
      if (!imgResp.ok) throw new Error('Không tải được ảnh gốc để phân tích Grad-CAM.')
      const blob = await imgResp.blob()
      const explained = await explainImage(blob, controller.signal)
      if (!controller.signal.aborted) {
        setCamResult(explained)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setCamError(error instanceof Error ? error.message : 'Chưa thể tạo bản đồ Grad-CAM cho ảnh này.')
      }
    } finally {
      if (!controller.signal.aborted) {
        setCamLoading(false)
      }
    }
  }

  const hasTextSearch = Boolean(debouncedQuery.trim())
  const hasActiveFilters = Boolean(hasTextSearch || filterLabel || filterStatus || expandedQuery)
  const isDefaultBrowse = !hasTextSearch && !expandedQuery
  const filteredSearchItems = hasTextSearch && !showLowSimilarity
    ? items.filter((item) => item.similarity === null || item.similarity >= CLIP_MIN_SIMILARITY)
    : items
  const visibleItems = isDefaultBrowse
    ? [...filteredSearchItems].sort((a, b) => {
        const aProb = a.calibrated_prob ?? a.top1_prob
        const bProb = b.calibrated_prob ?? b.top1_prob
        const aConf = aProb >= 0.6 ? 1 : 0
        const bConf = bProb >= 0.6 ? 1 : 0
        if (aConf !== bConf) return bConf - aConf
        return bProb - aProb
      })
    : filteredSearchItems
  const hiddenLowCount = hasTextSearch && !showLowSimilarity ? items.length - filteredSearchItems.length : 0
  const officialLabelSet = new Set(SPORT_RULES.map((rule) => rule.key))
  const byLabelCounts = stats?.by_label ?? {}
  const filterLabelOptions = [
    { value: '', label: 'Mọi môn' },
    ...SPORT_RULES
      .map((rule) => ({
        value: rule.key,
        label: `${rule.name} (${byLabelCounts[rule.key] ?? 0})`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi')),
  ]
  const HeadingTag = active ? 'h1' : 'p'

  function resetAllFilters() {
    setQuery('')
    setDebouncedQuery('')
    setFilterLabel('')
    setFilterStatus('')
    setExpandedQuery('')
    setShowLowSimilarity(false)
    setSearchTrigger((v) => v + 1)
  }

  return (
    <>
      <Card className="hud-panel rounded-2xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <HeadingTag className="flex items-center gap-2 font-display text-xl font-bold tracking-tight sm:text-2xl">
            <Database size={19} className="text-primary" aria-hidden="true" />Kho ảnh thể thao
          </HeadingTag>
          <dl className="flex flex-wrap gap-1.5 text-xs">
            {[
              { label: 'Ảnh hiện có', value: stats?.total_images ?? 0, tip: 'Số ảnh hợp lệ đang lưu trong kho' },
              { label: 'Vector đã lập chỉ mục', value: stats?.index_size ?? 0, tip: 'Tổng số đặc trưng ảnh đang lưu' },
              { label: 'Nhóm trùng', value: stats?.total_dup_groups ?? 0, tip: 'Số nhóm ảnh giống nhau đã quét' },
            ].map((stat) => (
              <div key={stat.label} title={stat.tip} className="flex items-baseline gap-1.5 rounded-full border border-border/70 bg-background/40 px-2.5 py-1">
                <dt className="text-muted-foreground">{stat.label}</dt>
                <dd className="font-semibold tabular-nums">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="mt-3 flex flex-col gap-2 border-t border-border/60 pt-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Chức năng kho ảnh">
            {([
              { id: 'search', icon: Search, label: 'Tìm kiếm & Lọc ảnh' },
              { id: 'dedup', icon: CopyCheck, label: 'Lọc trùng & chọn ảnh đẹp' },
            ] as const).map(({ id, icon: Icon, label }) => (
              <Button
                key={id}
                role="tab"
                aria-selected={subTab === id}
                variant={subTab === id ? 'default' : 'outline'}
                className={cn('min-h-9 px-3 py-1 text-xs', subTab === id && 'text-primary-foreground')}
                onClick={() => setSubTab(id)}
              >
                <Icon size={15} aria-hidden="true" />{label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
            <input
              ref={uploadInputRef}
              type="file"
              multiple
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => void handleUploadIngest(e)}
            />
            <Button type="button" variant="outline" className="min-h-9 shrink-0 px-3 py-1 text-xs" onClick={() => uploadInputRef.current?.click()}>
              <Upload size={15} aria-hidden="true" />Nạp ảnh vào kho
            </Button>
          </div>
        </div>

        {isDevMode && (
          <div className="mt-2.5 flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/30 p-2.5 sm:flex-row sm:items-center">
            <form onSubmit={(e) => void handleIngestFolder(e)} className="flex min-w-0 flex-1 gap-1.5">
              <input
                type="text"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                aria-label="Đường dẫn thư mục ảnh trên máy chủ"
                placeholder="Thư mục ảnh trên máy chủ (vd: datasets/anh-ngoai)"
                className="min-h-9 min-w-0 flex-1 rounded-lg border border-border bg-background/90 px-3 text-xs"
              />
              <Button type="submit" className="min-h-9 shrink-0 px-3 py-1 text-xs" disabled={activeJob?.state === 'running'}>
                <FolderUp size={15} aria-hidden="true" />Nạp thư mục
              </Button>
            </form>
            <Button
              type="button"
              variant="outline"
              disabled={pruning}
              onClick={() => void handlePruneMissing()}
              className="min-h-9 shrink-0 px-3 py-1 text-xs"
              title="Xóa các bản ghi ảnh trong cơ sở dữ liệu mà tệp gốc không còn tồn tại"
            >
              {pruning ? <LoaderCircle size={14} className="motion-safe:animate-spin" aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
              Dọn ảnh thiếu
            </Button>
          </div>
        )}

        {activeJob && (
          <div className="mt-2 rounded-lg border border-border bg-background/50 px-3 py-2">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium">{activeJob.message ?? activeJob.state}</span>
              <span className="tabular-nums">{Math.round(activeJob.progress * 100)}%</span>
            </div>
            <Progress value={activeJob.progress * 100} label="Tiến trình thư viện" />
          </div>
        )}
      </Card>

      {subTab === 'search' && (
        <div className="mt-4 space-y-4">
          <Card className="p-3 sm:p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void runSearch()
              }}
              className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto]"
            >
              <div className="relative min-w-0">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Tìm ảnh bằng mô tả"
                  placeholder="Tìm kiếm ảnh theo môn hoặc mô tả (vd: bắn cung, bơi lội, sân cỏ…)"
                  className="h-11 w-full min-w-0 rounded-lg border border-border bg-background/80 pr-9 pl-3 text-sm"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('')
                      setDebouncedQuery('')
                      setExpandedQuery('')
                      setShowLowSimilarity(false)
                    }}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute top-1/2 right-1.5 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
              <SelectField
                value={filterLabel}
                onChange={setFilterLabel}
                ariaLabel="Lọc theo môn thể thao"
                options={filterLabelOptions}
                className="h-11 min-w-40 text-xs"
                menuClassName="min-w-56"
              />
              <SelectField
                value={filterStatus}
                onChange={setFilterStatus}
                ariaLabel="Lọc theo trạng thái"
                options={[
                  { value: '', label: 'Mọi trạng thái' },
                  { value: 'auto', label: 'AI chắc chắn' },
                  { value: 'review', label: 'Cần xác nhận' },
                  { value: 'unknown', label: 'Chưa rõ môn' },
                ]}
                className="h-11 min-w-36 text-xs"
                menuClassName="min-w-44"
              />
              <Button type="submit" className="h-11" disabled={searching}>
                {searching ? <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}
                Tìm
              </Button>
              <input
                ref={similarInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => void handleSimilarByFile(e)}
              />
              <Button type="button" variant="outline" className="h-11" onClick={() => similarInputRef.current?.click()}>
                <ImagePlus size={16} aria-hidden="true" />Tìm bằng ảnh
              </Button>
            </form>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Gợi ý:</span>
              {EXAMPLE_QUERIES.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setQuery(sample)
                    void runSearch(sample)
                  }}
                  className="rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs hover:bg-muted"
                >
                  {sample}
                </button>
              ))}
              {(expandedQuery || hasActiveFilters) && (
                <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                  <span>{visibleItems.length} / {totalItems} ảnh{expandedQuery ? ' · ' : ''}{expandedQuery && <span className="text-foreground">{expandedQuery}</span>}</span>
                  {hasActiveFilters && (
                    <button type="button" onClick={resetAllFilters} className="font-medium text-primary hover:underline">
                      Đặt lại
                    </button>
                  )}
                </span>
              )}
            </div>
          </Card>

          {visibleItems.length === 0 ? (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              {(stats?.total_images ?? 0) === 0 ? (
                <div className="space-y-3">
                  <p>Kho ảnh hiện đang trống. Hãy tải ảnh thể thao của bạn lên để bắt đầu xây dựng kho ảnh.</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button type="button" onClick={() => uploadInputRef.current?.click()}>
                      <Upload size={15} aria-hidden="true" />Nạp ảnh vào kho
                    </Button>
                  </div>
                </div>
              ) : hiddenLowCount > 0 ? (
                <div className="space-y-3">
                  <p className="font-medium text-foreground">
                    Không tìm thấy ảnh khớp rõ ràng với &ldquo;{debouncedQuery}&rdquo;.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Có {hiddenLowCount} ảnh có độ khớp rất thấp (dưới {formatPct(CLIP_MIN_SIMILARITY)}) đã được ẩn để tránh nhiễu.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button type="button" variant="outline" onClick={resetAllFilters}>
                      <X size={15} aria-hidden="true" />Xóa tìm kiếm
                    </Button>
                    <Button type="button" variant="ghost" className="text-xs" onClick={() => setShowLowSimilarity(true)}>
                      Vẫn xem {hiddenLowCount} kết quả khớp thấp
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="font-medium text-foreground">Không có ảnh nào khớp với bộ lọc hiện tại.</p>
                  <Button type="button" variant="outline" onClick={resetAllFilters}>
                    <RotateCcw size={15} aria-hidden="true" />Đặt lại bộ lọc
                  </Button>
                </div>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {visibleItems.map((item) => {
                const prob = item.calibrated_prob ?? item.top1_prob
                const isLowConf = prob < 0.6
                const isLegacyLabel = isDevMode && item.status !== 'unknown' && !officialLabelSet.has(item.label)
                const hasRule = Boolean(onOpenRuleDrawer && getSportRule(item.label))
                return (
                  <Card
                    key={item.image_id}
                    data-library-card="true"
                    data-image-id={item.image_id}
                    className="flex flex-col overflow-hidden rounded-2xl p-0"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxItem({
                          image_id: item.image_id,
                          file_url: item.file_url,
                          thumb_url: item.thumb_url,
                          label: item.label,
                          prob,
                          status: item.status,
                        })
                      }
                      aria-label={`Xem chi tiết ảnh ${sportNameVi(item.label)}`}
                      className="group relative aspect-[4/3] w-full overflow-hidden bg-muted/40 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                    >
                      <LibraryThumb src={item.thumb_url} alt={`Ảnh ${sportNameVi(item.label)}`} className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
                      {item.status === 'review' && item.label_source !== 'human' && (
                        <span className="absolute top-2 left-2 rounded-full bg-amber-400/95 px-2 py-0.5 text-[10px] font-semibold text-slate-950 shadow-xs">
                          Cần xác nhận
                        </span>
                      )}
                      {isLegacyLabel && (
                        <span className="absolute bottom-2 left-2 rounded-full bg-slate-950/80 px-2 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur-xs">
                          Nhãn cũ
                        </span>
                      )}
                      {item.similarity !== null && (
                        <span className="absolute top-2 right-2 rounded-full bg-slate-950/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 tabular-nums backdrop-blur-xs">
                          Khớp {formatPct(Math.max(0, item.similarity))}
                        </span>
                      )}
                    </button>
                    <div className="flex flex-1 flex-col gap-2 p-2.5">
                      <div className="flex items-baseline justify-between gap-1.5 text-xs sm:text-sm">
                        <span className="min-w-0 truncate font-semibold text-foreground">
                          {sportNameVi(item.label)}
                        </span>
                        {item.label_source === 'human' ? (
                          <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            Đã xác nhận
                          </span>
                        ) : (
                          <span className={cn('shrink-0 text-[11px] font-semibold tabular-nums', isLowConf ? 'text-warning' : 'text-primary')}>
                            {formatPct(prob)}
                          </span>
                        )}
                      </div>
                      <div className="mt-auto flex items-center gap-1">
                        <Button
                          variant="outline"
                          className="h-8 min-h-0 min-w-0 flex-1 gap-1 px-2 py-0 text-[11px]"
                          title="Tìm các ảnh tương tự trong kho"
                          onClick={() => {
                            setManualSearching(true)
                            void searchSimilarById(item.image_id)
                              .then((res) => {
                                setItems(res.items)
                                setTotalItems(res.items.length)
                                setExpandedQuery('Ảnh giống ảnh đã chọn')
                                setShowLowSimilarity(true)
                              })
                              .finally(() => setManualSearching(false))
                          }}
                        >
                          <Sparkles size={12} className="shrink-0" aria-hidden="true" />
                          <span>Ảnh giống</span>
                        </Button>
                        {hasRule && onOpenRuleDrawer && (
                          <Button
                            variant="outline"
                            className="size-8 min-h-0 shrink-0 p-0 text-primary hover:bg-primary-soft"
                            title={`Xem luật nhanh môn ${sportNameVi(item.label)}`}
                            aria-label={`Xem luật môn ${sportNameVi(item.label)}`}
                            onClick={() => onOpenRuleDrawer(item.label)}
                          >
                            <BookOpen size={14} aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'dedup' && (
        <div className="mt-4 space-y-4">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Phát hiện ảnh trùng &amp; chọn ảnh đẹp nhất</h2>
                <p className="text-xs text-muted-foreground">
                  Gom các ảnh gần giống nhau và gợi ý ảnh nét, đủ sáng nhất để giữ lại.
                </p>
              </div>
              <Button disabled={dedupRunning} onClick={() => void handleRunDedup()}>
                {dedupRunning ? <LoaderCircle size={16} className="motion-safe:animate-spin" /> : <CopyCheck size={16} />}
                Quét ảnh trùng
              </Button>
            </div>
            {dedupSummary && (
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs sm:grid-cols-4">
                <div>Tổng ảnh: <strong>{dedupSummary.total_images}</strong></div>
                <div>Số nhóm trùng: <strong>{dedupSummary.num_groups}</strong></div>
                <div>Ảnh nên lưu trữ bớt: <strong>{dedupSummary.archived_candidates}</strong></div>
                <div>Tỷ lệ giảm: <strong className="text-primary">{formatPct(dedupSummary.reduction_rate)}</strong></div>
              </div>
            )}
          </Card>

          {dupGroups.length === 0 ? (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              Chưa phát hiện nhóm ảnh trùng nào (hoặc hãy bấm <strong>Quét ảnh trùng</strong> sau khi nạp ảnh).
            </Card>
          ) : (
            dupGroups.map((group) => (
              <Card key={group.group_id} className="p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Nhóm trùng #{group.group_id} ({group.members.length} ảnh)</h3>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void decideLibraryDedupGroup(group.group_id, { keep_all: true }).then((updated) =>
                        setDupGroups((prev) => prev.map((g) => (g.group_id === updated.group_id ? updated : g))),
                      )
                    }
                  >
                    Giữ tất cả
                  </Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {group.members.map((m) => (
                    <div
                      key={m.image_id}
                      className={cn(
                        'rounded-xl border p-2.5 text-xs',
                        m.is_best ? 'border-emerald-400/60 bg-emerald-500/10' : 'border-border bg-background/40',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxItem({
                            image_id: m.image_id,
                            thumb_url: m.thumb_url,
                            label: m.label,
                            prob: m.confidence,
                            status: 'unknown',
                          })
                        }
                        aria-label="Phóng to ảnh trong nhóm trùng"
                        className="group relative block aspect-square w-full overflow-hidden rounded-lg bg-muted/40 text-left"
                      >
                        <LibraryThumb src={m.thumb_url} alt="Ảnh trong nhóm trùng" className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
                        {m.is_best && (
                          <span className="absolute top-2 left-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-semibold text-slate-950">
                            Ảnh đẹp nhất
                          </span>
                        )}
                      </button>
                      <p className="mt-2 text-muted-foreground tabular-nums">
                        Tổng: <strong>{formatDec(m.score_total)}</strong> · Nét: {formatDec(m.score_sharpness)} · Sáng: {formatDec(m.score_exposure)}
                      </p>
                      <Button
                        variant={m.user_decision === 'keep' ? 'default' : 'outline'}
                        className="mt-2 min-h-8 w-full py-1 text-xs"
                        onClick={() =>
                          void decideLibraryDedupGroup(group.group_id, { best_image_id: m.image_id }).then((updated) =>
                            setDupGroups((prev) => prev.map((g) => (g.group_id === updated.group_id ? updated : g))),
                          )
                        }
                      >
                        <CheckCircle2 size={13} aria-hidden="true" />
                        {m.user_decision === 'keep' ? 'Đang chọn giữ' : 'Chọn giữ ảnh này'}
                      </Button>
                    </div>
                  ))}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chi tiết ảnh ${sportNameVi(lightboxItem.label)}`}
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold text-foreground">{sportNameVi(lightboxItem.label)}</h2>
                {lightboxItem.prob !== null && (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Độ tin cậy: {formatPct(lightboxItem.prob)}
                  </p>
                )}
              </div>
              <Button variant="outline" className="size-10 shrink-0 p-0" aria-label="Đóng xem ảnh" onClick={() => setLightboxItem(null)}>
                <X size={18} aria-hidden="true" />
              </Button>
            </div>
            <div className="bg-muted/30 p-3">
              <div className="relative mx-auto flex max-h-[55svh] w-full items-center justify-center overflow-hidden rounded-xl bg-black/5">
                <img
                  src={lightboxItem.file_url ?? lightboxItem.thumb_url}
                  alt={`Ảnh ${sportNameVi(lightboxItem.label)}`}
                  className="max-h-[55svh] w-full rounded-xl object-contain"
                />
                {camOpen && camResult && (
                  <img
                    src={`data:image/png;base64,${camResult.overlay_png_base64}`}
                    alt={`Grad-CAM cho ${sportNameVi(lightboxItem.label)}`}
                    style={{ opacity: camOpacity / 100 }}
                    className="pointer-events-none absolute inset-0 mx-auto max-h-[55svh] w-full rounded-xl object-contain"
                  />
                )}
                {camOpen && camLoading && (
                  <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/45 text-sm font-medium text-white backdrop-blur-xs">
                    <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />
                    Đang tạo bản đồ Grad-CAM…
                  </div>
                )}
              </div>
              {camOpen && camError && (
                <p role="alert" className="mt-2 text-center text-xs text-destructive">{camError}</p>
              )}
              {camOpen && camResult && (
                <div className="mt-3 space-y-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-primary">Vùng đỏ là nơi AI chú ý</span>
                    <span className="text-muted-foreground tabular-nums">
                      Dự đoán: {sportNameVi(camResult.label)} ({formatPct(camResult.confidence)})
                    </span>
                  </div>
                  <label className="flex items-center justify-between gap-3 text-muted-foreground">
                    <span>Độ đậm lớp phủ</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={camOpacity}
                      onChange={(e) => setCamOpacity(Number(e.target.value))}
                      className="h-2 w-40 accent-[var(--primary)]"
                    />
                  </label>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-3">
              <Button
                type="button"
                variant={camOpen ? 'default' : 'outline'}
                className="min-h-10 text-xs font-semibold"
                onClick={() => void handleToggleDetailGradcam()}
              >
                <Focus size={15} aria-hidden="true" />
                {camOpen ? 'Tắt Grad-CAM' : 'Grad-CAM · Vùng AI chú ý'}
              </Button>
              {onOpenRuleDrawer && getSportRule(lightboxItem.label) && (
                <Button
                  variant="outline"
                  className="min-h-10 text-xs text-primary"
                  onClick={() => {
                    const sport = lightboxItem.label
                    setLightboxItem(null)
                    onOpenRuleDrawer(sport)
                  }}
                >
                  <BookOpen size={15} aria-hidden="true" />Xem luật nhanh
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
