import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  FlaskConical,
  Layers,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import {
  getExtendedInsights,
  getInsights,
  type ColorAblationSummary,
  type ExtendedInsights,
  type Insights,
  type SplitExperiment,
} from '../lib/api'
import { confusionStrength, metric } from '../lib/insights'
import { sportNamesVi, sportNameVi } from '../lib/sport-names'
import { SportLabel } from '../components/sport-label'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { SelectField } from '../components/ui/select-field'
import { Skeleton } from '../components/ui/skeleton'
import { cn } from '../lib/utils'

const splitLabels: Record<string, string> = {
  train: 'Huấn luyện',
  valid: 'Validation',
  test: 'Kiểm thử',
}

const SHORT_MATRIX_LABELS: Record<string, string> = {
  'american football': 'B. bầu dục Mỹ',
  archery: 'Bắn cung',
  baseball: 'Bóng chày',
  basketball: 'Bóng rổ',
  boxing: 'Quyền anh',
  'canoe slamon': 'Đua thuyền',
  'field hockey': 'Hockey cỏ',
  'figure skating women': 'Trượt băng',
  'formula 1 racing': 'Đua xe F1',
  golf: 'Đánh gôn',
  'high jump': 'Nhảy cao',
  hockey: 'Hockey băng',
  'olympic wrestling': 'Đấu vật',
  polo: 'Mã cầu',
  'roller derby': 'Trượt patin',
  soccer: 'Bóng đá',
  swimming: 'Bơi lội',
  tennis: 'Quần vợt',
  'uneven bars': 'Xà lệch',
  volleyball: 'Bóng chuyền',
}

const SORTED_SPORT_KEYS = Object.keys(sportNamesVi).sort((a, b) => b.length - a.length)

function localizeSportNote(note: string): string {
  let out = note.replace(/'canoe slamon'/gi, `'Đua thuyền vượt chướng ngại vật'`)
  for (const key of SORTED_SPORT_KEYS) {
    const vi = sportNamesVi[key]
    if (!vi) continue
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`'${escaped}'`, 'gi'), `'${vi}'`)
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), vi)
  }
  return out
}

const shortMatrixName = (label: string) => SHORT_MATRIX_LABELS[label] ?? sportNameVi(label)

const pct = (value: number | null | undefined) =>
  value === null || value === undefined
    ? '—'
    : `${(value * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`

const pct2 = (value: number | null | undefined) =>
  value === null || value === undefined
    ? '—'
    : `${(value * 100).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`

const dec = (value: number | null | undefined, digits = 2) =>
  value === null || value === undefined
    ? '—'
    : value.toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits })

function ColorAblationCard({
  colorAblation,
  selectedModel,
  onZoom,
}: {
  colorAblation: ColorAblationSummary
  selectedModel: string
  onZoom: (img: { src: string; alt: string }) => void
}) {
  return (
    <Card id="insights-color" className="scroll-mt-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold sm:text-xl">
            <Palette size={20} className="text-primary" aria-hidden="true" />
            Thí nghiệm Ablation màu sắc (Sân bãi / Trang phục / Dụng cụ · n = {colorAblation.n_test.toLocaleString('vi-VN')})
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Trả lời trực tiếp câu hỏi nghiên cứu: mô hình có bị phụ thuộc vào màu sân cỏ, màu áo đấu hay màu dụng cụ hay không.
          </p>
        </div>
        {colorAblation.chart_image && (
          <Button
            variant="outline"
            onClick={() =>
              onZoom({
                src: `/api/insights/files/${colorAblation.chart_image}`,
                alt: `Biểu đồ Color Ablation ${colorAblation.models.length} mô hình`,
              })
            }
          >
            Phóng to biểu đồ
          </Button>
        )}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[680px] text-left text-sm sm:text-base">
          <thead className="bg-muted/40">
            <tr>
              <th className="p-3 font-semibold whitespace-nowrap">Mô hình</th>
              <th className="p-3 font-semibold whitespace-nowrap">RGB gốc</th>
              <th className="p-3 font-semibold whitespace-nowrap">Grayscale (Mất màu)</th>
              <th className="p-3 font-semibold whitespace-nowrap">Mức giảm</th>
              <th className="p-3 font-semibold whitespace-nowrap">Hoán đổi R↔B</th>
              <th className="p-3 font-semibold whitespace-nowrap">Mức giảm sai màu</th>
            </tr>
          </thead>
          <tbody>
            {colorAblation.models.map((row) => {
              const isSelected = row.name === selectedModel
              return (
                <tr key={row.name} className={cn('border-t border-border', isSelected && 'bg-primary-soft/55')}>
                  <th scope="row" className="p-3 font-bold whitespace-nowrap">
                    {row.name}
                    {isSelected && (
                      <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                        Đang chọn
                      </span>
                    )}
                  </th>
                  <td className="p-3 font-bold text-primary whitespace-nowrap tabular-nums">{pct(row.rgb_orig.accuracy)}</td>
                  <td className="p-3 whitespace-nowrap tabular-nums">{pct(row.grayscale.accuracy)}</td>
                  <td className="p-3 font-semibold text-warning whitespace-nowrap tabular-nums">
                    −{row.grayscale_drop_pp.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} đ.p.t
                  </td>
                  <td className="p-3 whitespace-nowrap tabular-nums">{pct(row.rb_swap.accuracy)}</td>
                  <td className="p-3 font-semibold text-warning whitespace-nowrap tabular-nums">
                    −{row.rb_swap_drop_pp.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} đ.p.t
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {colorAblation.chart_image && (
        <button
          type="button"
          onClick={() =>
            onZoom({
              src: `/api/insights/files/${colorAblation.chart_image}`,
              alt: `Biểu đồ Color Ablation ${colorAblation.models.length} mô hình`,
            })
          }
          className="mt-4 block w-full overflow-hidden rounded-xl border border-border bg-white p-2 transition-opacity hover:opacity-95 dark:bg-card"
          aria-label="Phóng to biểu đồ Color Ablation"
        >
          <img
            src={`/api/insights/files/${colorAblation.chart_image}`}
            alt="Biểu đồ Color Ablation so sánh RGB gốc, Grayscale và Hoán đổi kênh R↔B"
            className="w-full rounded-lg object-contain"
          />
        </button>
      )}

      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        <strong className="text-foreground">Giải thích:</strong> Khi xóa màu (Grayscale) hoặc đảo kênh R↔B, các mô hình Transfer Learning vẫn giữ phần lớn độ chính xác nhờ học được hình dáng vận động viên và dụng cụ, trong khi CNN_Scratch sụt mạnh do phụ thuộc nhiều vào màu sắc sân bãi và trang phục.
      </p>
    </Card>
  )
}

function KaggleDeepDiveSection({
  ext,
  onZoom,
}: {
  ext: ExtendedInsights
  onZoom: (img: { src: string; alt: string }) => void
}) {
  const [abSort, setAbSort] = useState<'label' | 'person' | 'bg'>('person')

  const sortedAblation = [...ext.ablation_per_class].sort((a, b) => {
    if (abSort === 'person') return b.gradcam_in_person - a.gradcam_in_person
    if (abSort === 'bg') return b.bg_ok - a.bg_ok
    return sportNameVi(a.label).localeCompare(sportNameVi(b.label), 'vi')
  })

  return (
    <div className="space-y-5">
      <div id="insights-stats" className="grid scroll-mt-4 gap-5 md:grid-cols-2">
        <Card>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <ShieldCheck size={18} className="text-primary" aria-hidden="true" />Kiểm chứng thống kê &amp; Chống rò rỉ
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Đo độ ổn định khi chia lại dữ liệu nhiều lần và kiểm tra chống trùng lặp ảnh giữa các tập.
          </p>
          <dl className="mt-4 space-y-3 text-sm">
            {ext.kfold && (
              <div className="rounded-xl border border-border bg-lane/60 p-3">
                <dt className="text-xs text-muted-foreground">
                  {ext.kfold.split === 'nhom' ? 'Group 5-Fold CV' : 'Stratified 5-Fold CV'} ({ext.kfold.model ?? 'ResNet18'} · {ext.kfold.n_total.toLocaleString('vi-VN')} ảnh)
                </dt>
                <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-lg font-bold text-primary tabular-nums">
                    {pct2(ext.kfold.mean)} ± {pct2(ext.kfold.std)}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">OOF F1: {dec(ext.kfold.oof_macro_f1, 4)}</span>
                </dd>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  Các fold: {ext.kfold.folds.map((f) => pct2(f)).join(' · ')}
                </p>
              </div>
            )}
            {ext.extended_test_20pct && (
              <div className="rounded-xl border border-border bg-lane/60 p-3">
                <dt className="text-xs text-muted-foreground">Tập test mở rộng 80/20 (MobileNetV2 · n = {ext.extended_test_20pct.n.toLocaleString('vi-VN')})</dt>
                <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-lg font-bold tabular-nums">{pct(ext.extended_test_20pct.acc)}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Wilson 95% CI: [{pct(ext.extended_test_20pct.wilson_95_ci[0])}; {pct(ext.extended_test_20pct.wilson_95_ci[1])}]
                  </span>
                </dd>
              </div>
            )}
            {ext.phash_check && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                <div>
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 size={14} aria-hidden="true" />Chống rò rỉ pHash &amp; Khóa tập test
                  </dt>
                  <dd className="mt-0.5 text-xs text-muted-foreground">
                    {ext.phash_check.near_pairs_le_5} cặp trùng giữa train và valid/test (n = {ext.phash_check.clean_test_n})
                    {ext.max_sim_to_train !== null && ext.max_sim_to_train !== undefined ? ` · max cos = ${dec(ext.max_sim_to_train, 4)}` : ''}
                    {ext.test_lock_hash ? ` · lock ${ext.test_lock_hash.slice(0, 8)}` : ''}
                  </dd>
                </div>
                <span className="text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                  {ext.phash_check.near_pairs_le_5}
                </span>
              </div>
            )}
            {ext.calibration && (
              <div className="rounded-xl border border-border bg-lane/60 p-3">
                <dt className="text-xs text-muted-foreground">
                  Hiệu chỉnh xác suất (Temperature Scaling · {ext.calibration.model})
                </dt>
                <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-bold text-primary tabular-nums">
                    T = {dec(ext.calibration.temperature, 2)} · ECE {dec(ext.calibration.ece_test_before, 4)} → {dec(ext.calibration.ece_test_after, 4)}
                  </span>
                  {ext.calibration.accepted_accuracy !== null && ext.calibration.accepted_accuracy !== undefined && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Acc chấp nhận ({pct(ext.calibration.accepted_rate)}): {pct2(ext.calibration.accepted_accuracy)}
                    </span>
                  )}
                </dd>
              </div>
            )}
          </dl>
        </Card>

        <Card>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Cpu size={18} className="text-primary" aria-hidden="true" />Độ ổn định Multi-seed &amp; Ảnh ngoài thực tế
          </h2>
          {ext.multi_seed.length > 0 && (
            <div className="mt-3 space-y-2">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Lặp nhiều hạt giống (Multi-seed)</p>
              {ext.multi_seed.map((ms) => (
                <div key={ms.model} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-lane/60 px-3 py-2 text-sm">
                  <span className="font-medium">
                    {ms.model}{' '}
                    <span className="text-xs text-muted-foreground">({ms.n_seeds ?? ms.runs.length} seed)</span>
                  </span>
                  <span className="font-semibold whitespace-nowrap tabular-nums">
                    {pct2(ms.acc_mean)} ± {pct2(ms.acc_std)}
                  </span>
                </div>
              ))}
              {ext.cnn_scratch_v2 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-lane/40 px-3 py-2 text-xs text-muted-foreground">
                  <span>CNN_Scratch_v2 ({ext.cnn_scratch_v2.epochs} epoch)</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    Test {pct2(ext.cnn_scratch_v2.test_acc)} · Val {pct2(ext.cnn_scratch_v2.val_acc)}
                  </span>
                </div>
              )}
            </div>
          )}
          {ext.external_eval.length > 0 && (
            <div className="mt-4 space-y-2.5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Tập ảnh ngoài độc lập (n = {ext.external_eval[0].n})</p>
              {ext.external_eval.map((ev) => (
                <div key={ev.model}>
                  <div className="mb-1 flex flex-wrap justify-between gap-1 text-xs">
                    <span className="font-medium">{ev.model}</span>
                    <span className="tabular-nums">
                      Top-1 <strong>{pct(ev.top1)}</strong> ({ev.top1_correct}/{ev.n}) · Top-5 <strong>{pct(ev.top5)}</strong>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${ev.top1 * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {ext.ablation_deeplabv3 && (
        <Card id="insights-ablation" className="scroll-mt-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <Layers size={19} className="text-primary" aria-hidden="true" />Phân tích DeepLabV3 Ablation (Che nền / Che người)
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Mô hình {ext.ablation_deeplabv3.model} trên {ext.ablation_deeplabv3.n.toLocaleString('vi-VN')} ảnh — đo mức độ phụ thuộc vào vận động viên so với bối cảnh sân bãi.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-border bg-muted/40 p-1 text-xs">
              {([['person', 'Grad-CAM người ↓'], ['bg', 'Chỉ nền ↓'], ['label', 'Tên A→Z']] as const).map(([key, lbl]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setAbSort(key)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${abSort === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { title: 'Ảnh gốc', val: ext.ablation_deeplabv3.acc_orig, tone: 'text-primary' },
              { title: 'Chỉ giữ nền (che người)', val: ext.ablation_deeplabv3.acc_bg_only, tone: 'text-warning' },
              { title: 'Chỉ giữ người (che nền)', val: ext.ablation_deeplabv3.acc_person_only, tone: 'text-foreground' },
              { title: 'Grad-CAM trên người', val: ext.ablation_deeplabv3.gradcam_in_person_mean, tone: 'text-foreground' },
            ].map((item) => (
              <div key={item.title} className="rounded-xl border border-border bg-lane/60 p-3">
                <p className="text-xs text-muted-foreground">{item.title}</p>
                <p className={`mt-1 text-xl font-bold tabular-nums ${item.tone}`}>{pct(item.val)}</p>
              </div>
            ))}
          </div>

          {sortedAblation.length > 0 && (
            <div className="mt-4 max-h-80 overflow-auto rounded-xl border border-border" tabIndex={0} role="region" aria-label="Bảng Ablation theo từng môn">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead className="sticky top-0 z-10 bg-card shadow-xs">
                  <tr>
                    <th className="p-2.5 font-semibold">Môn thể thao</th>
                    <th className="p-2.5 font-semibold">Ảnh gốc</th>
                    <th className="p-2.5 font-semibold">Chỉ nền</th>
                    <th className="p-2.5 font-semibold">Chỉ người</th>
                    <th className="p-2.5 font-semibold">Grad-CAM trên người</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedAblation.map((row) => (
                    <tr key={row.label} className="border-t border-border">
                      <th scope="row" className="p-2.5 font-medium"><SportLabel label={row.label} /></th>
                      <td className="p-2.5 whitespace-nowrap tabular-nums">{pct(row.orig_ok)}</td>
                      <td className="p-2.5 whitespace-nowrap tabular-nums">{pct(row.bg_ok)}</td>
                      <td className="p-2.5 whitespace-nowrap tabular-nums">{pct(row.person_ok)}</td>
                      <td className="p-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-20 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${row.gradcam_in_person * 100}%` }} />
                          </div>
                          <span className="whitespace-nowrap tabular-nums">{pct(row.gradcam_in_person)}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {ext.gradcam_comparison_image && (
            <div className="mt-4">
              <Button
                variant="outline"
                onClick={() =>
                  onZoom({
                    src: `/api/insights/files/${ext.gradcam_comparison_image}`,
                    alt: `Ảnh tổng hợp đối chiếu Grad-CAM ${ext.models.length} kiến trúc`,
                  })
                }
              >
                <Eye size={16} aria-hidden="true" />
                Xem ảnh tổng hợp {ext.models.length} mô hình
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}

function InsightsContent({
  data,
  extended,
  isDevMode,
}: {
  data: Insights
  extended: ExtendedInsights | null
  isDevMode: boolean
}) {
  const [selectedCmModel, setSelectedCmModel] = useState<string>(data.selected_model || 'MobileNetV2')
  const [selectedSplit, setSelectedSplit] = useState('test')
  const [showDeepDive, setShowDeepDive] = useState(() => isDevMode)
  const [zoomImg, setZoomImg] = useState<{ src: string; alt: string } | null>(null)

  useEffect(() => {
    if (!zoomImg) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setZoomImg(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [zoomImg])

  const [previousDevMode, setPreviousDevMode] = useState(isDevMode)
  if (previousDevMode !== isDevMode) {
    setPreviousDevMode(isDevMode)
    if (isDevMode) setShowDeepDive(true)
  }

  const cmModelNames = Object.keys(data.model_splits ?? {})
  const availableCmModels = cmModelNames.length > 0 ? cmModelNames : [data.selected_model]
  const predictionsModel = data.sources.predictions_model ?? data.selected_model
  const activeCmSplit: SplitExperiment | undefined =
    selectedCmModel === predictionsModel
      ? (data.splits.find((item) => item.split === selectedSplit) ?? data.model_splits?.[selectedCmModel] ?? data.splits[0])
      : (data.model_splits?.[selectedCmModel] ?? data.splits[0])

  const colorAblation = data.color_ablation ?? extended?.color_ablation ?? null
  const orderedModels = [...data.models].sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0))
  const topModel = orderedModels[0]
  const deployedModel = data.models.find((m) => m.name === data.selected_model) ?? topModel
  const modelCount = orderedModels.length

  return (
    <div className="mt-6 space-y-6">
      {/* 1. Top Large Accuracy Cards (selected deployed model in emerald) */}
      <section aria-label={`Tổng quan Accuracy ${modelCount} mô hình`}>
        <div className={cn('grid grid-cols-1 gap-4', modelCount >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3')}>
          {orderedModels.map((model) => {
            const isSelected = model.name === data.selected_model
            return (
              <Card
                key={model.name}
                data-selected-model={isSelected ? 'true' : 'false'}
                className={cn(
                  'p-5 sm:p-6',
                  isSelected
                    ? 'border-2 border-primary bg-primary-soft/70 shadow-sm'
                    : 'border-border bg-card',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold text-foreground sm:text-xl">{model.name}</h2>
                  {isSelected && (
                    <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">
                      Mô hình triển khai
                    </span>
                  )}
                </div>
                <p
                  className={cn(
                    'mt-3 text-3xl font-extrabold tabular-nums sm:text-4xl',
                    isSelected ? 'text-primary' : 'text-foreground',
                  )}
                >
                  {metric(model.accuracy, true)}
                </p>
                <p className="mt-1 text-xs font-medium text-muted-foreground sm:text-sm">
                  Accuracy tập kiểm thử · Macro-F1: <strong className="text-foreground tabular-nums">{metric(model.macro_f1)}</strong>
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground tabular-nums">
                  <span className="rounded-full border border-border bg-card px-2.5 py-0.5">
                    {model.latency_ms !== null ? `${dec(model.latency_ms, 1)} ms/ảnh` : '—'}
                  </span>
                  <span className="rounded-full border border-border bg-card px-2.5 py-0.5">
                    {model.size_mb !== null ? `${dec(model.size_mb, 2)} MB` : '—'}
                  </span>
                </div>
              </Card>
            )
          })}
        </div>
        {topModel && deployedModel && (
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
            <strong className="text-foreground">Giải thích:</strong>{' '}
            {topModel.name} đạt Accuracy tập kiểm thử cao nhất ({metric(topModel.accuracy, true)}
            {topModel.size_mb !== null ? `, ${dec(topModel.size_mb, 2)} MB` : ''}), trong khi {deployedModel.name} đạt độ chính xác tiệm cận ({metric(deployedModel.accuracy, true)}
            {deployedModel.size_mb !== null ? `, chỉ ${dec(deployedModel.size_mb, 2)} MB` : ''}) nên được chọn làm mô hình triển khai mặc định cho web và di động.
          </p>
        )}
      </section>

      {/* 2. Model comparison bars + enlarged table */}
      <Card id="insights-models" className="scroll-mt-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary">
              <Sparkles size={13} aria-hidden="true" />So sánh thực nghiệm {modelCount} kiến trúc
            </span>
            <h2 className="mt-2 text-xl font-bold">Bảng đối chiếu độ chính xác, Macro-F1 và tốc độ suy luận</h2>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {orderedModels.map((model) => {
            const isSelected = model.name === data.selected_model
            return (
              <div key={model.name}>
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-sm sm:text-base">
                  <span className="font-bold">
                    {model.name}
                    {isSelected && (
                      <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                        Đang triển khai
                      </span>
                    )}
                  </span>
                  <span className="font-semibold tabular-nums">
                    Test {metric(model.accuracy, true)} · Macro-F1 {metric(model.macro_f1)}
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-muted" aria-label={`Accuracy ${model.name}: ${metric(model.accuracy, true)}`}>
                  <div
                    className={cn('h-full rounded-full transition-all', isSelected ? 'bg-primary' : 'bg-slate-400 dark:bg-slate-500')}
                    style={{ width: `${(model.accuracy ?? 0) * 100}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-6 overflow-x-auto rounded-xl border border-border" tabIndex={0} role="region" aria-label={`Bảng so sánh ${modelCount} mô hình`}>
          <table className="w-full text-left text-sm sm:text-[15px]">
            <caption className="sr-only">So sánh chỉ số thực nghiệm của {orderedModels.map((m) => m.name).join(', ')}</caption>
            <thead className="bg-muted/40">
              <tr>
                {['Mô hình', 'Chiến lược', 'Test Acc', 'Val Acc', 'Macro-F1', 'Tham số', 'Dung lượng', 'Độ trễ CPU'].map((h) => (
                  <th key={h} scope="col" className="px-2.5 py-3 font-bold whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {orderedModels.map((model) => {
                const isSelected = model.name === data.selected_model
                return (
                  <tr key={model.name} className={cn('border-t border-border', isSelected && 'bg-primary-soft/55')}>
                    <th scope="row" className="px-2.5 py-3 font-bold whitespace-nowrap">
                      {model.name}
                    </th>
                    <td className="px-2.5 py-3 text-muted-foreground">{model.strategy}</td>
                    <td className={cn('px-2.5 py-3 font-bold whitespace-nowrap tabular-nums', isSelected && 'text-primary')}>
                      {metric(model.accuracy, true)}
                    </td>
                    <td className="px-2.5 py-3 whitespace-nowrap tabular-nums">{metric(model.val_accuracy, true)}</td>
                    <td className="px-2.5 py-3 font-semibold whitespace-nowrap tabular-nums">{metric(model.macro_f1)}</td>
                    <td className="px-2.5 py-3 whitespace-nowrap tabular-nums">{metric(model.params_m)}M</td>
                    <td className="px-2.5 py-3 whitespace-nowrap tabular-nums">{metric(model.size_mb)} MB</td>
                    <td className="px-2.5 py-3 whitespace-nowrap tabular-nums">{metric(model.latency_ms)} ms</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          <strong className="text-foreground">Giải thích:</strong> Các mô hình Transfer Learning (ResNet50, MobileNetV2, ResNet18) vượt xa CNN tự xây (CNN_Scratch) cả về Accuracy lẫn Macro-F1 trên cả 20 môn thể thao.
        </p>
      </Card>

      {/* 3. Color Ablation (always uncollapsed) */}
      {colorAblation && (
        <ColorAblationCard
          colorAblation={colorAblation}
          selectedModel={data.selected_model}
          onZoom={setZoomImg}
        />
      )}

      {/* 4. 3-Model Confusion Matrix */}
      <Card id="insights-matrix" className="scroll-mt-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Ma trận nhầm lẫn · {selectedCmModel}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Chọn mô hình để đối chiếu ma trận nhầm lẫn trên 20 môn thể thao.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Chọn mô hình ma trận nhầm lẫn"
              value={selectedCmModel}
              onChange={(e) => setSelectedCmModel(e.target.value)}
              className="h-11 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground"
            >
              {availableCmModels.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            {selectedCmModel === predictionsModel && data.splits.length > 1 && (
              <SelectField
                id="insights-split"
                ariaLabel="Chọn tập dữ liệu ma trận nhầm lẫn"
                value={activeCmSplit?.split ?? 'test'}
                onChange={setSelectedSplit}
                options={data.splits.map((item) => ({
                  value: item.split,
                  label: splitLabels[item.split] ?? item.split,
                }))}
                className="h-11 min-w-36 text-sm font-semibold"
              />
            )}
          </div>
        </div>

        {activeCmSplit ? (
          <>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
              <strong className="text-foreground tabular-nums">{activeCmSplit.count.toLocaleString('vi-VN')}</strong> ảnh · Accuracy{' '}
              <strong className="text-primary tabular-nums">{metric(activeCmSplit.accuracy, true)}</strong> · Macro-F1{' '}
              <strong className="text-foreground tabular-nums">{metric(activeCmSplit.macro_f1)}</strong>
            </p>
            <div className="mt-4 max-h-[36rem] overflow-auto rounded-xl border border-border" tabIndex={0} role="region" aria-label="Ma trận nhầm lẫn có thể cuộn">
              <table className="border-separate border-spacing-px text-center text-xs sm:text-sm">
                <caption className="sr-only">Ma trận nhầm lẫn mô hình {selectedCmModel}</caption>
                <thead>
                  <tr>
                    <th className="sticky top-0 left-0 z-20 bg-card px-2.5 py-2.5 align-bottom text-left text-xs font-bold text-muted-foreground">
                      Thực tế ↓ / Dự đoán →
                    </th>
                    {activeCmSplit.labels.map((label) => (
                      <th key={label} scope="col" className="sticky top-0 z-10 min-w-10 bg-card px-1.5 py-2.5 align-bottom font-semibold">
                        <span className="inline-block whitespace-nowrap text-xs leading-none text-foreground [writing-mode:vertical-rl] rotate-180">
                          {shortMatrixName(label)}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activeCmSplit.confusion_matrix.map((row, i) => (
                    <tr key={activeCmSplit.labels[i]}>
                      <th scope="row" className="sticky left-0 z-10 bg-card px-2.5 py-2 text-left text-xs font-semibold whitespace-nowrap sm:text-sm">
                        {sportNameVi(activeCmSplit.labels[i])}
                      </th>
                      {row.map((count, j) => (
                        <td
                          key={j}
                          style={{ backgroundColor: `rgb(16 185 129 / ${0.06 + confusionStrength(activeCmSplit, count) * 0.65})` }}
                          className="h-9 min-w-11 px-2 text-xs font-medium tabular-nums sm:text-sm"
                        >
                          {count}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 className="mt-5 text-sm font-bold sm:text-base">Các cặp nhầm lẫn tiêu biểu</h3>
            {activeCmSplit.top_confusions.length ? (
              <ul className="mt-2.5 divide-y divide-border">
                {activeCmSplit.top_confusions.slice(0, 6).map((pair) => (
                  <li key={`${pair.true}-${pair.pred}`} className="flex justify-between gap-4 py-2.5 text-sm sm:text-base">
                    <span>
                      <SportLabel label={pair.true} /> <span className="text-muted-foreground">→</span> <SportLabel label={pair.pred} />
                    </span>
                    <span className="shrink-0 font-semibold text-muted-foreground tabular-nums">{pair.count} ảnh</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Không có cặp nhầm trong tập này.</p>
            )}

            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              <strong className="text-foreground">Giải thích:</strong> Đường chéo chính càng đậm thể hiện số ảnh dự đoán đúng càng cao; các ô ngoài đường chéo cho thấy những cặp môn dễ nhầm khi góc chụp hẹp hoặc dụng cụ tương đồng.
            </p>
          </>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">Không có dữ liệu ma trận nhầm lẫn.</p>
        )}
      </Card>

      {/* 5. Multi-Model Grad-CAM Gallery (always uncollapsed) */}
      {data.gradcam_gallery.length > 0 && (
        <Card id="insights-gradcam" className="scroll-mt-4 p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <Eye size={20} className="text-primary" aria-hidden="true" />
              Bộ ảnh Grad-CAM đối chiếu {modelCount} mô hình ({data.gradcam_gallery.length} ảnh mẫu)
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              <strong className="text-foreground">Giải thích:</strong> Mỗi ảnh so sánh trực tiếp vùng tập trung (vùng đỏ) của {orderedModels.map((m) => m.name).join(', ')} trên cả ca dự đoán đúng lẫn ca khó đoán nhầm; bấm vào ảnh để phóng to.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {data.gradcam_gallery.map((item) => {
              const isCorrect = item.true === item.pred
              const localizedNote = localizeSportNote(item.note)
              return (
                <article key={item.image} className="overflow-hidden rounded-2xl border border-border bg-lane/45">
                  <button
                    type="button"
                    onClick={() =>
                      setZoomImg({
                        src: `/api/insights/files/${item.image}`,
                        alt: `Grad-CAM ${modelCount} mô hình: ${sportNameVi(item.true)}`,
                      })
                    }
                    className="block w-full bg-white p-2 text-left transition-opacity hover:opacity-95 dark:bg-card"
                  >
                    <img
                      src={`/api/insights/files/${item.image}`}
                      alt={`So sánh Grad-CAM ${modelCount} mô hình cho ảnh ${sportNameVi(item.true)}`}
                      className="w-full rounded-lg object-contain"
                    />
                  </button>
                  <div className="space-y-1.5 p-3.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-foreground">
                        Nhãn thật: {sportNameVi(item.true)}
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-2.5 py-0.5 text-xs font-bold',
                          isCorrect
                            ? 'bg-primary-soft text-primary'
                            : 'border border-warning-line bg-warning-surface text-warning',
                        )}
                      >
                        {isCorrect ? 'Dự đoán đúng' : `Đoán nhầm → ${sportNameVi(item.pred)}`}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">{localizedNote}</p>
                  </div>
                </article>
              )
            })}
          </div>
        </Card>
      )}

      {/* Optional Extended Deep Dive */}
      {extended && (
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                <FlaskConical size={18} className="shrink-0 text-primary" aria-hidden="true" />
                Số liệu kiểm chứng mở rộng (5-Fold CV, Multi-seed &amp; DeepLabV3)
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                Kiểm chứng độ ổn định thống kê, kiểm tra chống trùng lặp pHash và thí nghiệm tách người/nền DeepLabV3.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              aria-expanded={showDeepDive}
              onClick={() => setShowDeepDive((prev) => !prev)}
              className="min-h-11 w-full justify-center gap-2 text-xs sm:w-auto sm:text-sm"
            >
              {showDeepDive ? (
                <>
                  <ChevronUp size={16} className="shrink-0" aria-hidden="true" />
                  Thu gọn kiểm chứng mở rộng
                </>
              ) : (
                <>
                  <ChevronDown size={16} className="shrink-0" aria-hidden="true" />
                  Xem thêm 5-Fold CV &amp; DeepLabV3
                </>
              )}
            </Button>
          </Card>

          {showDeepDive && <KaggleDeepDiveSection ext={extended} onZoom={setZoomImg} />}
        </div>
      )}

      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-bold">Nguồn dữ liệu và phạm vi đo</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {[data.sources.predictions, data.sources.attribution, data.sources.summary].filter(Boolean).join('. ')}
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          {data.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </Card>

      {zoomImg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomImg.alt}
          onClick={() => setZoomImg(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div className="relative max-h-[94svh] max-w-5xl overflow-auto rounded-2xl bg-card p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <Button
              variant="outline"
              onClick={() => setZoomImg(null)}
              aria-label="Đóng ảnh phóng to"
              className="sticky top-2 float-right z-10 size-10 p-0"
            >
              <X size={18} aria-hidden="true" />
            </Button>
            <img
              src={zoomImg.src}
              alt={zoomImg.alt}
              className="w-full rounded-xl bg-white dark:bg-slate-200"
            />
          </div>
        </div>
      )}
    </div>
  )
}

function preloadGalleryImages(urls: string[], storeRef: { current: HTMLImageElement[] }): Promise<void> {
  if (!urls.length || typeof Image === 'undefined') return Promise.resolve()
  const preloaded: HTMLImageElement[] = []
  const waitImages = Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image()
          preloaded.push(img)
          img.onload = () => resolve()
          img.onerror = () => resolve()
          img.src = url
        }),
    ),
  )
  storeRef.current = preloaded
  return Promise.race([
    waitImages.then(() => undefined),
    new Promise<void>((resolve) => {
      setTimeout(resolve, 3000)
    }),
  ])
}

export function InsightsPage({ isDevMode = false, reconnectKey = 0 }: { isDevMode?: boolean; reconnectKey?: number }) {
  const [state, setState] = useState<{ data: Insights | null; extended: ExtendedInsights | null; error: string }>({
    data: null,
    extended: null,
    error: '',
  })
  const [attempt, setAttempt] = useState(0)
  const preloadedRef = useRef<HTMLImageElement[]>([])
  const [lastReconnect, setLastReconnect] = useState(reconnectKey)
  if (lastReconnect !== reconnectKey) {
    setLastReconnect(reconnectKey)
    if (state.error) {
      setState({ data: null, extended: null, error: '' })
      setAttempt(attempt + 1)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([getInsights(controller.signal), getExtendedInsights(controller.signal)])
      .then(async ([data, extended]) => {
        if (controller.signal.aborted) return
        const galleryUrls = data.gradcam_gallery.map((item) => `/api/insights/files/${item.image}`)
        await preloadGalleryImages(galleryUrls, preloadedRef)
        if (!controller.signal.aborted) setState({ data, extended, error: '' })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ data: null, extended: null, error: error instanceof Error ? error.message : 'Không thể tải dữ liệu thí nghiệm.' })
        }
      })
    return () => controller.abort()
  }, [attempt])

  return (
    <>
      <header>
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Thống kê thực nghiệm &amp; Đánh giá mô hình</h1>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground sm:text-base">
          Toàn bộ chỉ số đối chiếu các kiến trúc (ResNet50, MobileNetV2, ResNet18, CNN_Scratch), thí nghiệm ablation màu sắc, ma trận nhầm lẫn và bộ ảnh Grad-CAM đều nạp trực tiếp từ kết quả thực nghiệm Kaggle v4.
        </p>
      </header>
      {state.error ? (
        <Card className="mt-6 border-destructive/50 bg-destructive-surface">
          <p role="alert" className="text-sm">{state.error}</p>
          <Button className="mt-4" variant="outline" onClick={() => { setState({ data: null, extended: null, error: '' }); setAttempt((n) => n + 1) }}>
            <RotateCcw size={18} aria-hidden="true" />Thử lại
          </Button>
        </Card>
      ) : state.data ? (
        <InsightsContent data={state.data} extended={state.extended} isDevMode={isDevMode} />
      ) : (
        <Card className="mt-6" aria-busy="true">
          <p role="status" className="mb-4 text-sm">Đang tải dữ liệu thí nghiệm…</p>
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="mt-5 h-40 w-full" />
        </Card>
      )}
    </>
  )
}
