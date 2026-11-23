import { useState } from 'react'
import { ArrowRight, BookOpen, Check, ChevronDown, ChevronUp, Eye, Scale } from 'lucide-react'
import { getSportRule, type SportRule } from '../lib/sport-rules'
import { cn } from '../lib/utils'

const pctFmt = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 })

export function QuickRulesCard({
  label,
  collapsible = true,
  defaultExpanded = true,
  embedded = false,
  onOpenFullRule,
}: {
  label: string
  collapsible?: boolean
  defaultExpanded?: boolean
  /** True when rendered inside PredictionCard footer instead of as a standalone card. */
  embedded?: boolean
  onOpenFullRule?: (sportKey: string) => void
}) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const rule = getSportRule(label)
  if (!rule) return null

  const isOpen = !collapsible || expanded

  return (
    <section
      aria-label={`Luật chơi nhanh môn ${rule.name}`}
      className={cn(
        embedded
          ? 'border-t border-border/60 bg-gradient-to-b from-primary-soft/55 to-transparent px-5 py-5 sm:px-6'
          : 'rounded-3xl border border-border bg-card/85 p-5 shadow-sm backdrop-blur-md sm:p-6',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
          <BookOpen size={16} className="shrink-0 text-primary" aria-hidden="true" />
          <span>Luật chơi nhanh · {rule.name}</span>
        </h3>
        <div className="flex items-center gap-2">
          {collapsible && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={isOpen}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
            >
              {isOpen ? (
                <>
                  Thu gọn <ChevronUp size={14} aria-hidden="true" />
                </>
              ) : (
                <>
                  Mở rộng <ChevronDown size={14} aria-hidden="true" />
                </>
              )}
            </button>
          )}
          {onOpenFullRule && (
            <button
              type="button"
              onClick={() => onOpenFullRule(rule.key)}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Luật chi tiết
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {isOpen ? (
        <div className="mt-4 space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            <FactMini label="Đội hình" value={rule.facts.players} />
            <FactMini label="Thời lượng" value={rule.facts.duration} />
            <FactMini label="Sân / Bề mặt" value={rule.facts.venue} />
            <FactMini label="Dụng cụ" value={rule.facts.equipment} />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {rule.scoring.map((sc) => (
              <span
                key={sc.label}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/25 bg-card px-2.5 py-1 text-xs"
              >
                <strong className="text-primary tabular-nums">{sc.value}</strong>
                <span className="text-muted-foreground">{sc.label}</span>
              </span>
            ))}
          </div>

          <ul className="space-y-2 text-xs leading-relaxed sm:text-[13px]">
            {rule.rules.slice(0, 3).map((item, idx) => (
              <li key={item.title} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-primary text-[11px] font-bold text-primary-foreground tabular-nums">
                  {idx + 1}
                </span>
                <span>
                  <strong className="text-foreground">{item.title}:</strong>{' '}
                  <span className="text-muted-foreground">{item.desc}</span>
                </span>
              </li>
            ))}
          </ul>

          <div className="flex items-start gap-2 rounded-xl border border-dashed border-primary/35 bg-card/90 p-3 text-xs leading-relaxed text-muted-foreground">
            <Eye size={15} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
            <p>
              <strong className="text-foreground">Dấu hiệu nhận diện (AI &amp; mắt thường):</strong> {rule.aiCues}
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
          {rule.facts.players} · {rule.facts.duration} · {rule.scoring[0].label}:{' '}
          <strong className="text-foreground">{rule.scoring[0].value}</strong>.
        </p>
      )}
    </section>
  )
}

function FactMini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card px-3 py-2">
      <span className="block text-[11px] text-muted-foreground">{label}</span>
      <span className="mt-0.5 block text-xs font-bold text-foreground sm:text-[13px]">{value}</span>
    </div>
  )
}

export function UncertainRulesCompare({
  suggestions,
  onConfirmSport,
  onComparePair,
}: {
  suggestions: ReadonlyArray<{ label: string; confidence: number }>
  onConfirmSport?: (label: string) => void
  onComparePair?: (labelA: string, labelB: string) => void
}) {
  const pair: Array<{ rule: SportRule; confidence: number; rawLabel: string }> = []
  for (const item of suggestions) {
    const rule = getSportRule(item.label)
    if (rule && !pair.some((entry) => entry.rule.key === rule.key)) {
      pair.push({ rule, confidence: item.confidence, rawLabel: item.label })
    }
    if (pair.length === 2) break
  }

  if (pair.length < 2) return null

  return (
    <div className="mt-4 rounded-2xl border border-warning-line/80 bg-card/95 p-3.5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-warning">
          <Scale size={14} aria-hidden="true" />
          Phân biệt nhanh 2 gợi ý hàng đầu
        </span>
        {onComparePair && (
          <button
            type="button"
            onClick={() => onComparePair(pair[0].rule.key, pair[1].rule.key)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
          >
            So sánh đầy đủ <ArrowRight size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {pair.map(({ rule, confidence, rawLabel }) => (
          <div
            key={rule.key}
            className="flex flex-col rounded-xl border border-border/70 bg-lane/80 p-3 text-xs"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                <span aria-hidden="true">{rule.icon}</span>
                <span>{rule.name}</span>
              </span>
              <span className="shrink-0 text-[11px] font-semibold text-muted-foreground tabular-nums">
                {pctFmt.format(confidence)}
              </span>
            </div>
            <ul className="mb-3 list-disc space-y-1 pl-4 text-[11.5px] leading-relaxed text-muted-foreground">
              <li>
                <strong className="text-foreground">Đội hình:</strong> {rule.facts.players}
              </li>
              <li>
                <strong className="text-foreground">Sân:</strong> {rule.facts.venue}
              </li>
              <li>
                <strong className="text-foreground">Nhận biết:</strong> {rule.aiCues.split(',')[0]}.
              </li>
            </ul>
            {onConfirmSport && (
              <button
                type="button"
                onClick={() => onConfirmSport(rawLabel)}
                className="mt-auto inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary-soft px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
              >
                <Check size={13} aria-hidden="true" />
                Chọn {rule.name}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
