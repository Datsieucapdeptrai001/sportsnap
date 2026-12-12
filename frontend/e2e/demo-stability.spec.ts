import { test, expect } from '@playwright/test'
import {
  ALL_LABELS,
  DUMMY_JPEG,
  getGameSnapshot,
  openGamePage,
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
    const { setLabel } = await setupMockApi(page, 'basketball')
    await page.goto('/?e2e=1')
    const back = page.getByRole('button', { name: 'Quay lại kết quả' })
    for (const label of ALL_LABELS.slice(0, 12)) {
      setLabel(label)
      await openGamePage(page, label)
      await page.getByRole('tab', { name: 'Mô hình 3D & AR' }).click()
      await expect(page.locator('model-viewer')).toHaveJSProperty('loaded', true, { timeout: 15000 })
      await back.click()
    }

    setLabel('basketball')
    for (let cycle = 1; cycle <= 3; cycle++) {
      await openGamePage(page, 'basketball')
      const dialog = page.locator('main')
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
        await dialog.getByRole('tab', { name: 'Trò chơi 3D tương tác' }).click()
        await expect.poll(async () => {
          const snap = await getGameSnapshot(page)
          return Boolean(snap && !snap.contextLost && (snap.canvasWidth ?? 0) > 100 && (snap.renderedFrames ?? 0) >= 2)
        }, { timeout: 8000 }).toBe(true)

        // Verify shooting works after reopen + tab switch
        await shootBasketball(page, 1.7)
        await expect.poll(async () => (await getGameSnapshot(page))?.ballState, { timeout: 3000 }).not.toBe('idle')
        await expect.poll(async () => (await getGameSnapshot(page))?.ballState, { timeout: 6000 }).toBe('idle')
      }

      await back.click()
      await expect(canvas).toHaveCount(0)
      await page.waitForTimeout(250)
    }
  })

  test('soccer 3D penalty game preserves its WebGL canvas across camera toggle and handles kicks', async ({ page }) => {
    await setupMockApi(page, 'soccer')
    await page.goto('/?e2e=1')
    await openGamePage(page, 'soccer')

    const dialog = page.locator('main')
    const canvas = dialog.locator('canvas').first()
    await expect(canvas).toBeVisible()

    await expect.poll(async () => {
      const snap = await getGameSnapshot(page)
      return Boolean(snap && !snap.contextLost && (snap.canvasWidth ?? 0) > 100 && (snap.renderedFrames ?? 0) >= 2)
    }, { timeout: 8000 }).toBe(true)

    await page.evaluate(() => {
      const c = document.querySelector('main canvas') as HTMLCanvasElement | null
      if (c) c.dataset.e2eStable = 'yes'
    })

    const camToggle = dialog.locator('button[aria-label="Tắt camera thực tế"], button[aria-label="Bật camera thực tế"]').first()
    await camToggle.click()
    await page.waitForTimeout(300)
    await camToggle.click()
    await page.waitForTimeout(300)

    const stillSameCanvas = await page.evaluate(() => {
      const c = document.querySelector('main canvas') as HTMLCanvasElement | null
      return c?.dataset.e2eStable === 'yes' && (c?.width ?? 0) > 100
    })
    expect(stillSameCanvas).toBe(true)

    // Swipe kick upward on canvas
    await page.evaluate(async () => {
      const c = document.querySelector('main canvas') as HTMLCanvasElement | null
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

    const suggestionButtons = page.locator('[data-uncertain-suggestions] button')
    await expect(suggestionButtons).toHaveCount(3)
    const cardArBtn = page.getByRole('button', { name: 'Xem luật / Trải nghiệm 3D' })
    await expect(cardArBtn).toBeDisabled()
    await expect(page.locator('model-viewer')).toHaveCount(0)
    await suggestionButtons.filter({ hasText: 'Bóng đá' }).click()
    await cardArBtn.click()
    await expect(page.locator('main h1')).toHaveText('Bóng đá')
    await page.getByRole('tab', { name: 'Mô hình 3D & AR' }).click()
    await expect(page.locator('model-viewer')).toHaveJSProperty('loaded', true, { timeout: 15000 })
    await expect(page.locator('model-viewer')).toHaveJSProperty('src', '/models/soccer.glb')
    await page.getByRole('button', { name: 'Quay lại kết quả' }).click()

    // 2. Camera uncertain flow: overlay must stay hidden until user confirms
    await page.locator('div[role="group"][aria-label="Chế độ nhận diện"] button:has-text("Camera")').click()
    await expect.poll(async () => {
      return await page.evaluate(() => {
        const v = document.querySelector('video')
        return Boolean(v && v.readyState >= 2 && v.videoWidth > 0)
      })
    }, { timeout: 8000 }).toBe(true)

    await page.locator('button:has-text("Quét đa khung hình")').click()
    await expect(page.getByText('AI chưa chắc, bạn giúp chọn môn đúng nhé')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('div[aria-label="Mô hình 3D trên camera"]')).toHaveCount(0)

    // Confirm soccer -> overlay appears on camera!
    await suggestionButtons.filter({ hasText: 'Bóng đá' }).click()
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
