import { Ban, Box, Camera, Check, CircleCheck, Cpu, Crop, Edit3, ImageUp, Lightbulb, RotateCcw, TriangleAlert } from 'lucide-react'
import { Button } from './ui/button'
import { Progress } from './ui/progress'
import type { Prediction, ScanResult } from '../lib/api'
import { OUT_OF_SCOPE_AR_MESSAGE, getArAvailability, resolvePredictionForAr, topSportSuggestions } from '../lib/ar'
import { sports3d } from '../lib/sports3d'
import { ConfidenceLanes } from './confidence-lanes'
import { sportNameVi } from '../lib/sport-names'
import { cn } from '../lib/utils'

function formatPercent(value: number, maxFraction = 1): string {
  return `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: maxFraction })}%`
}

export function PredictionCard({
  result,
  confirmedLabel = null,
  modelName = null,
  onSelectSport,
  onResetSport,
  onOpenOtherSports,
  onOpenGamePage,
  onRetryCapture,
  onCropImage,
  onOpenRulesTab,
}: {
  result: Prediction | ScanResult
  confirmedLabel?: string | null
  modelName?: string | null
  onSelectSport?: (newLabel: string) => void
  onResetSport?: () => void
  onOpenOtherSports?: () => void
  onOpenGamePage?: (sport: string) => void
  onRetryCapture?: () => void
  onCropImage?: () => void
  onOpenRulesTab?: () => void
}) {
  const camera = 'agreement' in result

  const resolved = resolvePredictionForAr(result, confirmedLabel) ?? {
    label: result.label,
    is_uncertain: result.is_uncertain,
    needsConfirmation: result.is_uncertain,
    confirmedByUser: false,
  }
  const outOfScope = Boolean(resolved.outOfScope)
  const currentLabel = resolved.label
  const needsConfirmation = resolved.needsConfirmation
  const confirmedByUser = resolved.confirmedByUser
  const isCorrected = confirmedByUser && currentLabel !== result.label
  const arAvailability = getArAvailability(currentLabel, resolved.is_uncertain, sports3d)

  const conf = result.confidence
  const badgeConfig = outOfScope
    ? {
        text: 'Ngoài phạm vi 20 môn',
        badgeClass: 'bg-warning-surface text-warning border-warning-line',
        icon: Ban,
      }
    : isCorrected
      ? {
          text: 'Đã gán nhãn đúng',
          badgeClass: 'bg-primary/15 text-primary border-primary/35',
          icon: Edit3,
        }
      : confirmedByUser
        ? {
            text: 'Đã xác nhận',
            badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
            icon: CircleCheck,
          }
        : needsConfirmation
          ? {
              text: `Chưa chắc chắn · ${formatPercent(conf)}`,
              badgeClass: 'bg-warning-surface text-warning border-warning-line',
              icon: TriangleAlert,
            }
          : {
              text: `Chắc chắn · ${formatPercent(conf)}`,
              badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
              icon: CircleCheck,
            }

  const BadgeIcon = badgeConfig.icon
  const suggestions = topSportSuggestions(result)
  const matchedCorrectedProb = isCorrected ? result.top3.find((item) => item.label === currentLabel)?.confidence : undefined

  return (
    <section
      aria-label="Kết quả nhận diện"
      className={cn(
        'surface-enter rounded-3xl border bg-card/95 backdrop-blur-md shadow-sm',
        needsConfirmation || outOfScope ? 'border-warning-line/70 bg-warning-surface/40' : 'border-border',
      )}
    >
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums sm:text-sm',
              badgeConfig.badgeClass,
            )}
          >
            <BadgeIcon size={15} aria-hidden="true" />
            {badgeConfig.text}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {modelName && (
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-lane px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                <Cpu size={12} aria-hidden="true" />
                {modelName}
              </span>
            )}
            {isCorrected && (
              <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                <Check size={13} aria-hidden="true" /> AI gốc: {sportNameVi(result.label)} ({formatPercent(conf)})
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            {needsConfirmation && (
              <p className="text-sm font-medium text-warning">
                Dự đoán hàng đầu của AI (dưới ngưỡng {formatPercent(result.threshold, 0)})
              </p>
            )}
            <h2 className="mt-0.5 break-words font-display text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl lg:text-[2.6rem]">
              {outOfScope ? 'Ảnh không thuộc 20 môn thể thao' : sportNameVi(currentLabel)}
            </h2>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-xs font-medium text-muted-foreground">Độ tin cậy</p>
            <p
              className={cn(
                'text-2xl font-extrabold tabular-nums sm:text-3xl',
                result.is_uncertain || isCorrected || outOfScope ? 'text-warning' : 'text-primary',
              )}
            >
              {formatPercent(result.confidence)}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <Progress
            value={result.confidence * 100}
            label="Độ tin cậy"
            marker={result.threshold * 100}
            className={result.is_uncertain ? 'bg-warning-bar' : undefined}
          />
          {isCorrected ? (
            <p className="mt-2 text-xs text-muted-foreground tabular-nums sm:text-sm">
              Xác suất AI cho môn bạn gán ({sportNameVi(currentLabel)}):{' '}
              <strong>{matchedCorrectedProb !== undefined ? formatPercent(matchedCorrectedProb) : 'ngoài Top 3'}</strong>.
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground tabular-nums sm:text-sm">
              Ngưỡng an toàn: {formatPercent(result.threshold, 0)} · Thời gian xử lý: {result.latency_ms} ms
            </p>
          )}
        </div>

        {camera && (
          <p className="mt-2.5 text-xs text-muted-foreground sm:text-sm">
            Độ đồng thuận giữa các khung hình:{' '}
            <span className="font-semibold text-foreground tabular-nums">
              {formatPercent(result.agreement)}
            </span>{' '}
            (<span className="tabular-nums">{result.per_frame.length}</span> khung)
          </p>
        )}

        {/* Top-3 predictions directly under main result */}
        <div className="mt-5 border-t border-border/60 pt-4">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
            Top-3 dự đoán của mô hình
          </h3>
          <ConfidenceLanes predictions={result.top3} uncertain={result.is_uncertain} />
        </div>

        {/* Uncertainty prompt (<60%) with 3 quick sport suggestions */}
        {!outOfScope && (needsConfirmation || confirmedByUser) && (
          <div className="mt-5 space-y-3 rounded-2xl border border-warning-line/80 bg-warning-surface/75 p-4">
            <div className="flex items-start gap-2.5">
              <Lightbulb size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-foreground sm:text-base">
                  {needsConfirmation ? 'AI chưa chắc, bạn giúp chọn môn đúng nhé' : `Đã chọn môn: ${sportNameVi(currentLabel)}`}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {needsConfirmation
                    ? 'Chọn 1 trong 3 gợi ý bên dưới để xác nhận môn đúng, xem luật thi đấu và mở trải nghiệm 3D.'
                    : 'Bạn có thể mở Xem luật / Trải nghiệm 3D cho môn vừa chọn hoặc khôi phục lại dự đoán gốc của AI.'}
                </p>
              </div>
            </div>

            {needsConfirmation && onSelectSport && (
              <div aria-label="Ba gợi ý môn thể thao" data-uncertain-suggestions="true" className="grid gap-2 sm:grid-cols-3">
                {suggestions.slice(0, 3).map((alt, index) => (
                  <button
                    key={alt.label}
                    type="button"
                    onClick={() => onSelectSport(alt.label)}
                    className="inline-flex min-h-11 items-center justify-between gap-2 rounded-xl border border-warning-line bg-card px-3 py-2 text-left text-sm font-semibold text-foreground transition-colors hover:border-primary hover:bg-primary/10"
                  >
                    <span className="truncate">
                      <span className="mr-1 text-warning tabular-nums">{index + 1}.</span>
                      {sportNameVi(alt.label)}
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
                      {formatPercent(alt.confidence)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {needsConfirmation && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!camera && onCropImage && (
                  <Button type="button" variant="outline" onClick={onCropImage} className="min-h-10 bg-card text-xs">
                    <Crop size={14} aria-hidden="true" /> Cắt gọn ảnh
                  </Button>
                )}
                {onRetryCapture && (
                  <Button type="button" variant="outline" onClick={onRetryCapture} className="min-h-10 bg-card text-xs">
                    {camera ? <><Camera size={14} aria-hidden="true" /> Chụp lại</> : <><ImageUp size={14} aria-hidden="true" /> Chọn ảnh khác</>}
                  </Button>
                )}
                {onOpenRulesTab && (
                  <button
                    type="button"
                    onClick={onOpenRulesTab}
                    className="ml-auto text-xs font-semibold text-primary underline underline-offset-2 hover:opacity-80"
                  >
                    Xem 20 môn hỗ trợ →
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {isCorrected && onResetSport && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs">
            <span className="text-muted-foreground">
              Dự đoán gốc của AI: <strong className="text-foreground">{sportNameVi(result.label)}</strong>{' '}
              (<span className="tabular-nums">{formatPercent(result.confidence)}</span>)
            </span>
            <button
              type="button"
              onClick={onResetSport}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Khôi phục AI
            </button>
          </div>
        )}

        {outOfScope && (
          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-warning-line/70 bg-card/85 p-3.5 text-xs leading-relaxed">
            <p className="text-muted-foreground">
              Mô hình AI được huấn luyện trên 20 môn thể thao nên xuất ra lớp gần nhất là{' '}
              <strong className="text-foreground">{sportNameVi(result.label)}</strong> ({formatPercent(result.confidence)}).
            </p>
            {onResetSport && (
              <div>
                <button
                  type="button"
                  onClick={onResetSport}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  Khôi phục dự đoán AI
                </button>
              </div>
            )}
          </div>
        )}

        {/* Action row: single secondary button "Xem luật / Trải nghiệm 3D" + edit label */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-border/60 pt-4">
          {!needsConfirmation && !confirmedByUser && !outOfScope && onSelectSport && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onSelectSport(currentLabel)}
              className="min-h-11 border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <Check size={16} aria-hidden="true" /> Đúng rồi
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={!arAvailability.enabled}
            onClick={() => onOpenGamePage?.(currentLabel)}
            className="min-h-11 flex-1 border-primary/35 bg-primary-soft px-4 text-sm font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
          >
            <Box size={16} aria-hidden="true" />
            Xem luật / Trải nghiệm 3D
          </Button>
          {onOpenOtherSports && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 px-4 text-sm"
              onClick={onOpenOtherSports}
            >
              <Edit3 size={16} aria-hidden="true" />
              Đổi môn
            </Button>
          )}
        </div>

        {(outOfScope || (!arAvailability.enabled && arAvailability.message)) && (
          <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
            {outOfScope ? OUT_OF_SCOPE_AR_MESSAGE : arAvailability.message}
          </p>
        )}
      </div>
    </section>
  )
}
