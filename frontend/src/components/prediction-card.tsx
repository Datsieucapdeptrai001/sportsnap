import { useState } from 'react'
import { BookOpen, Camera, Check, CircleCheck, Edit3, ImageUp, Lightbulb, TriangleAlert } from 'lucide-react'
import { Progress } from './ui/progress'
import type { Prediction, ScanResult } from '../lib/api'
import { resolvePredictionForAr, topSportSuggestions } from '../lib/ar'
import { SportArButton } from './sport-ar-button'
import { ExplainButton } from './explain-button'
import { ConfidenceLanes } from './confidence-lanes'
import { QuickRulesCard } from './quick-rules-card'
import { getSportRule } from '../lib/sport-rules'
import { sportNameVi } from '../lib/sport-names'
import { cn } from '../lib/utils'

const percentage = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 })
const thresholdPercentage = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 0 })

export function PredictionCard({
  result,
  image = null,
  confirmedLabel = null,
  onSelectSport,
  onOpenOtherSports,
  onOpenAr,
  onRetryCapture,
  onOpenRuleDetail,
  onOpenRuleDrawer,
}: {
  result: Prediction | ScanResult
  image?: Blob | null
  confirmedLabel?: string | null
  onSelectSport?: (newLabel: string) => void
  onOpenOtherSports?: () => void
  onOpenAr?: () => void
  onRetryCapture?: () => void
  onOpenRuleDetail?: (sportKey: string) => void
  onOpenRuleDrawer?: (sportKey: string) => void
}) {
  const [explainOpen, setExplainOpen] = useState(false)
  const camera = 'agreement' in result

  const resolved = resolvePredictionForAr(result, confirmedLabel) ?? {
    label: result.label,
    is_uncertain: result.is_uncertain,
    needsConfirmation: result.is_uncertain,
    confirmedByUser: false,
  }
  const currentLabel = resolved.label
  const needsConfirmation = resolved.needsConfirmation
  const confirmedByUser = resolved.confirmedByUser
  const isCorrected = confirmedByUser && currentLabel !== result.label

  const conf = result.confidence
  const badgeConfig = confirmedByUser
    ? {
        text: 'Đã xác nhận',
        badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
        icon: CircleCheck,
      }
    : needsConfirmation
      ? {
          text: `Chưa chắc chắn · ${percentage.format(conf)}`,
          badgeClass: 'bg-warning-surface text-warning border-warning-line',
          icon: TriangleAlert,
        }
      : {
          text: `Chắc chắn · ${percentage.format(conf)}`,
          badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
          icon: CircleCheck,
        }

  const BadgeIcon = badgeConfig.icon
  const suggestions = topSportSuggestions(result)
  const quickSuggestions = needsConfirmation
    ? suggestions
    : suggestions.filter((item) => item.label !== currentLabel).slice(0, 2)

  return (
    <section
      aria-label="Kết quả nhận diện"
      className={cn(
        'surface-enter rounded-2xl border bg-card/90 backdrop-blur-md shadow-sm',
        needsConfirmation ? 'border-warning-line/70 bg-warning-surface/40' : 'border-border',
      )}
    >
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
              badgeConfig.badgeClass,
            )}
          >
            <BadgeIcon size={14} aria-hidden="true" />
            {badgeConfig.text}
          </span>
          {isCorrected && (
            <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              <Check size={12} aria-hidden="true" /> Đã đổi từ {sportNameVi(result.label)}
            </span>
          )}
        </div>

        <div className="mt-4">
          {needsConfirmation && (
            <p className="text-xs font-medium text-warning">
              Dự đoán hàng đầu của mô hình (dưới ngưỡng {thresholdPercentage.format(result.threshold)})
            </p>
          )}
          <h2 className="mt-0.5 text-3xl sm:text-4xl font-extrabold tracking-tight break-words">
            {sportNameVi(currentLabel)}
          </h2>
          <p className="mt-0.5 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            {currentLabel}
          </p>
        </div>

        {/* Suggestion chips: all 3 choices when uncertain, otherwise other top-3 alternatives */}
        {quickSuggestions.length > 0 && onSelectSport && (
          <div className="mt-4 space-y-2">
            <span className="block text-xs font-medium text-muted-foreground">
              {needsConfirmation ? 'Chọn 1 trong 3 gợi ý để mở mô hình 3D & AR:' : 'Gợi ý khác:'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {quickSuggestions.map((alt, index) => (
                <button
                  key={alt.label}
                  type="button"
                  onClick={() => onSelectSport(alt.label)}
                  title={`Bấm để chọn ${sportNameVi(alt.label)}`}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
                    needsConfirmation
                      ? 'border-warning-line/70 bg-card text-foreground hover:border-primary hover:bg-primary/10'
                      : 'border-border/80 bg-muted/40 text-foreground hover:border-primary hover:bg-primary/10',
                  )}
                >
                  {needsConfirmation && (
                    <span className="font-bold text-warning tabular-nums">{index + 1}.</span>
                  )}
                  <span>{sportNameVi(alt.label)}</span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {percentage.format(alt.confidence)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          {!needsConfirmation && !confirmedByUser && onSelectSport && (
            <button
              type="button"
              onClick={() => onSelectSport(currentLabel)}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
            >
              <Check size={14} aria-hidden="true" /> Đúng rồi
            </button>
          )}
          {onOpenOtherSports && (
            <button
              type="button"
              onClick={onOpenOtherSports}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted hover:border-primary/50 transition-colors"
            >
              <Edit3 size={14} aria-hidden="true" /> {needsConfirmation ? 'Chọn môn khác' : 'Sửa lại môn này'}
            </button>
          )}
          {onOpenRuleDrawer && getSportRule(currentLabel) && (
            <button
              type="button"
              onClick={() => onOpenRuleDrawer(currentLabel)}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary-soft px-3.5 py-2 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
            >
              <BookOpen size={14} aria-hidden="true" /> Luật nhanh
            </button>
          )}
          {needsConfirmation && onRetryCapture && (
            <button
              type="button"
              onClick={onRetryCapture}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted hover:border-primary/50 transition-colors"
            >
              {camera ? (
                <><Camera size={14} aria-hidden="true" /> Chụp lại</>
              ) : (
                <><ImageUp size={14} aria-hidden="true" /> Chọn ảnh khác</>
              )}
            </button>
          )}
        </div>

        <div className="mt-6 border-t border-border/60 pt-5">
          <div className="mb-2 flex items-baseline justify-between gap-4">
            <span className="text-xs font-medium text-muted-foreground">Mức độ tin cậy của mô hình</span>
            <span
              className={cn(
                'text-xl font-bold tabular-nums',
                result.is_uncertain ? 'text-warning' : 'text-primary',
              )}
            >
              {percentage.format(result.confidence)}
            </span>
          </div>
          <Progress
            value={result.confidence * 100}
            label="Độ tin cậy"
            marker={result.threshold * 100}
            className={result.is_uncertain ? 'bg-warning-bar' : undefined}
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Vạch chuẩn xác nhận: {thresholdPercentage.format(result.threshold)}.
          </p>
        </div>

        {camera && (
          <p className="mt-4 text-xs text-muted-foreground">
            Khớp giữa các khung hình:{' '}
            <span className="font-semibold text-foreground tabular-nums">
              {percentage.format(result.agreement)}
            </span>{' '}
            trong <span className="tabular-nums">{result.per_frame.length}</span> khung
          </p>
        )}

        {needsConfirmation && (
          <div className="mt-5 flex gap-3 rounded-xl border border-warning-line/70 bg-card/80 p-3.5 text-xs leading-relaxed">
            <Lightbulb size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
            <p>
              Độ tin cậy thấp hơn ngưỡng {thresholdPercentage.format(result.threshold)}. Hãy chọn đúng môn từ 3 gợi ý ở trên, bấm &ldquo;Chọn môn khác&rdquo; để mở đúng mô hình 3D &amp; AR, hoặc {camera ? 'chụp lại ảnh rõ hơn' : 'chọn ảnh khác'}.
            </p>
          </div>
        )}
      </div>

      <div
        className={cn(
          'border-t px-5 pt-5 pb-5 sm:px-6 sm:pb-6',
          needsConfirmation ? 'border-warning-line/40' : 'border-border/60',
        )}
      >
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Ba dự đoán hàng đầu từ mô hình
        </h3>
        <ConfidenceLanes predictions={result.top3} uncertain={result.is_uncertain} />
        <div className="mt-5 grid gap-3 sm:grid-cols-2 sm:items-start">
          <ExplainButton image={image} camera={camera} onOpenChange={setExplainOpen} />
          <SportArButton
            label={currentLabel}
            confidence={result.confidence}
            isUncertain={resolved.is_uncertain}
            otherDialogOpen={explainOpen}
            onOpen={onOpenAr}
          />
        </div>
      </div>

      {!needsConfirmation && (
        <QuickRulesCard
          label={currentLabel}
          embedded
          collapsible
          defaultExpanded
          onOpenFullRule={onOpenRuleDetail}
        />
      )}
    </section>
  )
}
