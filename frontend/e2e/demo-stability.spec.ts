import { test, expect } from '@playwright/test'
import {
  DUMMY_JPEG,
  getGameSnapshot,
  openArDialog,
  setupCameraTracking,
  setupMockApi,
  shootBasketball,
} from './helpers'

test.describe('Demo Stability Regressions (Slice P & Slice Q)', () => {
  test.beforeEach(async ({ page }) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text()
        if (!text.includes('model-viewer')) errors.push(text)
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

  test('basketball 3D court survives 12+ 3D model views, 3 consecutive reopens, and tab switches', async ({ page }) => {
    test.setTimeout(90000)
    await setupMockApi(page, 'basketball')
    await page.goto('/?e2e=1')

    // Cycle through 12 sport tags to stress <model-viewer> WebGL lifecycle
    const tagButtons = page.locator('section[aria-label="Các môn thể thao có thể nhận diện"] ul button')
    await expect(tagButtons).toHaveCount(20, { timeout: 10000 })
    for (let i = 0; i < 12; i++) {
      await tagButtons.nth(i).click()
      await page.waitForTimeout(120)
    }

    // Open Basketball preview from tags, then open/close/reopen 3 times
    const basketballTag = page.locator('section[aria-label="Các môn thể thao có thể nhận diện"] ul button', { hasText: /^Bóng rổ$/ })
    if ((await basketballTag.getAttribute('aria-pressed')) !== 'true') {
      await basketballTag.click()
    }
    const openBtn = page.locator('section[aria-labelledby="viewer-title"] button:has-text("Ném bóng rổ")')
    await expect(openBtn).toBeVisible({ timeout: 10000 })

    for (let cycle = 1; cycle <= 3; cycle++) {
      await openBtn.click()
      const dialog = page.locator('dialog[open]')
      await expect(dialog).toBeVisible()
      const canvas = dialog.locator('canvas').first()
      await expect(canvas).toBeVisible({ timeout: 15000 })

      await expect.poll(async () => {
        const snap = await getGameSnapshot(page)
        const box = await canvas.boundingBox()
        return Boolean(
          snap &&
          !snap.contextLost &&
          (snap.canvasWidth ?? 0) > 100 &&
          (snap.canvasHeight ?? 0) > 100 &&
          (snap.renderedFrames ?? 0) >= 2 &&
          box && box.width >= 200 && box.height >= 200,
        )
      }, { timeout: 8000, message: `Basketball court did not render cleanly on reopen #${cycle}` }).toBe(true)

      if (cycle === 3) {
        // Also test switching 3D Model tab -> Basketball Game tab
        await dialog.locator('button:has-text("Mô hình 3D & AR")').click()
        await page.waitForTimeout(300)
        await dialog.locator('button:has-text("Ném bóng rổ")').click()
        await expect.poll(async () => {
          const snap = await getGameSnapshot(page)
          return Boolean(snap && !snap.contextLost && (snap.canvasWidth ?? 0) > 100 && (snap.renderedFrames ?? 0) >= 2)
        }, { timeout: 8000 }).toBe(true)

        // Verify shooting works after reopen + tab switch
        await shootBasketball(page, 1.7)
        await expect.poll(async () => (await getGameSnapshot(page))?.ballState, { timeout: 3000 }).not.toBe('idle')
        await expect.poll(async () => (await getGameSnapshot(page))?.ballState, { timeout: 6000 }).toBe('idle')
      }

      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await page.waitForTimeout(250)
    }
  })

  test('soccer 3D penalty game preserves its WebGL canvas across camera toggle and handles kicks', async ({ page }) => {
    await setupMockApi(page, 'soccer')
    await page.goto('/?e2e=1')
    await openArDialog(page, 'soccer')

    const dialog = page.locator('dialog[open]')
    const canvas = dialog.locator('canvas').first()
    await expect(canvas).toBeVisible()

    await expect.poll(async () => {
      const snap = await getGameSnapshot(page)
      return Boolean(snap && !snap.contextLost && (snap.canvasWidth ?? 0) > 100 && (snap.renderedFrames ?? 0) >= 2)
    }, { timeout: 8000 }).toBe(true)

    await page.evaluate(() => {
      const c = document.querySelector('dialog[open] canvas') as HTMLCanvasElement | null
      if (c) c.dataset.e2eStable = 'yes'
    })

    const camToggle = dialog.locator('button[aria-label="Tắt camera thực tế"], button[aria-label="Bật camera thực tế"]').first()
    await camToggle.click()
    await page.waitForTimeout(300)
    await camToggle.click()
    await page.waitForTimeout(300)

    const stillSameCanvas = await page.evaluate(() => {
      const c = document.querySelector('dialog[open] canvas') as HTMLCanvasElement | null
      return c?.dataset.e2eStable === 'yes' && (c?.width ?? 0) > 100
    })
    expect(stillSameCanvas).toBe(true)

    // Swipe kick upward on canvas
    await page.evaluate(async () => {
      const c = document.querySelector('dialog[open] canvas') as HTMLCanvasElement | null
      if (!c) return
      const rect = c.getBoundingClientRect()
      const sx = rect.left + rect.width / 2
      const sy = rect.bottom - 50
      c.dispatchEvent(new PointerEvent('pointerdown', { clientX: sx, clientY: sy, pointerId: 1, bubbles: true }))
      await new Promise((r) => setTimeout(r, 80))
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: sx + 20, clientY: sy - 160, pointerId: 1, bubbles: true }))
    })
    await expect.poll(async () => (await getGameSnapshot(page))?.ballState, { timeout: 3000 }).not.toBe('idle')
  })

  test('uncertain prediction (<60%) blocks wrong AR model until user confirms from top-3 suggestions', async ({ page }) => {
    await setupMockApi(page, 'field hockey', {
      label: 'field hockey',
      confidence: 0.3809,
      is_uncertain: true,
      threshold: 0.6,
      top3: [
        { label: 'field hockey', confidence: 0.3809 },
        { label: 'soccer', confidence: 0.1196 },
        { label: 'high jump', confidence: 0.1019 },
      ],
    })
    await page.goto('/?e2e=1')

    // 1. Gallery uncertain flow
    await page.locator('div[role="group"][aria-label="Chế độ nhận diện"] button:has-text("Thư viện")').click()
    await page.locator('#scan-image').setInputFiles({
      name: 'soccer_low_conf.jpg',
      mimeType: 'image/jpeg',
      buffer: DUMMY_JPEG,
    })

    await expect(page.getByText('Xác nhận môn trước khi mở 3D & AR')).toBeVisible({ timeout: 8000 })
    // Wrong model (field_hockey.glb) must NOT be mounted
    await expect(page.locator('section[aria-labelledby="viewer-title"] model-viewer')).toHaveCount(0)
    // 3 suggestion buttons must be visible
    const suggestionButtons = page.locator('section[aria-labelledby="viewer-title"] div[role="group"][aria-label="Ba gợi ý môn thể thao"] button')
    await expect(suggestionButtons).toHaveCount(3)
    // AR button in PredictionCard must be disabled before confirmation
    const cardArBtn = page.locator('section[aria-label="Kết quả nhận diện"] button:has-text("AR")').first()
    await expect(cardArBtn).toBeDisabled()

    // Select suggestion #2: Bóng đá (soccer)
    await suggestionButtons.filter({ hasText: 'Bóng đá' }).click()
    await expect(page.locator('#viewer-title')).toHaveText('Bóng đá')
    await expect(page.locator('section[aria-labelledby="viewer-title"] model-viewer')).toHaveCount(1)
    const unlockedBtn = page.locator('section[aria-label="Kết quả nhận diện"] button:has-text("Sút phạt đền")')
    await expect(unlockedBtn).toBeEnabled()
    await unlockedBtn.click()
    await expect(page.locator('dialog[open] h2')).toHaveText('Bóng đá')
    await page.keyboard.press('Escape')
    await expect(page.locator('dialog[open]')).toHaveCount(0)

    // 2. Camera uncertain flow: overlay must stay hidden until user confirms
    await page.locator('div[role="group"][aria-label="Chế độ nhận diện"] button:has-text("Camera")').click()
    await expect.poll(async () => {
      return await page.evaluate(() => {
        const v = document.querySelector('video')
        return Boolean(v && v.readyState >= 2 && v.videoWidth > 0)
      })
    }, { timeout: 8000 }).toBe(true)

    await page.locator('button:has-text("Quét đa khung hình")').click()
    await expect(page.getByText('Xác nhận môn trước khi mở 3D & AR')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('div[aria-label="Mô hình 3D trên camera"]')).toHaveCount(0)

    // Confirm soccer -> overlay appears on camera!
    await page.locator('section[aria-labelledby="viewer-title"] div[role="group"] button:has-text("Bóng đá")').click()
    await expect(page.locator('div[aria-label="Mô hình 3D trên camera"]')).toBeVisible({ timeout: 8000 })
  })

  test('mobile bottom tab bar stays anchored at bottom and page produces zero 404 errors', async ({ page }) => {
    const fourOhFours: string[] = []
    page.on('response', (res) => {
      if (res.status() === 404) fourOhFours.push(res.url())
    })
    await setupMockApi(page, 'basketball')
    await page.goto('/?e2e=1')
    await page.waitForTimeout(800)

    const navPos = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Điều hướng chính"]')
      const rect = nav?.getBoundingClientRect()
      return {
        bottom: Math.round(rect?.bottom ?? 0),
        top: Math.round(rect?.top ?? 0),
        viewportH: window.innerHeight,
      }
    })
    expect(navPos.bottom).toBeGreaterThanOrEqual(navPos.viewportH - 20)
    expect(navPos.top).toBeGreaterThan(navPos.viewportH / 2)
    expect(fourOhFours).toEqual([])
  })
})
