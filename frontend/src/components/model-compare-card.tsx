import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, GitCompare, LoaderCircle, TriangleAlert } from 'lucide-react'
import { compareModels, type ModelComparisonItem } from '../lib/api'
import { sportNameVi } from '../lib/sport-names'
import { SportLabel } from './sport-label'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Progress } from './ui/progress'

const percentage = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 })

type CompareState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; items: ModelComparisonItem[] }
  | { status: 'error'; message: string }

function summarizeConsensus(items: ModelComparisonItem[]): { label: string; count: number; total: number } | null {
  if (!items.length) return null
  const counts = new Map<string, number>()
  for (const item of items) {
    counts.set(item.prediction.label, (counts.get(item.prediction.label) ?? 0) + 1)
  }
  let topLabel = items[0].prediction.label
  let topCount = 0
  for (const [label, count] of counts.entries()) {
    if (count > topCount) {
      topLabel = label
      topCount = count
    }
  }
  return { label: topLabel, count: topCount, total: items.length }
}

export function ModelCompareCard({
  image,
  activeModelId,
}: {
  image: Blob | null
  activeModelId?: string | null
}) {
  const [state, setState] = useState<CompareState>({ status: 'idle' })
  const [prevImage, setPrevImage] = useState<Blob | null>(image)
  const controllerRef = useRef<AbortController | null>(null)

  if (prevImage !== image) {
    setPrevImage(image)
    setState({ status: 'idle' })
  }

  useEffect(() => {
    controllerRef.current?.abort()
    return () => controllerRef.current?.abort()
  }, [image])

  async function runComparison() {
    if (!image) return
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setState({ status: 'loading' })
    try {
      const response = await compareModels(image, controller.signal, 'primary')
      if (!controller.signal.aborted) {
        setState({ status: 'success', items: response.results })
      }
    } catch (error) {
      if (controller.signal.aborted) return
      const message = error instanceof Error ? error.message : 'Chưa thể so sánh các mô hình.'
      setState({ status: 'error', message })
    }
  }

  if (!image) return null
  const consensus = state.status === 'success' ? summarizeConsensus(state.items) : null

  return (
    <Card aria-label="So sánh 4 mô hình trên ảnh này" className="surface-enter rounded-3xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold sm:text-base">So sánh 4 mô hình trên ảnh này</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Chạy song song MobileNetV2, ResNet50, ResNet18 và CNN Scratch để đối chiếu trực tiếp
          </p>
        </div>
        <Button
          variant="outline"
          disabled={state.status === 'loading'}
          onClick={() => void runComparison()}
        >
          {state.status === 'loading' ? (
            <>
              <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" />
              Đang chạy 4 mô hình…
            </>
          ) : (
            <>
              <GitCompare size={16} aria-hidden="true" />
              {state.status === 'success' ? 'Chạy lại so sánh' : 'So sánh 4 mô hình'}
            </>
          )}
        </Button>
      </div>

      {state.status === 'error' && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-xl border border-destructive/50 bg-destructive-surface p-3 text-sm">
          <TriangleAlert size={16} className="shrink-0 text-destructive" aria-hidden="true" />
          {state.message}
        </p>
      )}

      {state.status === 'success' && (
        <>
          {consensus && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-primary/25 bg-primary-soft/60 px-3 py-2 text-xs font-semibold text-foreground sm:text-sm">
              <CheckCircle2 size={15} className="shrink-0 text-primary" aria-hidden="true" />
              <span>
                {consensus.count === consensus.total
                  ? `Cả ${consensus.total}/${consensus.total} mô hình đều đồng thuận: `
                  : `${consensus.count}/${consensus.total} mô hình đồng thuận: `}
                <strong className="text-primary">{sportNameVi(consensus.label)}</strong>
              </span>
            </div>
          )}
          <ul className="mt-3 space-y-2.5 border-t border-border pt-3.5">
            {state.items.map((item) => {
              const uncertain = item.prediction.is_uncertain
              const isCurrent = item.id === activeModelId
              return (
                <li
                  key={item.id}
                  className={uncertain ? 'rounded-xl border border-warning-line bg-warning-surface p-3 text-sm' : 'rounded-xl border border-border bg-lane p-3 text-sm'}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{item.name}</span>
                      {isCurrent && (
                        <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary">
                          Đang chọn
                        </span>
                      )}
                      {uncertain && (
                        <span className="rounded-full border border-warning-line bg-warning-surface px-2 py-0.5 text-[11px] font-medium text-warning">
                          Chưa chắc chắn
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {item.prediction.latency_ms} ms
                    </span>
                  </div>
                  <div className="mt-2 mb-2 flex items-center justify-between gap-3 font-medium">
                    <SportLabel label={item.prediction.label} />
                    <span
                      className={
                        uncertain
                          ? 'font-semibold text-warning tabular-nums'
                          : 'font-semibold text-primary tabular-nums'
                      }
                    >
                      {percentage.format(item.prediction.confidence)}
                    </span>
                  </div>
                  <Progress
                    value={item.prediction.confidence * 100}
                    label={item.name}
                    className={uncertain ? 'bg-warning-bar' : undefined}
                  />
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Card>
  )
}
