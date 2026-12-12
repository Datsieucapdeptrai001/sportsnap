import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect, type Locator, type Page } from '@playwright/test'
import {
  ALL_LABELS,
  AR_TRIGGER_SELECTOR,
  DUMMY_JPEG,
  setupCameraTracking,
  setupMockApi,
} from './helpers'
import { sportNameVi } from '../src/lib/sport-names'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const manifest = JSON.parse(
  readFileSync(path.resolve(__dirname, '../public/models/manifest.json'), 'utf8'),
) as { models: Record<string, { file: string }> }

async function startGallery(page: Page) {
  await page.goto('/?e2e=1')
  await page.getByRole('button', { name: 'Ảnh thư viện', exact: true }).click()
}

async function uploadPrediction(page: Page, label: string) {
  await page.locator('#scan-image').setInputFiles({
    name: `${label}.jpg`, mimeType: 'image/jpeg', buffer: DUMMY_JPEG,
  })
  await expect(page.locator('section[aria-label="Kết quả nhận diện"] h2')).toHaveText(sportNameVi(label))
}

function experienceButton(page: Page) {
  return page.getByRole('button', { name: 'Xem luật / Trải nghiệm 3D', exact: true })
}

async function expectLoadedModel(page: Page, label: string) {
  const viewer = page.locator('model-viewer:visible')
  await expect(viewer).toHaveJSProperty('loaded', true, { timeout: 15000 })
  const src = await viewer.evaluate((el) => new URL((el as HTMLElement & { src: string }).src, location.href).pathname)
  expect(src).toBe(`/models/${manifest.models[label].file}`)
  await expect(viewer).toHaveAttribute('ar-modes', 'webxr scene-viewer quick-look')
  await expect(viewer).toHaveAttribute('ar-placement', 'floor')
  await expect(viewer).toHaveAttribute('ar-scale', 'auto')
}

async function expectTouchTarget(control: Locator) {
  await expect(control).toBeVisible()
  const box = await control.boundingBox()
  expect(box?.width).toBeGreaterThanOrEqual(44)
  expect(box?.height).toBeGreaterThanOrEqual(44)
}

test.describe('AR UX, 20-Sport Labels, Recovery & Bulk Lightbox Regressions', () => {
  test.beforeEach(async ({ page }) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text()
        if (!text.includes('model-viewer') && !text.includes('Failed to load')) errors.push(text)
      }
    })
    page.on('pageerror', (err) => errors.push(err.message))
    ;(page as unknown as { __errors: string[] }).__errors = errors
    await setupCameraTracking(page)
  })

  test.afterEach(async ({ page }) => {
    const errors = (page as unknown as { __errors?: string[] }).__errors || []
    expect(errors, `Unexpected console/page errors: ${errors.join('; ')}`).toEqual([])
  })

  test('all 20 sports render full play-tab text, >=44px AR controls, and exact manifest GLBs at 360px', async ({ page }) => {
    test.setTimeout(180000)
    await page.setViewportSize({ width: 360, height: 800 })
    const { setLabel } = await setupMockApi(page, ALL_LABELS[0])
    await startGallery(page)
    const back = page.getByRole('button', { name: 'Quay lại kết quả' })
    const play = page.getByRole('tab', { name: 'Trò chơi 3D tương tác' })
    async function openSport(label: string) {
      setLabel(label)
      await uploadPrediction(page, label)
      await experienceButton(page).click()
      await expect(page.getByRole('heading', { level: 1, name: sportNameVi(label), exact: true })).toBeVisible()
      await expect(play).toBeVisible()
      const fit = await play.evaluate(el =>
        getComputedStyle(el).textOverflow !== 'ellipsis' && el.scrollWidth <= el.clientWidth + 1,
      )
      expect(fit, `${label} play tab clipped at ${page.viewportSize()?.width}px`).toBe(true)
    }

    for (const label of ALL_LABELS) {
      await test.step(label, async () => {
        await openSport(label)
        await page.getByRole('tab', { name: 'Mô hình 3D & AR' }).click()
        await expectLoadedModel(page, label)
        for (const control of [
          back,
          page.getByRole('button', { name: /Tạm dừng xoay|Xoay tự động/ }),
          page.getByRole('button', { name: 'Đặt lại góc nhìn' }),
          page.getByRole('button', { name: 'Đổi môn', exact: true }),
          page.getByRole('button', { name: 'Xem trong không gian AR' }),
        ]) await expectTouchTarget(control)

        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
        await back.click()
        await expect(experienceButton(page)).toBeVisible()
        await expect(page.locator('model-viewer')).toHaveCount(0)
      })
    }

    await page.setViewportSize({ width: 390, height: 844 })
    for (const label of ['american football', 'canoe slamon', 'formula 1 racing', 'roller derby']) {
      await openSport(label)
      await back.click()
      await expect(experienceButton(page)).toBeVisible()
    }
  })

  test('blocks AR <60% and lets user switch wrong 68% tennis prediction to field hockey right beside AR', async ({ page }) => {
    const { setOverride } = await setupMockApi(page, 'field hockey', {
      label: 'field hockey',
      confidence: 0.51,
      is_uncertain: true,
      threshold: 0.6,
      top3: [
        { label: 'field hockey', confidence: 0.51 },
        { label: 'tennis', confidence: 0.24 },
        { label: 'archery', confidence: 0.08 },
      ],
    })
    await startGallery(page)
    await uploadPrediction(page, 'field hockey')
    const card = page.locator('section[aria-label="Kết quả nhận diện"]')
    await expect(card.getByText('AI chưa chắc, bạn giúp chọn môn đúng nhé')).toBeVisible()
    await expect(page.locator('model-viewer')).toHaveCount(0)
    await expect(experienceButton(page)).toBeDisabled()
    await card.getByRole('button', { name: /Khúc côn cầu trên cỏ/ }).click()
    await expect(experienceButton(page)).toBeEnabled()

    // Replicate real 68% confident misprediction case (field hockey predicted as tennis)
    setOverride({
      label: 'tennis',
      confidence: 0.6801,
      is_uncertain: false,
      threshold: 0.6,
      top3: [
        { label: 'tennis', confidence: 0.6801 },
        { label: 'archery', confidence: 0.0657 },
        { label: 'field hockey', confidence: 0.0421 },
      ],
    })
    await uploadPrediction(page, 'tennis')
    await experienceButton(page).click()
    await page.getByRole('tab', { name: 'Mô hình 3D & AR' }).click()
    await expectLoadedModel(page, 'tennis')

    await page.getByRole('button', { name: 'Đổi môn', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Chọn môn thể thao đúng' })
    await picker.getByRole('button', { name: /Khúc côn cầu trên cỏ/ }).click()
    await expect(picker).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: 'Khúc côn cầu trên cỏ' })).toBeVisible()
    await expectLoadedModel(page, 'field hockey')
    await page.getByRole('button', { name: 'Quay lại kết quả' }).click()
    await expect(card.locator('h2')).toHaveText('Khúc côn cầu trên cỏ')
  })

  test('retries a failed GLB request and restores the viewer controls', async ({ page }) => {
    await setupMockApi(page, 'tennis')
    let attempts = 0
    await page.route('**/models/tennis.glb*', (route) => {
      attempts++
      return attempts === 1 ? route.abort('failed') : route.continue()
    })
    await startGallery(page)
    await uploadPrediction(page, 'tennis')
    await experienceButton(page).click()
    await page.getByRole('tab', { name: 'Mô hình 3D & AR' }).click()
    const error = page.getByRole('alert').filter({ hasText: 'Không tải được tệp mô hình 3D' })
    await expect(error).toBeVisible({ timeout: 10000 })
    await error.getByRole('button', { name: 'Thử lại' }).click()
    await expectLoadedModel(page, 'tennis')
    await expect(error).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Đặt lại góc nhìn' })).toBeEnabled()
    expect(attempts).toBe(2)
  })

  test('Bulk lightbox keeps current photo while nested AR opens and restores navigation on Escape', async ({ page }) => {
    await setupMockApi(page, 'archery')
    const items = [
      {
        index: 0,
        filename: 'QA Bắn cung.jpg',
        label: 'archery',
        original_label: 'archery',
        manual_override: false,
        excluded: false,
        confidence: 0.97,
        is_uncertain: false,
        top3: [
          { label: 'archery', confidence: 0.97 },
          { label: 'golf', confidence: 0.02 },
          { label: 'tennis', confidence: 0.01 },
        ],
        folder: 'archery',
        error: null,
      },
      {
        index: 1,
        filename: 'QA Bóng bầu dục.jpg',
        label: 'american football',
        original_label: 'american football',
        manual_override: false,
        excluded: false,
        confidence: 0.99,
        is_uncertain: false,
        top3: [
          { label: 'american football', confidence: 0.99 },
          { label: 'soccer', confidence: 0.005 },
          { label: 'baseball', confidence: 0.005 },
        ],
        folder: 'american_football',
        error: null,
      },
    ]
    const summary = {
      total: 2,
      processed: 2,
      uncertain: 0,
      errors: 0,
      counts: { archery: 1, 'american football': 1 },
    }
    await page.route('**/api/bulk/e2e-bulk-ar-1', (route) => {
      void route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          job_id: 'e2e-bulk-ar-1',
          status: 'done',
          ...summary,
          files_removed: false,
          error: null,
        }),
      })
    })
    await page.route('**/api/bulk/e2e-bulk-ar-1/results*', (route) => {
      void route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items,
          total: items.length,
          offset: 0,
          limit: 24,
          summary,
          representatives: { archery: 0, 'american football': 1 },
          excluded_count: 0,
          classes: ALL_LABELS,
        }),
      })
    })
    await page.route('**/api/bulk/e2e-bulk-ar-1/thumb/*', (route) => {
      void route.fulfill({ status: 200, contentType: 'image/jpeg', body: DUMMY_JPEG })
    })
    await page.route('**/api/bulk/e2e-bulk-ar-1/image/*', (route) => {
      void route.fulfill({ status: 200, contentType: 'image/jpeg', body: DUMMY_JPEG })
    })

    await page.goto('/?tab=bulk&job=e2e-bulk-ar-1')
    await page.getByRole('button', { name: 'Xem chi tiết ảnh QA Bắn cung.jpg' }).click()

    const lightbox = page.locator('dialog[open]').filter({ has: page.getByRole('button', { name: 'Đóng ảnh', exact: true }) })
    await expect(lightbox.getByRole('heading', { name: 'QA Bắn cung.jpg', exact: true })).toBeVisible()

    const trigger = lightbox.locator(AR_TRIGGER_SELECTOR)
    await trigger.click()
    const nestedAr = page.locator('dialog[open]').filter({ has: page.getByRole('button', { name: 'Đóng trình xem AR', exact: true }) })
    await expect(nestedAr.getByRole('heading', { name: 'Bắn cung', level: 2 })).toBeVisible()

    await nestedAr.getByRole('button', { name: 'Mô hình 3D & AR', exact: true }).click()
    await expectLoadedModel(page, 'archery')

    // ArrowRight inside nested AR must NOT advance Bulk lightbox behind it
    await page.keyboard.press('ArrowRight')
    await expect(lightbox.locator('h2')).toHaveText('QA Bắn cung.jpg')

    await page.keyboard.press('Escape')
    await expect(nestedAr).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(lightbox.getByRole('heading', { name: 'QA Bắn cung.jpg', exact: true })).toBeVisible()

    // ArrowRight after closing AR advances Bulk lightbox cleanly
    await page.keyboard.press('ArrowRight')
    await expect(lightbox.getByRole('heading', { name: 'QA Bóng bầu dục.jpg', exact: true })).toBeVisible()
  })

  test('Phase 1 guardrail blocks accidental high-confidence override, separates preview vs label edit, and undoes cleanly', async ({ page }) => {
    await setupMockApi(page, 'soccer', {
      label: 'soccer',
      confidence: 0.985,
      is_uncertain: false,
      threshold: 0.6,
      top3: [
        { label: 'soccer', confidence: 0.985 },
        { label: 'american football', confidence: 0.008 },
        { label: 'field hockey', confidence: 0.004 },
      ],
    })
    const changes: string[] = []
    page.on('request', request => {
      if (request.url().includes('/api/corrections')) changes.push(request.url())
    })
    await startGallery(page)
    await uploadPrediction(page, 'soccer')
    const card = page.locator('section[aria-label="Kết quả nhận diện"]')
    const picker = page.getByRole('dialog', { name: 'Chọn môn thể thao đúng' })
    async function proposeBasketball() {
      await card.getByRole('button', { name: 'Đổi môn', exact: true }).click()
      await picker.getByRole('button', { name: /Bóng rổ/ }).click()
      await expect(picker.getByText('Xác nhận đổi từ Bóng đá sang Bóng rổ?')).toBeVisible()
      await expect(picker.getByText(/nằm ngoài Top 3/)).toBeVisible()
    }

    await proposeBasketball()
    await picker.getByRole('button', { name: /Chỉ xem thử 3D & AR môn Bóng rổ/ }).click()
    await page.getByRole('tab', { name: 'Mô hình 3D & AR' }).click()
    await expectLoadedModel(page, 'basketball')
    await expect(page.getByText('98,5%', { exact: true }).filter({ visible: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Quay lại kết quả' }).click()
    await expect(card.locator('h2')).toHaveText('Bóng đá')

    await proposeBasketball()
    await picker.getByRole('button', { name: /Vẫn sửa nhãn ảnh thành Bóng rổ/ }).click()
    await expect(picker).toHaveCount(0)
    await expect(card.locator('h2')).toHaveText('Bóng rổ')
    await expect(card.getByText('Đã gán nhãn đúng')).toBeVisible()
    await expect(card.getByText('AI gốc: Bóng đá (98,5%)')).toBeVisible()
    await expect(card.getByText('ngoài Top 3', { exact: true })).toBeVisible()

    const reset = card.getByRole('button', { name: 'Khôi phục AI' })
    await expectTouchTarget(reset)
    await reset.click()
    await expect(card.locator('h2')).toHaveText('Bóng đá')
    await card.getByRole('button', { name: 'Đổi môn', exact: true }).click()
    await picker.getByRole('button', { name: /Ảnh không thuộc 20 môn thể thao/ }).click()
    await expect(card.locator('h2')).toHaveText('Ảnh không thuộc 20 môn thể thao')
    await expect(experienceButton(page)).toBeDisabled()
    expect(changes, 'Scan corrections stay local to this session').toEqual([])
  })
})
