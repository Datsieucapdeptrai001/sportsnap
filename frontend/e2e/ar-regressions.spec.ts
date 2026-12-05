import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'
import {
  ALL_LABELS,
  AR_TRIGGER_SELECTOR,
  DUMMY_JPEG,
  setupCameraTracking,
  setupMockApi,
} from './helpers'
import { interactiveTabLabel } from '../src/lib/interactive-ar/games'
import { sportNameVi } from '../src/lib/sport-names'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const manifest = JSON.parse(
  readFileSync(path.resolve(__dirname, '../public/models/manifest.json'), 'utf8'),
) as { models: Record<string, { file: string }> }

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
    test.setTimeout(120000)
    await page.setViewportSize({ width: 360, height: 800 })
    const { setLabel } = await setupMockApi(page, ALL_LABELS[0])
    await page.goto('/?e2e=1')

    const galleryBtn = page.locator('div[role="group"][aria-label="Chế độ nhận diện"] button:has-text("Thư viện")')
    if (await galleryBtn.isVisible()) await galleryBtn.click()

    const dialog = page.locator('dialog[open]')
    const fileInput = page.locator('#scan-image')

    for (const label of ALL_LABELS) {
      setLabel(label)
      await fileInput.setInputFiles({
        name: `${label}.jpg`,
        mimeType: 'image/jpeg',
        buffer: DUMMY_JPEG,
      })

      const expectedName = sportNameVi(label)
      await expect(page.locator('section[aria-label="Kết quả nhận diện"] h2')).toHaveText(expectedName, { timeout: 8000 })

      const trigger = page.locator(AR_TRIGGER_SELECTOR).first()
      await expect(trigger).toBeEnabled()
      await trigger.click()
      await expect(dialog).toBeVisible()

      const expectedTabText = interactiveTabLabel(label)
      const tabSpan = dialog.locator('button', { hasText: expectedTabText }).locator('span').first()
      await expect(tabSpan).toHaveText(expectedTabText)
      const tabOverflow = await tabSpan.evaluate((el) => ({
        scrollW: el.scrollWidth,
        clientW: el.clientWidth,
        textOverflow: getComputedStyle(el).textOverflow,
      }))
      expect(tabOverflow.textOverflow, `${label} play tab has ellipsis`).not.toBe('ellipsis')
      expect(tabOverflow.scrollW, `${label} play tab clipped at 360px`).toBeLessThanOrEqual(tabOverflow.clientW + 1)

      await dialog.getByRole('button', { name: 'Mô hình 3D & AR', exact: true }).click()
      await page.waitForFunction(
        () => (document.querySelector('dialog[open] model-viewer') as { loaded?: boolean } | null)?.loaded === true,
        null,
        { timeout: 15000 },
      )

      const viewerSrc = await dialog.locator('model-viewer').evaluate((el) => new URL((el as { src: string }).src, location.href).pathname)
      expect(viewerSrc).toBe(`/models/${manifest.models[label].file}`)

      for (const control of [
        dialog.getByRole('button', { name: 'Đóng trình xem AR' }),
        dialog.getByRole('button', { name: /Tạm dừng xoay|Xoay tự động/ }),
        dialog.getByRole('button', { name: 'Đặt lại góc nhìn' }),
        dialog.getByRole('button', { name: 'Đổi môn' }).first(),
      ]) {
        const box = await control.boundingBox()
        expect(box, `Missing AR control for ${label}`).not.toBeNull()
        expect(box!.width, `${label} control width < 44px`).toBeGreaterThanOrEqual(44)
        expect(box!.height, `${label} control height < 44px`).toBeGreaterThanOrEqual(44)
      }

      const overflow360 = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      expect(overflow360, `Horizontal overflow at 360px on ${label}`).toBe(true)

      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    }

    // Re-check longest labels at 390x844
    await page.setViewportSize({ width: 390, height: 844 })
    for (const label of ['american football', 'canoe slamon', 'formula 1 racing', 'roller derby']) {
      setLabel(label)
      await fileInput.setInputFiles({ name: `${label}.jpg`, mimeType: 'image/jpeg', buffer: DUMMY_JPEG })
      await expect(page.locator('section[aria-label="Kết quả nhận diện"] h2')).toHaveText(sportNameVi(label))
      await page.locator(AR_TRIGGER_SELECTOR).first().click()
      await expect(dialog).toBeVisible()
      const expectedTabText = interactiveTabLabel(label)
      const tabSpan = dialog.locator('button', { hasText: expectedTabText }).locator('span').first()
      const tabFit = await tabSpan.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
      expect(tabFit, `${label} clipped at 390px`).toBe(true)
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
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
    await page.goto('/?e2e=1')

    const galleryBtn = page.locator('div[role="group"][aria-label="Chế độ nhận diện"] button:has-text("Thư viện")')
    if (await galleryBtn.isVisible()) await galleryBtn.click()

    const fileInput = page.locator('#scan-image')
    await fileInput.setInputFiles({ name: 'uncertain.jpg', mimeType: 'image/jpeg', buffer: DUMMY_JPEG })

    await expect(page.getByText('Xác nhận môn trước khi mở 3D & AR')).toBeVisible({ timeout: 8000 })
    await expect(page.locator('section[aria-labelledby="viewer-title"] model-viewer')).toHaveCount(0)
    await expect(page.locator('section[aria-label="Kết quả nhận diện"] ' + AR_TRIGGER_SELECTOR).first()).toBeDisabled()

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
    await fileInput.setInputFiles({ name: 'field_hockey_68_tennis.jpg', mimeType: 'image/jpeg', buffer: DUMMY_JPEG })

    const card = page.locator('section[aria-label="Kết quả nhận diện"]')
    await expect(card.locator('h2')).toHaveText('Quần vợt')
    await expect(card.getByText('Không phải Quần vợt? Đổi nhanh:')).toBeVisible()
    await expect(card.getByRole('button', { name: /Khúc côn cầu trên cỏ/ })).toBeVisible()
    await expect(card.getByRole('button', { name: 'Đổi môn', exact: true })).toBeVisible()

    // Open AR dialog and switch via "Đổi môn" right next to "Xem trong AR"
    await card.locator(AR_TRIGGER_SELECTOR).first().click()
    const dialog = page.locator('dialog[open]')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Mô hình 3D & AR', exact: true }).click()
    await page.waitForFunction(
      () => (document.querySelector('dialog[open] model-viewer') as { loaded?: boolean } | null)?.loaded === true,
      null,
      { timeout: 15000 },
    )

    const changeInDialogBtn = dialog.getByRole('button', { name: 'Đổi môn', exact: true }).last()
    const changeBox = await changeInDialogBtn.boundingBox()
    expect(changeBox!.height).toBeGreaterThanOrEqual(44)
    await changeInDialogBtn.click()

    const picker = dialog.getByRole('dialog', { name: 'Chọn môn thể thao đúng' })
    await expect(picker).toBeVisible()
    await picker.getByRole('button', { name: /Khúc côn cầu trên cỏ/ }).click()
    await expect(picker).toHaveCount(0)

    await expect(dialog.locator('h2').first()).toHaveText('Khúc côn cầu trên cỏ')
    await page.waitForFunction(
      () => (document.querySelector('dialog[open] model-viewer') as { loaded?: boolean; src?: string } | null)?.loaded === true
        && (document.querySelector('dialog[open] model-viewer') as { src?: string } | null)?.src?.includes('/models/field_hockey.glb'),
      null,
      { timeout: 15000 },
    )

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(card.locator('h2')).toHaveText('Khúc côn cầu trên cỏ')
  })

  test('retries failed 3D GLB load cleanly inside SportArDialog', async ({ page }) => {
    await setupMockApi(page, 'tennis')
    let abortedInitial = false
    await page.route('**/models/tennis.glb*', async (route) => {
      const url = new URL(route.request().url())
      if (!abortedInitial && !url.searchParams.has('ar-retry')) {
        abortedInitial = true
        await route.abort('failed')
        return
      }
      await route.continue()
    })

    await page.goto('/?e2e=1')
    const galleryBtn = page.locator('div[role="group"][aria-label="Chế độ nhận diện"] button:has-text("Thư viện")')
    if (await galleryBtn.isVisible()) await galleryBtn.click()

    await page.locator('#scan-image').setInputFiles({ name: 'tennis.jpg', mimeType: 'image/jpeg', buffer: DUMMY_JPEG })
    await page.locator(AR_TRIGGER_SELECTOR).first().click()

    const dialog = page.locator('dialog[open]')
    await dialog.getByRole('button', { name: 'Mô hình 3D & AR', exact: true }).click()
    await expect(dialog.getByRole('alert')).toBeVisible({ timeout: 10000 })
    const retryBtn = dialog.getByRole('button', { name: 'Thử lại', exact: true })
    await expect(retryBtn).toBeVisible()
    await retryBtn.click()

    await page.waitForFunction(
      () => (document.querySelector('dialog[open] model-viewer') as { loaded?: boolean } | null)?.loaded === true,
      null,
      { timeout: 15000 },
    )
    expect(abortedInitial).toBe(true)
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

    await lightbox.locator(AR_TRIGGER_SELECTOR).first().click()
    const nestedAr = page.locator('dialog[open]').filter({ has: page.getByRole('button', { name: 'Đóng trình xem AR', exact: true }) })
    await expect(nestedAr.getByRole('heading', { name: 'Bắn cung', level: 2 })).toBeVisible()

    // ArrowRight inside nested AR must NOT advance Bulk lightbox behind it
    await page.keyboard.press('ArrowRight')
    await expect(lightbox.locator('h2')).toHaveText('QA Bắn cung.jpg')

    await page.keyboard.press('Escape')
    await expect(nestedAr).toHaveCount(0)
    await expect(lightbox.getByRole('heading', { name: 'QA Bắn cung.jpg', exact: true })).toBeVisible()

    // ArrowRight after closing AR advances Bulk lightbox cleanly
    await page.keyboard.press('ArrowRight')
    await expect(lightbox.getByRole('heading', { name: 'QA Bóng bầu dục.jpg', exact: true })).toBeVisible()
  })

  test('Phase 1 guardrail blocks accidental high-confidence override, separates preview vs label edit, and undoes cleanly', async ({ page }) => {
    let correctionPosts = 0
    let correctionUndos = 0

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
    await page.route('**/api/corrections', (route) => {
      correctionPosts += 1
      void route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 42,
          batch_id: null,
          image_sha1: 'e2e-sha1',
          previous_label: 'soccer',
          predicted_label: 'soccer',
          corrected_label: 'basketball',
          confidence: 0.985,
          model_id: 'default',
          created_at: new Date().toISOString(),
          undone_at: null,
        }),
      })
    })
    await page.route('**/api/corrections/undo', (route) => {
      correctionUndos += 1
      void route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'undone' }) })
    })

    await page.goto('/?e2e=1')
    const galleryBtn = page.locator('div[role="group"][aria-label="Chế độ nhận diện"] button:has-text("Thư viện")')
    if (await galleryBtn.isVisible()) await galleryBtn.click()

    await page.locator('#scan-image').setInputFiles({ name: 'soccer_985.jpg', mimeType: 'image/jpeg', buffer: DUMMY_JPEG })

    const card = page.locator('section[aria-label="Kết quả nhận diện"]')
    await expect(card.locator('h2')).toHaveText('Bóng đá')

    // 1. User accidentally clicks Basketball (outside Top-3 on a 98.5% Soccer prediction)
    await card.getByRole('button', { name: 'Đổi môn', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Chọn môn thể thao đúng' })
    await expect(picker).toBeVisible()
    await picker.getByRole('button', { name: /Bóng rổ/ }).click()

    // Inline confirmation guardrail appears
    await expect(picker.getByText('Xác nhận đổi từ Bóng đá sang Bóng rổ?')).toBeVisible()
    await expect(picker.getByText(/nằm ngoài Top 3/)).toBeVisible()

    // 2. Preview-only opens Basketball 3D/AR preview WITHOUT mutating image label or calling POST /api/corrections
    await picker.getByRole('button', { name: /Chỉ xem thử 3D & AR môn Bóng rổ/ }).click()
    await expect(picker).toHaveCount(0)
    await expect(page.getByText(/nhãn ảnh vẫn giữ nguyên:/)).toBeVisible()
    expect(correctionPosts).toBe(0)

    await page.getByRole('button', { name: 'Về kết quả quét →' }).click()
    await expect(card.locator('h2')).toHaveText('Bóng đá')

    // 3. Explicit override updates label honestly and never claims 98.5% is for Basketball
    await card.getByRole('button', { name: 'Đổi môn', exact: true }).click()
    await picker.getByRole('button', { name: /Bóng rổ/ }).click()
    await picker.getByRole('button', { name: /Vẫn sửa nhãn ảnh thành Bóng rổ/ }).click()
    await expect(picker).toHaveCount(0)

    expect(correctionPosts).toBe(1)
    await expect(card.locator('h2')).toHaveText('Bóng rổ')
    await expect(card.getByText('Đã gán thủ công')).toBeVisible()
    await expect(card.getByText('Độ tin cậy AI cho dự đoán gốc (Bóng đá)')).toBeVisible()
    await expect(card.getByText(/ngoài Top 3/)).toBeVisible()

    // Persistent Khôi phục AI button (>=44px) calls /api/corrections/undo and restores Soccer
    const resetAiBtn = card.getByRole('button', { name: 'Khôi phục AI' })
    await expect(resetAiBtn).toBeVisible()
    const resetBox = await resetAiBtn.boundingBox()
    expect(resetBox!.height).toBeGreaterThanOrEqual(44)
    await resetAiBtn.click()
    expect(correctionUndos).toBe(1)
    await expect(card.locator('h2')).toHaveText('Bóng đá')

    // 4. Out-of-scope option locks 3D & AR cleanly
    await card.getByRole('button', { name: 'Đổi môn', exact: true }).click()
    await picker.getByRole('button', { name: /Ảnh không thuộc 20 môn thể thao/ }).click()
    await expect(card.locator('h2')).toHaveText('Ảnh không thuộc 20 môn thể thao')
    await expect(card.locator(AR_TRIGGER_SELECTOR).first()).toBeDisabled()
  })
})
