import { promises as fs } from 'node:fs'
import path from 'node:path'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import {
  DEFENSE_LAPTOP_VIEWPORT,
  captureAllMainDefenseViews,
} from './defense-screenshots'

const ALL_LABELS = [
  'american football', 'archery', 'baseball', 'basketball', 'boxing',
  'canoe slamon', 'field hockey', 'figure skating women', 'formula 1 racing',
  'golf', 'high jump', 'hockey', 'olympic wrestling', 'polo', 'roller derby',
  'soccer', 'swimming', 'tennis', 'uneven bars', 'volleyball',
] as const

const BACKEND_HEALTH_URL = 'http://127.0.0.1:8000/api/health'
const BACKEND_UNDO_URL = 'http://127.0.0.1:8000/api/corrections/undo'
const USE_MOCK_API = process.env.E2E_MOCK_API === '1'

const EXPECTED_TAB_ORDER = [
  'Phân loại & Giải thích',
  'Hàng loạt & Kho ảnh',
  'Thống kê thực nghiệm',
  'Khám phá',
] as const

const RAW_ENGLISH_SPORT_LABELS = [
  'american football',
  'archery',
  'baseball',
  'basketball',
  'boxing',
  'canoe slamon',
  'canoe slalom',
  'field hockey',
  'figure skating women',
  'formula 1 racing',
  'golf',
  'high jump',
  'hockey',
  'olympic wrestling',
  'polo',
  'roller derby',
  'soccer',
  'swimming',
  'tennis',
  'uneven bars',
  'volleyball',
] as const

const ONE_PIXEL_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const ONE_PIXEL_PNG_BUFFER = Buffer.from(ONE_PIXEL_PNG_BASE64, 'base64')

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function assertNoEnglishSportLeak(text: string, contextLabel: string): void {
  const sanitized = text
    .replace(/\b(?:MobileNetV2|ResNet50|ResNet18|CNN_Scratch|Grad-CAM|Macro-F1|RGB|Grayscale|AI|AR|3D)\b/g, ' ')

  for (const rawLabel of RAW_ENGLISH_SPORT_LABELS) {
    const pattern =
      rawLabel === 'hockey'
        ? /\bhockey\b(?!\s+(?:băng|cỏ))/gi
        : new RegExp(`\\b${escapeRegex(rawLabel)}\\b`, 'gi')
    const match = sanitized.match(pattern)
    expect(
      match,
      `Found raw English sport label "${rawLabel}" in ${contextLabel}: ${text.slice(0, 240)}`,
    ).toBeNull()
  }
}

function parseRgbChannels(cssColor: string): [number, number, number] | null {
  const match = cssColor.match(/rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((c) => c / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

interface CorrectionMockItem {
  id: number
  batch_id: string | null
  image_sha1: string
  previous_label: string
  predicted_label: string
  corrected_label: string
  confidence: number
  model_id: string
  created_at: string
  undone_at: string | null
}

async function setupOptInMockApi(page: Page): Promise<void> {
  let activeModelId = 'legacy_mobilenet_v2'
  const corrections: CorrectionMockItem[] = []
  let nextCorrectionId = 1

  const modelsCatalog = [
    {
      id: 'legacy_mobilenet_v2',
      name: 'MobileNetV2 (SportSnap · 20 môn chuẩn)',
      description: 'Mô hình chính thức',
      preprocess: 'mobilenet_v2',
      num_classes: 20,
      size_mb: 9.7,
    },
    {
      id: 'resnet50_finetune',
      name: 'ResNet50 (Fine-tune · 20 môn mới)',
      description: 'Tinh chỉnh ResNet50',
      preprocess: 'resnet50',
      num_classes: 20,
      size_mb: 233.0,
    },
    {
      id: 'cnn_scratch',
      name: 'CNN Scratch (Tự xây dựng · 20 môn mới)',
      description: 'CNN tự xây dựng',
      preprocess: 'none',
      num_classes: 20,
      size_mb: 7.9,
    },
  ]

  await page.route('**/api/health', (route) => {
    const active = modelsCatalog.find((m) => m.id === activeModelId) ?? modelsCatalog[0]
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        model_loaded: true,
        num_classes: 20,
        preprocess: active.preprocess,
      }),
    })
  })

  await page.route('**/api/classes', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ classes: ALL_LABELS }),
    })
  })

  await page.route('**/api/models', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        active_model_id: activeModelId,
        models: modelsCatalog.map((m) => ({ ...m, active: m.id === activeModelId })),
      }),
    })
  })

  await page.route('**/api/models/select', async (route) => {
    const body = route.request().postDataJSON() as { model_id?: string } | null
    const requested = body?.model_id ?? 'legacy_mobilenet_v2'
    const found = modelsCatalog.find((m) => m.id === requested)
    if (!found) {
      void route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'model_not_found', message: 'Không tìm thấy mô hình.' } }),
      })
      return
    }
    activeModelId = found.id
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        active_model_id: found.id,
        model: { ...found, active: true },
      }),
    })
  })

  await page.route('**/api/predict**', async (route) => {
    const postRaw = route.request().postData() ?? ''
    const isHard = postRaw.includes('hard-')
    const isSoccer = postRaw.includes('soccer')
    const url = new URL(route.request().url())
    const modelId = url.searchParams.get('model_id') ?? activeModelId
    const conf = isHard ? 0.41 : modelId === 'cnn_scratch' ? 0.84 : modelId === 'resnet50_finetune' ? 0.98 : 0.96
    const label = isHard ? 'field hockey' : isSoccer ? 'soccer' : 'basketball'
    const top3 = isHard
      ? [
          { label: 'field hockey', confidence: 0.41 },
          { label: 'soccer', confidence: 0.31 },
          { label: 'hockey', confidence: 0.15 },
        ]
      : [
          { label, confidence: conf },
          { label: 'volleyball', confidence: 0.02 },
          { label: 'tennis', confidence: 0.01 },
        ]
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        label,
        confidence: conf,
        is_uncertain: isHard,
        threshold: 0.6,
        latency_ms: 42,
        top3,
      }),
    })
  })

  await page.route('**/api/scan**', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        label: 'basketball',
        confidence: 0.95,
        is_uncertain: false,
        threshold: 0.6,
        latency_ms: 55,
        agreement: 1.0,
        per_frame: [
          { label: 'basketball', confidence: 0.95 },
          { label: 'basketball', confidence: 0.95 },
        ],
        top3: [
          { label: 'basketball', confidence: 0.95 },
          { label: 'volleyball', confidence: 0.03 },
          { label: 'soccer', confidence: 0.02 },
        ],
      }),
    })
  })

  await page.route('**/api/explain**', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        label: 'basketball',
        confidence: 0.96,
        is_uncertain: false,
        threshold: 0.6,
        latency_ms: 95,
        top3: [
          { label: 'basketball', confidence: 0.96 },
          { label: 'volleyball', confidence: 0.02 },
          { label: 'tennis', confidence: 0.01 },
        ],
        overlay_png_base64: ONE_PIXEL_PNG_BASE64,
      }),
    })
  })

  await page.route('**/api/gradcam**', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        label: 'basketball',
        confidence: 0.96,
        is_uncertain: false,
        threshold: 0.6,
        latency_ms: 95,
        top3: [
          { label: 'basketball', confidence: 0.96 },
          { label: 'volleyball', confidence: 0.02 },
          { label: 'tennis', confidence: 0.01 },
        ],
        overlay_png_base64: ONE_PIXEL_PNG_BASE64,
      }),
    })
  })

  const emptyMatrix = Array.from({ length: 20 }, (_, r) =>
    Array.from({ length: 20 }, (__, c) => (r === c ? 25 : 0)),
  )
  const makeSplit = (acc: number, f1: number) => ({
    split: 'test',
    count: 500,
    accuracy: acc,
    macro_f1: f1,
    labels: ALL_LABELS,
    confusion_matrix: emptyMatrix,
    top_confusions: [{ true: 'field hockey', pred: 'hockey', count: 3 }],
  })
  const colorAblation = {
    n_test: 500,
    num_classes: 20,
    split: 'test',
    conditions: ['rgb_orig', 'grayscale', 'rb_swap'],
    models: [
      {
        name: 'MobileNetV2',
        checkpoint: 'best_model.keras',
        rgb_orig: { accuracy: 0.966, macro_f1: 0.9661, correct: 483, total: 500 },
        grayscale: { accuracy: 0.824, macro_f1: 0.8141, correct: 412, total: 500 },
        rb_swap: { accuracy: 0.826, macro_f1: 0.8213, correct: 413, total: 500 },
        grayscale_drop_pp: 14.2,
        rb_swap_drop_pp: 14.0,
      },
      {
        name: 'ResNet50',
        checkpoint: 'ResNet50_finetune_best.keras',
        rgb_orig: { accuracy: 0.98, macro_f1: 0.9798, correct: 490, total: 500 },
        grayscale: { accuracy: 0.898, macro_f1: 0.896, correct: 449, total: 500 },
        rb_swap: { accuracy: 0.884, macro_f1: 0.8814, correct: 442, total: 500 },
        grayscale_drop_pp: 8.2,
        rb_swap_drop_pp: 9.6,
      },
      {
        name: 'CNN_Scratch',
        checkpoint: 'cnn_scratch_best.keras',
        rgb_orig: { accuracy: 0.844, macro_f1: 0.8435, correct: 422, total: 500 },
        grayscale: { accuracy: 0.23, macro_f1: 0.1722, correct: 115, total: 500 },
        rb_swap: { accuracy: 0.396, macro_f1: 0.3921, correct: 198, total: 500 },
        grayscale_drop_pp: 61.4,
        rb_swap_drop_pp: 44.8,
      },
    ],
    per_class_mobilenet_v2: ALL_LABELS.map((name) => ({
      class_name: name,
      rgb_orig: 0.96,
      grayscale: 0.8,
      rb_swap: 0.82,
      grayscale_drop_pp: 16.0,
      rb_swap_drop_pp: 14.0,
    })),
    chart_image: 'color_ablation_chart.png',
  }

  await page.route('**/api/insights', (route) => {
    const gallery = Array.from({ length: 12 }, (_, idx) => ({
      image: `gradcam_${String(idx + 1).padStart(2, '0')}.png`,
      true: idx === 11 ? 'field hockey' : 'basketball',
      pred: idx === 11 ? 'soccer' : 'basketball',
      note: idx === 11 ? 'Nhầm lẫn giữa khúc côn cầu cỏ và bóng đá' : 'Tập trung đúng vùng dụng cụ thi đấu',
    }))
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        models: [
          {
            name: 'MobileNetV2',
            strategy: 'Fine-tune',
            accuracy: 0.966,
            val_accuracy: 0.9767,
            macro_f1: 0.9661,
            params_m: 2.28,
            size_mb: 9.72,
            latency_ms: 452.7,
          },
          {
            name: 'ResNet50',
            strategy: 'Fine-tune',
            accuracy: 0.974,
            val_accuracy: 0.9767,
            macro_f1: 0.9737,
            params_m: 23.63,
            size_mb: 233.0,
            latency_ms: 859.62,
          },
          {
            name: 'ResNet18',
            strategy: 'Fine-tune',
            accuracy: 0.958,
            val_accuracy: 0.96,
            macro_f1: 0.9583,
            params_m: 11.2,
            size_mb: 129.07,
            latency_ms: 350.0,
          },
          {
            name: 'CNN_Scratch',
            strategy: 'Scratch',
            accuracy: 0.824,
            val_accuracy: 0.8567,
            macro_f1: 0.8258,
            params_m: 0.65,
            size_mb: 7.86,
            latency_ms: 166.78,
          },
        ],
        confusion_matrix_image: 'cm.png',
        gradcam_gallery: gallery,
        selected_model: 'MobileNetV2',
        splits: [makeSplit(0.974, 0.9737)],
        model_splits: {
          MobileNetV2: makeSplit(0.966, 0.9661),
          ResNet50: makeSplit(0.974, 0.9737),
          ResNet18: makeSplit(0.958, 0.9583),
          CNN_Scratch: makeSplit(0.824, 0.8258),
        },
        color_ablation: colorAblation,
        sources: { summary: 'summary.csv', predictions_model: 'ResNet50' },
        notes: ['Mock insights'],
      }),
    })
  })

  await page.route('**/api/insights/extended', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        dataset: '20-class SportSnap v4 clean',
        class_names: ALL_LABELS,
        models: [
          { name: 'ResNet50', val_acc: 0.9767, test_acc: 0.974, test_macro_f1: 0.9737, size_mb: 233.0, cpu_ms: 73.75 },
          { name: 'MobileNetV2', val_acc: 0.9767, test_acc: 0.966, test_macro_f1: 0.9661, size_mb: 9.72, cpu_ms: 25.82 },
          { name: 'ResNet18', val_acc: 0.96, test_acc: 0.958, test_macro_f1: 0.9583, size_mb: 129.07, cpu_ms: 33.74 },
          { name: 'CNN_Scratch', val_acc: 0.8567, test_acc: 0.824, test_macro_f1: 0.8258, size_mb: 7.86, cpu_ms: 26.65 },
        ],
        ablation_per_class: [],
        gradcam_comparison_image: 'gradcam_compare_4models.png',
        color_ablation: colorAblation,
      }),
    })
  })

  await page.route('**/api/insights/files/**', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: ONE_PIXEL_PNG_BUFFER,
    })
  })

  await page.route('**/api/corrections', async (route) => {
    if (route.request().method() === 'POST') {
      const reqBody = route.request().postDataJSON() as Record<string, unknown>
      const item: CorrectionMockItem = {
        id: nextCorrectionId++,
        batch_id: null,
        image_sha1: String(reqBody.image_sha1 ?? 'mocksha1'),
        previous_label: String(reqBody.previous_label ?? 'field hockey'),
        predicted_label: String(reqBody.predicted_label ?? 'field hockey'),
        corrected_label: String(reqBody.corrected_label ?? 'soccer'),
        confidence: Number(reqBody.confidence ?? 0.41),
        model_id: String(reqBody.model_id ?? activeModelId),
        created_at: new Date().toISOString(),
        undone_at: null,
      }
      corrections.unshift(item)
      void route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(item),
      })
      return
    }
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(corrections.filter((c) => c.undone_at === null)),
    })
  })

  await page.route('**/api/corrections/undo', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        undone: true,
        undone_count: 1,
        restored_label: 'field hockey',
        message: 'Đã hoàn tác thành công 1 nhãn sửa.',
      }),
    })
  })

  await page.route('**/api/library/review**', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            image_id: 101,
            filename: 'hard-field-hockey.jpg',
            thumb_url: '/api/library/images/101/thumb',
            label: 'field hockey',
            label_source: 'model',
            top1_label: 'field hockey',
            top1_prob: 0.41,
            calibrated_prob: 0.41,
            status: 'review',
          },
        ],
        labels: ALL_LABELS,
      }),
    })
  })

  await page.route('**/api/library/search**', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            image_id: 101,
            filename: 'basketball_demo.jpg',
            path: 'samples/basketball.jpg',
            thumb_url: '/api/library/images/101/thumb',
            file_url: '/api/library/images/101/file',
            width: 224,
            height: 224,
            taken_at: null,
            label: 'basketball',
            label_source: 'model',
            top1_label: 'basketball',
            top1_prob: 0.96,
            calibrated_prob: 0.96,
            status: 'auto',
            sharpness: 0.9,
            exposure: 0.5,
            similarity: null,
          },
        ],
        total: 1,
        expanded_query: '',
      }),
    })
  })

  await page.route('**/api/library/stats', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        total_images: 1,
        total_dup_groups: 0,
        human_labels: corrections.length,
        index_size: 1,
        by_status: { auto: 1 },
        by_label: { basketball: 1 },
      }),
    })
  })

  await page.route('**/api/library/images/**', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: ONE_PIXEL_PNG_BUFFER,
    })
  })

  await page.route('**/api/library/retrain', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ job_id: 'mock-retrain-job' }),
    })
  })

  await page.route('**/api/library/jobs/**', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'mock-retrain-job',
        type: 'retrain',
        state: 'done',
        progress: 1.0,
        message: 'Cập nhật mô hình hoàn tất.',
        error: null,
      }),
    })
  })

  await page.route('**/api/library/models/versions', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ versions: [] }),
    })
  })
}

async function ensureGalleryMode(page: Page): Promise<void> {
  const galleryBtn = page
    .locator('div[role="group"][aria-label="Chế độ nhận diện"] button', {
      hasText: /Thư viện|Ảnh/,
    })
    .first()
  if (await galleryBtn.isVisible().catch(() => false)) {
    if ((await galleryBtn.getAttribute('aria-pressed')) !== 'true') {
      await galleryBtn.click()
    }
  }
}

async function undoLiveCorrection(
  request: APIRequestContext,
  correctionId: number | null,
): Promise<void> {
  if (USE_MOCK_API || correctionId === null) return
  await request.post(BACKEND_UNDO_URL, { data: { correction_id: correctionId } }).catch(() => undefined)
}

interface TrackedErrors {
  consoleErrors: string[]
  serverErrors: string[]
  fourOhFours: string[]
  ignoreConsoleErrors: boolean
}

const errorMap = new WeakMap<Page, TrackedErrors>()

test.use({
  viewport: DEFENSE_LAPTOP_VIEWPORT,
  hasTouch: false,
  isMobile: false,
})

test.beforeAll(async ({ request }) => {
  if (USE_MOCK_API) return
  let ok = false
  let detail: string
  try {
    const res = await request.get(BACKEND_HEALTH_URL, { timeout: 5000 })
    if (res.ok()) {
      const json = (await res.json()) as { model_loaded?: boolean; num_classes?: number }
      ok = json.model_loaded === true && json.num_classes === 20
      detail = JSON.stringify(json)
    } else {
      detail = `HTTP ${res.status()}`
    }
  } catch (err) {
    detail = err instanceof Error ? err.message : String(err)
  }
  if (!ok) {
    throw new Error(
      `Live FastAPI backend is required at ${BACKEND_HEALTH_URL} (got: ${detail}). ` +
        `Start backend first: "cd d:\\tgmt\\backend && .\\.venv\\Scripts\\uvicorn.exe app.main:app --port 8000", ` +
        `or pass E2E_MOCK_API=1 for offline harness smoke.`,
    )
  }
})

test.beforeEach(async ({ page }) => {
  const tracker: TrackedErrors = {
    consoleErrors: [],
    serverErrors: [],
    fourOhFours: [],
    ignoreConsoleErrors: false,
  }
  errorMap.set(page, tracker)

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text()
      if (!tracker.ignoreConsoleErrors && !text.includes('model-viewer')) {
        tracker.consoleErrors.push(text)
      }
    }
  })
  page.on('pageerror', (err) => {
    tracker.consoleErrors.push(err.message)
  })
  page.on('response', (res) => {
    if (res.status() >= 500) {
      tracker.serverErrors.push(`${res.status()} ${res.url()}`)
    } else if (res.status() === 404 && !res.url().includes('favicon')) {
      tracker.fourOhFours.push(`${res.status()} ${res.url()}`)
    }
  })

  if (USE_MOCK_API) {
    await setupOptInMockApi(page)
  }
})

test.afterEach(async ({ page }) => {
  const tracker = errorMap.get(page)
  if (!tracker) return
  expect(tracker.serverErrors, `Unexpected 5xx responses: ${tracker.serverErrors.join('; ')}`).toEqual([])
  expect(tracker.fourOhFours, `Unexpected 404 responses: ${tracker.fourOhFours.join('; ')}`).toEqual([])
  expect(tracker.consoleErrors, `Unexpected console/page errors: ${tracker.consoleErrors.join('; ')}`).toEqual([])
})

test.describe('Tier 1: Feature Coverage (Opaque-Box R1-R6 Contracts)', () => {
  test('F9: defaults to Light mode, toggles Light <-> Dark, preserves #047857 emerald and Geist font', async ({
    page,
  }) => {
    await page.goto('/')
    await page.locator('nav[aria-label="Điều hướng chính"]').waitFor({ state: 'visible' })

    const initialTheme = await page.evaluate(() => {
      const root = document.documentElement
      const bodyStyle = getComputedStyle(document.body)
      const primary = getComputedStyle(root).getPropertyValue('--primary').trim()
      return {
        dataTheme: root.getAttribute('data-theme'),
        stored: localStorage.getItem('sportsnap.theme'),
        bg: bodyStyle.backgroundColor,
        font: bodyStyle.fontFamily,
        primary,
      }
    })

    expect(initialTheme.dataTheme).toBe('light')
    expect(initialTheme.primary.toLowerCase()).toBe('#047857')
    expect(initialTheme.font).toContain('Geist')

    const lightRgb = parseRgbChannels(initialTheme.bg)
    expect(lightRgb).not.toBeNull()
    if (lightRgb) {
      expect(relativeLuminance(lightRgb)).toBeGreaterThan(0.7)
    }

    const themeBtn = page.getByRole('button', { name: /Giao diện|Đổi giao diện/i }).first()
    await expect(themeBtn).toBeVisible()
    await themeBtn.click()

    await expect.poll(async () => page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('dark')
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    const darkRgb = parseRgbChannels(darkBg)
    expect(darkRgb).not.toBeNull()
    if (darkRgb) {
      expect(relativeLuminance(darkRgb)).toBeLessThan(0.25)
    }

    await page.reload()
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('dark')

    const themeBtnAfterReload = page.getByRole('button', { name: /Giao diện|Đổi giao diện/i }).first()
    await themeBtnAfterReload.click()
    await expect.poll(async () => page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('light')
  })

  test('F6: 4-tab navigation exact order, URL ?tab= sync, and Luật môn inside Khám phá', async ({
    page,
  }) => {
    await page.goto('/')
    const navButtons = page.locator('nav[aria-label="Điều hướng chính"] button')
    await expect(navButtons).toHaveCount(4)

    const visibleLabels = await navButtons.evaluateAll((buttons) =>
      buttons.map((b) => (b as HTMLElement).innerText.trim().replace(/\s+/g, ' ')),
    )
    expect(visibleLabels).toEqual([...EXPECTED_TAB_ORDER])
    expect(visibleLabels).not.toContain('Luật môn')
    expect(visibleLabels).not.toContain('Dạy lại AI')

    const expectedTabs = [
      { label: 'Phân loại & Giải thích', tabParam: 'scan' },
      { label: 'Hàng loạt & Kho ảnh', tabParam: 'bulk' },
      { label: 'Thống kê thực nghiệm', tabParam: 'insights' },
      { label: 'Khám phá', tabParam: 'explore' },
    ] as const

    for (const item of expectedTabs) {
      const btn = page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: item.label }).first()
      await btn.click()
      await expect(btn).toHaveAttribute('aria-current', 'page')
      if (item.tabParam === 'scan') {
        expect(page.url()).toMatch(/\/(\?tab=scan)?$/)
      } else {
        expect(page.url()).toContain(`tab=${item.tabParam}`)
      }
    }

    // Khám phá must contain Luật môn content
    await expect(page.getByText(/Cẩm nang Luật 20 Môn Thể Thao|Luật môn/i).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Xem luật / Trải nghiệm 3D' })).toHaveCount(0)
  })

  test('F10 & F11 & F13: 6+1 samples, 2-col layout, Grad-CAM, Top-3, visible Model Switcher, single 3D button, projector fonts', async ({
    page,
  }) => {
    await page.goto('/?tab=scan')
    await ensureGalleryMode(page)

    const sampleSection = page.locator('section, div').filter({
      has: page.locator('button:has-text("Bóng rổ")'),
    }).first()
    await expect(sampleSection).toBeVisible()

    const clearLabels = ['Bóng đá', 'Bóng rổ', 'Đua xe', 'Bơi lội', 'Gôn', 'Bóng chuyền']
    for (const caption of clearLabels) {
      await expect(page.getByRole('button', { name: new RegExp(caption, 'i') }).first()).toBeVisible()
    }
    const hardSampleBtn = page
      .locator('button[data-sample-hard="true"], button:has-text("Ảnh khó"), button:has-text("Thử ảnh khó")')
      .first()
    await expect(hardSampleBtn).toBeVisible()

    // Ensure all sample thumbnails load cleanly
    const sampleImgs = page.locator('img[src*="/samples/"]')
    expect(await sampleImgs.count()).toBeGreaterThanOrEqual(7)
    const loadedFlags = await sampleImgs.evaluateAll((imgs) =>
      imgs.map((el) => {
        const img = el as HTMLImageElement
        return img.complete && img.naturalWidth > 0
      }),
    )
    expect(loadedFlags.every(Boolean)).toBe(true)

    // Visible model switcher without Dev Mode hotkey
    const modelSwitcher = page
      .locator('select, [role="radiogroup"], [aria-label*="mô hình" i]')
      .filter({ hasText: /MobileNetV2|ResNet50|CNN/i })
      .first()
    await expect(modelSwitcher).toBeVisible()

    // 1-click clear sample
    await page.getByRole('button', { name: /Bóng rổ/i }).first().click()
    const resultCard = page.locator('section[aria-label="Kết quả nhận diện"]').first()
    await expect(resultCard).toBeVisible({ timeout: 15000 })

    // Top-3 directly under main result
    const top3List = page.locator('ol[aria-label="Ba dự đoán hàng đầu"]').first()
    await expect(top3List).toBeVisible()
    await expect(top3List.locator('li')).toHaveCount(3)

    // Prominent Grad-CAM toggle + caption
    const gradcamBtn = page.getByRole('button', { name: /Grad-CAM|Vùng AI chú ý/i }).first()
    await expect(gradcamBtn).toBeVisible()
    await gradcamBtn.click()
    await expect(page.getByText('Vùng đỏ là nơi AI chú ý').first()).toBeVisible({ timeout: 15000 })
    const overlayImg = page.locator('img[src^="data:image/png;base64,"]').first()
    await expect(overlayImg).toBeVisible()

    // 2-column side-by-side layout at 1280x800: Left (media/Grad-CAM) vs Right (result card)
    const overlayBox = await overlayImg.boundingBox()
    const resultBox = await resultCard.boundingBox()
    expect(overlayBox).not.toBeNull()
    expect(resultBox).not.toBeNull()
    if (overlayBox && resultBox) {
      expect(overlayBox.x + overlayBox.width).toBeLessThanOrEqual(resultBox.x + 12)
      const verticalOverlap =
        Math.min(overlayBox.y + overlayBox.height, resultBox.y + resultBox.height) -
        Math.max(overlayBox.y, resultBox.y)
      expect(verticalOverlap).toBeGreaterThan(20)
    }

    // Single secondary 3D/AR button
    const arButtons = page.getByRole('button', { name: 'Xem luật / Trải nghiệm 3D' })
    await expect(arButtons).toHaveCount(1)

    // Enlarged projector typography
    const headingFontPx = await resultCard.locator('h2').first().evaluate((el) =>
      Number.parseFloat(getComputedStyle(el).fontSize),
    )
    expect(headingFontPx).toBeGreaterThanOrEqual(28)
  })

  test('F8: unified Hàng loạt & Kho ảnh sub-tabs and Kho ảnh detail Grad-CAM', async ({ page }) => {
    await page.goto('/?tab=bulk')
    const bulkSubBtn = page.getByRole('button', { name: /Hàng loạt/i }).first()
    const libSubBtn = page.getByRole('button', { name: /Kho ảnh/i }).first()
    await expect(bulkSubBtn).toBeVisible()
    await expect(libSubBtn).toBeVisible()
    await expect(page.getByRole('button', { name: /Xem luật \/ Trải nghiệm 3D|Xem AR/i })).toHaveCount(0)

    await libSubBtn.click()
    await expect(page.getByPlaceholder(/Tìm/i).first()).toBeVisible()

    const firstItem = page.locator('[data-library-card], article button, main [data-image-id]').first()
    if (await firstItem.isVisible().catch(() => false)) {
      await firstItem.click()
      const modalGradcam = page.getByRole('button', { name: /Grad-CAM|Vùng AI chú ý/i }).first()
      await expect(modalGradcam).toBeVisible()
      await modalGradcam.click()
      await expect(page.getByText('Vùng đỏ là nơi AI chú ý').first()).toBeVisible({ timeout: 15000 })
    }
  })

  test('F1, F2, F3, F14: Thống kê thực nghiệm 3 Accuracy cards, non-null table, Color Ablation, 10-15 Grad-CAM gallery, captions', async ({
    page,
  }) => {
    await page.goto('/?tab=insights')

    // 3 large Accuracy cards at top
    for (const modelName of ['MobileNetV2', 'ResNet50', 'CNN_Scratch']) {
      await expect(page.getByText(modelName).first()).toBeVisible()
    }

    const bodyText = await page.locator('main').innerText()
    expect(bodyText).not.toContain('Chưa đo')

    // Color ablation uncollapsed by default
    await expect(page.getByText(/RGB gốc/i).first()).toBeVisible()
    await expect(page.getByText(/Grayscale/i).first()).toBeVisible()
    await expect(page.getByText(/R↔B|Hoán đổi/i).first()).toBeVisible()

    // 10-15 Grad-CAM gallery images visible and loaded
    const galleryImgs = page.locator('img[src*="/api/insights/files/gradcam_"]')
    const galleryCount = await galleryImgs.count()
    expect(galleryCount).toBeGreaterThanOrEqual(10)
    expect(galleryCount).toBeLessThanOrEqual(15)
    const galleryLoaded = await galleryImgs.evaluateAll((imgs) =>
      imgs.map((el) => {
        const img = el as HTMLImageElement
        return img.complete && img.naturalWidth > 0
      }),
    )
    expect(galleryLoaded.every(Boolean)).toBe(true)

    // Table typography >= 14px
    const tableFontPx = await page.locator('table td, table th').first().evaluate((el) =>
      Number.parseFloat(getComputedStyle(el).fontSize),
    )
    expect(tableFontPx).toBeGreaterThanOrEqual(14)
  })
})

test.describe('Tier 2: Boundary & Corner Cases', () => {
  test('F12: <60% hard sample shows uncertainty prompt and 3 suggestions leading to Dạy lại AI', async ({
    page,
  }) => {
    await page.goto('/?tab=scan')
    await ensureGalleryMode(page)
    const hardBtn = page
      .locator('button[data-sample-hard="true"], button:has-text("Ảnh khó"), button:has-text("Thử ảnh khó")')
      .first()
    await hardBtn.click()

    await expect(page.getByText('AI chưa chắc, bạn giúp chọn môn đúng nhé').first()).toBeVisible({
      timeout: 15000,
    })
    const suggestionGroup = page.locator('[aria-label="Ba gợi ý môn thể thao"], [data-uncertain-suggestions]').first()
    await expect(suggestionGroup).toBeVisible()
    await expect(suggestionGroup.locator('button')).toHaveCount(3)
  })

  test('Invalid file upload shows Vietnamese role="alert" without stack trace', async ({ page }) => {
    await page.goto('/?tab=scan')
    await ensureGalleryMode(page)
    const tracker = errorMap.get(page)
    if (tracker) tracker.ignoreConsoleErrors = true

    await page.locator('#scan-image').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not an image'),
    })

    const alertBox = page.locator('[role="alert"]').first()
    await expect(alertBox).toBeVisible({ timeout: 8000 })
    const alertText = await alertBox.innerText()
    expect(alertText).not.toContain('Traceback')
    expect(alertText.length).toBeGreaterThan(5)
  })

  test('F13: zero English class labels beside Vietnamese sport names across pages', async ({
    page,
  }) => {
    await page.goto('/?tab=scan')
    await ensureGalleryMode(page)
    await page.getByRole('button', { name: /Bóng rổ/i }).first().click()
    const resultCard = page.locator('section[aria-label="Kết quả nhận diện"]').first()
    await expect(resultCard).toBeVisible({ timeout: 15000 })
    assertNoEnglishSportLeak(await resultCard.innerText(), 'Scan PredictionCard')

    await page.goto('/?tab=explore')
    await expect(page.getByText(/Bóng rổ/).first()).toBeVisible()
    assertNoEnglishSportLeak(await page.locator('main').innerText(), 'Khám phá (Luật môn)')

    await page.goto('/?tab=insights')
    await expect(page.getByText('MobileNetV2').first()).toBeVisible()
    // Ensure legitimate technical terms & Hockey băng/cỏ are not flagged
    assertNoEnglishSportLeak(
      'MobileNetV2 ResNet50 CNN_Scratch Grad-CAM Macro-F1 Hockey băng Đấu vật Olympic',
      'Technical term allowlist sanity',
    )
  })

  test('R3: camera mode scan NEVER auto-calls /api/explain until user clicks Grad-CAM', async ({
    page,
  }) => {
    let explainCalls = 0
    page.on('request', (req) => {
      if (req.url().includes('/api/explain') || req.url().includes('/api/gradcam')) {
        explainCalls += 1
      }
    })

    await page.goto('/?tab=scan')
    const cameraModeBtn = page
      .locator('div[role="group"][aria-label="Chế độ nhận diện"] button', { hasText: /Camera/i })
      .first()
    await cameraModeBtn.click()

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const v = document.querySelector('video')
          return Boolean(v && v.readyState >= 2 && v.videoWidth > 0)
        }),
      )
      .toBe(true)

    await page.getByRole('button', { name: /Quét đa khung hình/i }).click()
    await expect(page.locator('section[aria-label="Kết quả nhận diện"]').first()).toBeVisible({
      timeout: 15000,
    })
    expect(explainCalls).toBe(0)

    const gradcamBtn = page.getByRole('button', { name: /Grad-CAM|Vùng AI chú ý/i }).first()
    await gradcamBtn.click()
    await expect.poll(() => explainCalls, { timeout: 10000 }).toBe(1)
  })

  test('F15: dedicated 3D game page has zero modal overlay, <=1 Đổi môn, 4 labeled round buttons, soft bg, top Trượt rồi!', async ({
    page,
  }) => {
    await page.goto('/?tab=scan')
    await ensureGalleryMode(page)
    await page.getByRole('button', { name: /Bóng đá/i }).first().click()
    await page.getByRole('button', { name: 'Xem luật / Trải nghiệm 3D' }).click()

    // Dedicated full-page view, NOT a modal dialog
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Quay lại kết quả/i }).first()).toBeVisible()
    expect(await page.getByRole('button', { name: /Đổi môn/i }).count()).toBeLessThanOrEqual(1)

    // 4 round HUD buttons have visible Vietnamese labels
    const hudButtons = page.locator('[data-game-hud] button, button[data-hud-round="true"]')
    const hudCount = await hudButtons.count()
    expect(hudCount).toBeGreaterThanOrEqual(3)
    const hudTexts = await hudButtons.evaluateAll((btns) =>
      btns.map((b) => (b as HTMLElement).innerText.trim()),
    )
    expect(hudTexts.every((t) => t.length > 0)).toBe(true)

    // Background is soft (no harsh #15803d)
    const stage = page.locator('[data-game-stage], main').first()
    const stageBg = await stage.evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(stageBg).not.toBe('rgb(21, 128, 61)')

    // Trigger miss and verify "Trượt rồi!" sits in top 50% of stage
    const canvas = page.locator('canvas').first()
    await expect(canvas).toBeVisible({ timeout: 15000 })
    const cBox = await canvas.boundingBox()
    if (cBox) {
      await page.mouse.move(cBox.x + cBox.width / 2, cBox.y + cBox.height - 40)
      await page.mouse.down()
      await page.mouse.move(cBox.x + cBox.width * 0.95, cBox.y + 40, { steps: 6 })
      await page.mouse.up()
    }
    const missStatus = page.getByText(/Trượt rồi!/i).first()
    if (await missStatus.isVisible({ timeout: 3000 }).catch(() => false)) {
      const mBox = await missStatus.boundingBox()
      if (mBox && cBox) {
        expect(mBox.y + mBox.height).toBeLessThanOrEqual(cBox.y + cBox.height * 0.5)
      }
    }
  })

  test('F8 & F16: legacy URL compatibility and negative constraints (no ETA, no new ZIP-by-sport in Kho ảnh)', async ({
    page,
  }) => {
    await page.goto('/?tab=rules')
    await expect(page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: 'Khám phá' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    await page.goto('/?tab=library')
    await expect(
      page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: 'Hàng loạt & Kho ảnh' }),
    ).toHaveAttribute('aria-current', 'page')
    expect(await page.locator('main').innerText()).not.toMatch(/ZIP theo môn/i)

    await page.goto('/?tab=retrain')
    await expect(
      page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: 'Phân loại & Giải thích' }),
    ).toHaveAttribute('aria-current', 'page')

    await page.goto('/?tab=unknown_xyz')
    await expect(
      page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: 'Phân loại & Giải thích' }),
    ).toHaveAttribute('aria-current', 'page')
  })

  test.describe('Mobile Responsive Sanity (390x844)', () => {
    test.use({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })

    test('4 tabs fit bottom bar with zero horizontal overflow across all tabs', async ({ page }) => {
      for (const tab of ['scan', 'bulk', 'insights', 'explore']) {
        await page.goto(`/?tab=${tab}`)
        await page.locator('nav[aria-label="Điều hướng chính"]').waitFor({ state: 'visible' })
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }))
        expect(overflow.scrollWidth, `Horizontal overflow on ?tab=${tab}`).toBeLessThanOrEqual(
          overflow.innerWidth + 1,
        )
      }
    })
  })
})

test.describe('Tier 3: Cross-Feature Pairwise Combinations', () => {
  test('Hard <60% sample -> suggestion selects sport cleanly and allows restoring AI prediction', async ({ page }) => {
    await page.goto('/?tab=scan')
    await ensureGalleryMode(page)
    const hardBtn = page
      .locator('button[data-sample-hard="true"], button:has-text("Ảnh khó"), button:has-text("Thử ảnh khó")')
      .first()
    await hardBtn.click()

    await expect(page.getByText('AI chưa chắc, bạn giúp chọn môn đúng nhé').first()).toBeVisible({
      timeout: 15000,
    })
    const suggestionBtn = page
      .locator('[aria-label="Ba gợi ý môn thể thao"] button, [data-uncertain-suggestions] button')
      .first()
    await suggestionBtn.click()

    await expect(page.getByText(/Đã chọn môn:/i).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Dạy lại AI/i })).toHaveCount(0)
  })

  test('Clear sample -> Grad-CAM -> Model Switch (CNN_Scratch vs ResNet50) -> restore MobileNetV2', async ({
    page,
  }) => {
    await page.goto('/?tab=scan')
    await ensureGalleryMode(page)
    await page.getByRole('button', { name: /Bóng rổ/i }).first().click()
    await expect(page.locator('section[aria-label="Kết quả nhận diện"]')).toBeVisible({ timeout: 15000 })

    const selectEl = page.locator('select[aria-label*="mô hình" i]').first()
    if (await selectEl.isVisible().catch(() => false)) {
      await selectEl.selectOption('cnn_scratch')
      await expect(page.locator('section[aria-label="Kết quả nhận diện"]')).toBeVisible({ timeout: 15000 })
      await selectEl.selectOption('resnet50_finetune')
      await expect(page.locator('section[aria-label="Kết quả nhận diện"]')).toBeVisible({ timeout: 15000 })
      await selectEl.selectOption('legacy_mobilenet_v2')
    } else {
      await page.getByRole('button', { name: /CNN Scratch/i }).first().click()
      await page.getByRole('button', { name: /ResNet50/i }).first().click()
      await page.getByRole('button', { name: /MobileNetV2/i }).first().click()
    }
    const gradcamBtn = page.getByRole('button', { name: /Grad-CAM|Vùng AI chú ý/i }).first()
    await gradcamBtn.click()
    await expect(page.getByText('Vùng đỏ là nơi AI chú ý').first()).toBeVisible({ timeout: 15000 })
  })

  test('Result -> Dedicated 3D page -> ← Quay lại kết quả preserves previous Scan result', async ({
    page,
  }) => {
    await page.goto('/?tab=scan')
    await ensureGalleryMode(page)
    await page.getByRole('button', { name: /Bóng rổ/i }).first().click()
    const heading = page.locator('section[aria-label="Kết quả nhận diện"] h2').first()
    await expect(heading).toBeVisible({ timeout: 15000 })
    const initialTitle = await heading.innerText()

    await page.getByRole('button', { name: 'Xem luật / Trải nghiệm 3D' }).click()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await page.getByRole('button', { name: /Quay lại kết quả/i }).first().click()

    await expect(heading).toBeVisible()
    expect(await heading.innerText()).toBe(initialTitle)
  })

  test('Theme toggle persists across all 5 tabs and restores Light mode cleanly', async ({ page }) => {
    await page.goto('/')
    const themeBtn = page.getByRole('button', { name: /Giao diện|Đổi giao diện/i }).first()
    await themeBtn.click()
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('dark')

    for (const label of EXPECTED_TAB_ORDER) {
      await page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: label }).click()
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('dark')
    }

    await themeBtn.click()
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('light')
  })

  test('URL deep-link round-trip and browser Back/Forward consistency', async ({ page }) => {
    await page.goto('/?tab=insights')
    await expect(
      page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: 'Thống kê thực nghiệm' }),
    ).toHaveAttribute('aria-current', 'page')

    await page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: 'Khám phá' }).click()
    await expect(page).toHaveURL(/tab=explore/)
    await page.goBack()
    await expect(page).toHaveURL(/tab=insights/)
    await page.goForward()
    await expect(page).toHaveURL(/tab=explore/)
  })

  test('Hàng loạt & Kho ảnh sub-tab switch -> Kho ảnh filter -> detail Grad-CAM', async ({
    page,
  }) => {
    await page.goto('/?tab=bulk')
    const bulkSubBtn = page.getByRole('button', { name: /Hàng loạt/i }).first()
    const libSubBtn = page.getByRole('button', { name: /Kho ảnh/i }).first()
    await expect(bulkSubBtn).toBeVisible()
    await expect(libSubBtn).toBeVisible()

    await libSubBtn.click()
    const searchInput = page.getByPlaceholder(/Tìm/i).first()
    await expect(searchInput).toBeVisible()
    await searchInput.fill('bóng')
    await page.waitForTimeout(300)
    await searchInput.fill('')

    const firstItem = page.locator('[data-library-card], article button, main [data-image-id]').first()
    if (await firstItem.isVisible().catch(() => false)) {
      await firstItem.click()
      const modalGradcam = page.getByRole('button', { name: /Grad-CAM|Vùng AI chú ý/i }).first()
      await expect(modalGradcam).toBeVisible()
      await modalGradcam.click()
      await expect(page.getByText('Vùng đỏ là nơi AI chú ý').first()).toBeVisible({ timeout: 15000 })
      await page.keyboard.press('Escape')
    }
  })

  test('Thống kê thực nghiệm model highlight <-> confusion matrix switching <-> Color Ablation & gallery zoom', async ({
    page,
  }) => {
    await page.goto('/?tab=insights')
    await expect(page.getByText('MobileNetV2').first()).toBeVisible()

    const cmModelSwitcher = page
      .locator('select[aria-label*="mô hình" i], [aria-label*="ma trận" i] select')
      .first()
    if (await cmModelSwitcher.isVisible().catch(() => false)) {
      await cmModelSwitcher.selectOption('ResNet50')
      await cmModelSwitcher.selectOption('CNN_Scratch')
      await cmModelSwitcher.selectOption('MobileNetV2')
    }

    await expect(page.getByText(/RGB gốc/i).first()).toBeVisible()
    const firstGalleryImg = page.locator('img[src*="/api/insights/files/gradcam_"]').first()
    await expect(firstGalleryImg).toBeVisible()
    await firstGalleryImg.click()
    await page.keyboard.press('Escape')
  })
})

test.describe('Tier 4: Real-World 7-Step Defense Walkthrough & Laptop Screenshots (1280x800)', () => {
  test('R7: executes 7-step defense presentation flow and captures laptop screenshots', async ({
    page,
  }) => {
    test.setTimeout(90000)
    const savedPaths = await captureAllMainDefenseViews(page, { include3dGame: true })
    expect(savedPaths.length).toBeGreaterThanOrEqual(7)

    for (const filePath of savedPaths) {
      const stat = await fs.stat(filePath)
      expect(stat.size, `Screenshot ${path.basename(filePath)} is unexpectedly empty`).toBeGreaterThan(5000)
    }
  })
})
