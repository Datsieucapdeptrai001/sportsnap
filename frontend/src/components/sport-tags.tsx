import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import { getClasses } from '../lib/api'
import { sportNameVi } from '../lib/sport-names'
import { cn } from '../lib/utils'
import { Skeleton } from './ui/skeleton'

type TagsState =
  | { status: 'loading' }
  | { status: 'ready'; classes: string[] }
  | { status: 'error' }

export function SportTags({
  classes: providedClasses,
  loading: providedLoading,
  error: providedError,
  onRetry,
  selectedLabel = null,
  onSelect,
}: {
  classes?: readonly string[]
  loading?: boolean
  error?: boolean
  onRetry?: () => void
  selectedLabel?: string | null
  onSelect?: (label: string) => void
}) {
  const isControlled = providedClasses !== undefined
  const [internalState, setInternalState] = useState<TagsState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  useEffect(() => {
    if (isControlled) return
    const controller = new AbortController()
    getClasses(controller.signal).then((classes) => {
      if (!controller.signal.aborted) setInternalState({ status: 'ready', classes })
    }).catch(() => {
      if (!controller.signal.aborted) setInternalState({ status: 'error' })
    })
    return () => controller.abort()
  }, [attempt, isControlled])

  const state = useMemo<TagsState>(() => providedClasses !== undefined
    ? providedLoading
      ? { status: 'loading' }
      : providedError
        ? { status: 'error' }
        : { status: 'ready', classes: [...providedClasses] }
    : internalState, [providedClasses, providedLoading, providedError, internalState])

  const syncScrollHints = useCallback(() => {
    const el = scrollRef.current
    if (!el || expanded) {
      setCanScrollLeft(false)
      setCanScrollRight(false)
      return
    }
    setCanScrollLeft(el.scrollLeft > 4)
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [expanded])

  useEffect(() => {
    syncScrollHints()
    const el = scrollRef.current
    if (!el) return
    const observer = new ResizeObserver(syncScrollHints)
    observer.observe(el)
    return () => observer.disconnect()
  }, [syncScrollHints, state])

  // Bring the selected sport pill into view (e.g., when jumping from Rules -> Scan 3D).
  useEffect(() => {
    if (!selectedLabel || expanded) return
    const btn = itemRefs.current[selectedLabel]
    btn?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }, [selectedLabel, expanded])

  function scrollByDir(direction: -1 | 1) {
    scrollRef.current?.scrollBy({ left: direction * 280, behavior: 'smooth' })
  }

  function retry() {
    if (isControlled) {
      onRetry?.()
      return
    }
    setInternalState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }

  return (
    <section aria-label="Các môn thể thao có thể nhận diện" className="mt-4 mb-4 min-w-0 border-t border-border/70 pt-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          Các môn mô hình nhận diện được
          {state.status === 'ready' && state.classes.length > 0 && (
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">{state.classes.length}</span>
          )}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {onSelect && state.status === 'ready' && state.classes.length > 0 && (
            <p className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
              <Box size={12} className="text-primary" aria-hidden="true" />
              Bấm môn bất kỳ để xem 3D &amp; chơi thử
            </p>
          )}
          {state.status === 'ready' && state.classes.length > 8 && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
              className="hidden items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground md:inline-flex"
            >
              {expanded ? (
                <>Thu gọn <ChevronUp size={13} aria-hidden="true" /></>
              ) : (
                <>Xem đủ {state.classes.length} môn <ChevronDown size={13} aria-hidden="true" /></>
              )}
            </button>
          )}
        </div>
      </div>
      {state.status === 'loading' && (
        <div role="status" className="flex gap-2">
          <span className="sr-only">Đang tải danh sách môn thể thao…</span>
          <Skeleton className="h-8 w-20 rounded-full" />
          <Skeleton className="h-8 w-28 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
      )}
      {state.status === 'error' && (
        <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          <p role="status">Chưa tải được danh sách môn thể thao.</p>
          <button type="button" onClick={retry} className="min-h-11 rounded-lg px-2 font-medium text-primary hover:bg-muted">Thử lại</button>
        </div>
      )}
      {state.status === 'ready' && (state.classes.length ? (
        <div className="relative">
          {!expanded && canScrollLeft && (
            <>
              <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-background via-background/85 to-transparent" />
              <button
                type="button"
                onClick={() => scrollByDir(-1)}
                aria-label="Cuộn danh sách môn sang trái"
                className="absolute top-1/2 left-0 z-20 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-sm transition-colors hover:border-primary/60 hover:text-primary sm:inline-flex"
              >
                <ChevronLeft size={15} aria-hidden="true" />
              </button>
            </>
          )}
          <div
            ref={scrollRef}
            onScroll={syncScrollHints}
            role="region"
            aria-label="Danh sách môn thể thao, cuộn ngang để xem thêm"
            tabIndex={0}
            className="sport-tags overflow-x-auto rounded-xl py-0.5"
          >
            <ul className={cn('flex gap-2', expanded ? 'flex-wrap' : 'w-max pr-8')}>
              {state.classes.map((label) => {
                const active = selectedLabel === label
                const displayRaw = label === 'canoe slamon' ? 'canoe slalom' : label
                return (
                  <li key={label}>
                    {onSelect ? (
                      <button
                        ref={(el) => { itemRefs.current[label] = el }}
                        type="button"
                        title={`Xem 3D & AR môn ${sportNameVi(label)} (${displayRaw})`}
                        aria-pressed={active}
                        onClick={() => onSelect(label)}
                        className={cn(
                          'min-h-10 rounded-full border px-3.5 py-1.5 text-xs whitespace-nowrap transition-colors',
                          active
                            ? 'border-primary bg-primary/15 font-semibold text-primary'
                            : 'border-border bg-card text-foreground hover:border-primary/60 hover:bg-primary/5',
                        )}
                      >
                        {sportNameVi(label)}
                      </button>
                    ) : (
                      <span title={displayRaw} className="inline-block rounded-full border border-border bg-card px-3 py-1.5 text-xs whitespace-nowrap">
                        {sportNameVi(label)}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
          {!expanded && canScrollRight && (
            <>
              <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-background via-background/85 to-transparent" />
              <button
                type="button"
                onClick={() => scrollByDir(1)}
                aria-label="Cuộn danh sách môn sang phải"
                className="absolute top-1/2 right-0 z-20 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-sm transition-colors hover:border-primary/60 hover:text-primary sm:inline-flex"
              >
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      ) : <p className="text-sm text-muted-foreground">Danh sách môn thể thao sẽ hiển thị khi mô hình sẵn sàng.</p>)}
    </section>
  )
}
