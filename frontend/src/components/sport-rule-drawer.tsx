import { useEffect, useRef } from 'react'
import { ArrowRight, Eye, X } from 'lucide-react'
import { getSportRule } from '../lib/sport-rules'
import { Button } from './ui/button'

export function SportRuleDrawer({
  sportLabel,
  onClose,
  onOpenFullRule,
}: {
  sportLabel: string | null
  onClose: () => void
  onOpenFullRule: (sportKey: string) => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const rule = getSportRule(sportLabel)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (rule) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [rule])

  if (!rule) return null

  function handleClose() {
    dialogRef.current?.close()
    onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Luật nhanh môn ${rule.name}`}
      onCancel={(event) => {
        event.preventDefault()
        handleClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.stopPropagation()
        }
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 flex h-dvh max-h-none w-full max-w-lg flex-col border-l border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-slate-950/65 backdrop:backdrop-blur-xs"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary-soft text-2xl"
          >
            {rule.icon}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold tracking-tight">{rule.name}</h2>
            <p className="truncate text-xs text-muted-foreground">
              {rule.federation} · {rule.catLabel}
            </p>
          </div>
        </div>
        <Button
          autoFocus
          variant="outline"
          aria-label="Đóng bảng luật nhanh"
          onClick={handleClose}
          className="min-h-10 shrink-0 px-3 text-xs"
        >
          <X size={16} aria-hidden="true" />
          Đóng
        </Button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <p className="text-sm leading-relaxed text-muted-foreground">{rule.objective}</p>

        <div className="grid grid-cols-2 gap-2.5">
          {[
            { label: 'Đội hình', value: rule.facts.players },
            { label: 'Thời lượng', value: rule.facts.duration },
            { label: 'Sân / Bề mặt', value: rule.facts.venue },
            { label: 'Dụng cụ', value: rule.facts.equipment },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-border/70 bg-lane/70 px-3 py-2.5">
              <span className="block text-[11px] text-muted-foreground">{item.label}</span>
              <span className="mt-0.5 block text-xs font-bold text-foreground sm:text-sm">{item.value}</span>
            </div>
          ))}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Cách tính điểm
          </h3>
          <div className="flex flex-wrap gap-2">
            {rule.scoring.map((sc) => (
              <span
                key={sc.label}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-soft/60 px-2.5 py-1.5 text-xs"
              >
                <strong className="text-primary tabular-nums">{sc.value}</strong>
                <span className="text-foreground">· {sc.label}</span>
              </span>
            ))}
          </div>
        </div>

        <div>
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Luật cốt lõi cần nhớ
          </h3>
          <ul className="space-y-2.5 text-sm leading-relaxed">
            {rule.rules.slice(0, 4).map((r, index) => (
              <li key={r.title} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-primary text-[11px] font-bold text-primary-foreground tabular-nums">
                  {index + 1}
                </span>
                <span className="text-xs leading-relaxed sm:text-[13px]">
                  <strong className="text-foreground">{r.title}:</strong>{' '}
                  <span className="text-muted-foreground">{r.desc}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-primary/35 bg-lane/60 p-3.5 text-xs leading-relaxed text-muted-foreground">
          <Eye size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <p>
            <strong className="text-foreground">Dấu hiệu nhận biết qua ảnh:</strong> {rule.aiCues}
          </p>
        </div>
      </div>

      <div className="border-t border-border/70 bg-card px-5 py-3.5">
        <Button
          className="w-full"
          onClick={() => {
            const key = rule.key
            handleClose()
            onOpenFullRule(key)
          }}
        >
          Mở cẩm nang đầy đủ (Sơ đồ &amp; Quiz)
          <ArrowRight size={16} aria-hidden="true" />
        </Button>
      </div>
    </dialog>
  )
}
