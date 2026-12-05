import { Cpu, LoaderCircle, RefreshCw } from 'lucide-react'
import type { ModelInfo } from '../lib/api'
import { cn } from '../lib/utils'
import { Button } from './ui/button'
import { Card } from './ui/card'

const PRIMARY_MODEL_IDS = [
  'legacy_mobilenet_v2',
  'resnet50_finetune',
  'resnet18_finetune',
  'cnn_scratch',
] as const

const PRIMARY_ORDER = new Map<string, number>(PRIMARY_MODEL_IDS.map((id, idx) => [id, idx]))

export function shortModelName(model: Pick<ModelInfo, 'id' | 'name'> | null | undefined): string | null {
  if (!model) return null
  switch (model.id) {
    case 'legacy_mobilenet_v2':
      return 'MobileNetV2 (Mặc định)'
    case 'mobilenet_v2_finetune':
      return 'MobileNetV2 (Fine-tune)'
    case 'mobilenet_v2_head':
      return 'MobileNetV2 (Head)'
    case 'resnet50_finetune':
      return 'ResNet50 (Fine-tune)'
    case 'resnet50_head':
      return 'ResNet50 (Head)'
    case 'resnet18_finetune':
      return 'ResNet18 (Fine-tune)'
    case 'resnet18_head':
      return 'ResNet18 (Head)'
    case 'cnn_scratch':
      return 'CNN Scratch'
    default:
      return model.name
  }
}

export function ModelSelector({
  models,
  activeModelId,
  loading,
  switching,
  error,
  onSelect,
  onRetry,
  className,
}: {
  models: ModelInfo[]
  activeModelId: string | null
  loading: boolean
  switching: boolean
  error: string
  onSelect: (modelId: string) => void
  onRetry: () => void
  className?: string
}) {
  const active = models.find((model) => model.id === activeModelId) ?? null
  const primaryModels = models
    .filter((model) => PRIMARY_ORDER.has(model.id))
    .sort((a, b) => (PRIMARY_ORDER.get(a.id) ?? 99) - (PRIMARY_ORDER.get(b.id) ?? 99))
  const secondaryModels = models.filter((model) => !PRIMARY_ORDER.has(model.id))
  const useGroups = primaryModels.length > 0 && secondaryModels.length > 0

  return (
    <Card aria-label="Chọn mô hình nhận diện" className={cn('p-4 sm:p-5', className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Cpu size={18} aria-hidden="true" />
          </span>
          <div>
            <label htmlFor="active-model-select" className="block text-sm font-semibold">
              Mô hình AI đang dùng
            </label>
            <p className="text-xs text-muted-foreground">
              Đổi mô hình để so sánh trực tiếp cùng một ảnh
            </p>
          </div>
        </div>
        {switching && (
          <span role="status" className="inline-flex items-center gap-2 text-xs font-medium text-primary">
            <LoaderCircle size={15} className="motion-safe:animate-spin" aria-hidden="true" />
            Đang nạp mô hình…
          </span>
        )}
      </div>

      {loading && !models.length ? (
        <p className="mt-3 text-xs text-muted-foreground">Đang tải danh sách mô hình…</p>
      ) : error && !models.length ? (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-destructive/50 bg-destructive-surface p-3 text-sm">
          <span>{error}</span>
          <Button variant="outline" onClick={onRetry}>
            <RefreshCw size={14} aria-hidden="true" />Thử lại
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <select
            id="active-model-select"
            aria-label="Chọn mô hình nhận diện"
            value={activeModelId ?? ''}
            disabled={switching || models.length === 0}
            onChange={(event) => {
              const nextId = event.target.value
              if (nextId && nextId !== activeModelId) onSelect(nextId)
            }}
            className="min-h-11 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground disabled:opacity-60"
          >
            {useGroups ? (
              <>
                <optgroup label="4 mô hình chính (So sánh nghiên cứu)">
                  {primaryModels.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.name} ({model.size_mb} MB)
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Phiên bản trung gian / Head (Đối chứng)">
                  {secondaryModels.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.name} ({model.size_mb} MB)
                    </option>
                  ))}
                </optgroup>
              </>
            ) : (
              models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name} ({model.size_mb} MB)
                </option>
              ))
            )}
          </select>

          {active && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-full border border-border bg-lane px-2.5 py-0.5 tabular-nums">
                {active.num_classes} môn
              </span>
              <span className="rounded-full border border-border bg-lane px-2.5 py-0.5 tabular-nums">
                {active.size_mb} MB
              </span>
              <span className="basis-full leading-relaxed text-muted-foreground">{active.description}</span>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
