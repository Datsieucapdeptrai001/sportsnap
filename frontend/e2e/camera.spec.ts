import { test, expect } from '@playwright/test'
import {
  openGamePage,
  setupCameraTracking,
  setupMockApi,
  recordReportEntry,
} from './helpers'

test.describe('Interactive AR Camera Lifecycle', () => {
  test.beforeEach(async ({ page }) => {
    await setupCameraTracking(page)
  })

  // -------------------------------------------------------------------------
  // K2.1: Fake camera opens successfully in game
  // -------------------------------------------------------------------------
  test('camera 1: fake camera opens with readyState and videoWidth', async ({ page }) => {
    await setupMockApi(page, 'golf')
    await page.goto('/?e2e=1')
    await openGamePage(page, 'golf')
    await page.getByRole('button', { name: 'Bật camera thực tế' }).click()

    await expect.poll(async () => {
      return await page.evaluate(() => {
        const video = document.querySelector('main video') as HTMLVideoElement | null
        return Boolean(video && video.readyState >= 2 && video.videoWidth > 0)
      })
    }, { timeout: 6000 }).toBe(true)

    const measured = await page.evaluate(() => {
      const video = document.querySelector('main video') as HTMLVideoElement
      return {
        readyState: video.readyState,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
      }
    })

    await recordReportEntry({
      sport: 'golf',
      scenario: 'K2.1 Fake camera opens successfully',
      measured,
      passed: true,
    })
  })

  // -------------------------------------------------------------------------
  // K2.2: Leaving game releases all camera tracks
  // -------------------------------------------------------------------------
  test('camera 2: leaving game stops and releases all tracks', async ({ page }) => {
    await setupMockApi(page, 'archery')
    await page.goto('/?e2e=1')
    await openGamePage(page, 'archery')
    await page.getByRole('button', { name: 'Bật camera thực tế' }).click()

    // Wait for camera to be active
    await page.waitForTimeout(1000)

    // Leave the game
    const closeBtn = page.locator('main button:has-text("Quay lại kết quả")').first()
    await closeBtn.click()

    await expect(page.locator('main canvas')).toHaveCount(0)

    // Wait 500ms and verify all tracks ended
    await page.waitForTimeout(600)

    const allEnded = await page.evaluate(() => {
      const tracks = window.__tracks || []
      return tracks.length > 0 && tracks.every((t) => t.readyState === 'ended')
    })

    expect(allEnded).toBe(true)

    await recordReportEntry({
      sport: 'archery',
      scenario: 'K2.2 Leaving game releases camera tracks',
      measured: { allEnded },
      passed: allEnded,
    })
  })

  // -------------------------------------------------------------------------
  // K2.3: Toggling camera does not reset game progress
  // -------------------------------------------------------------------------
  test('camera 3: toggling camera preserves game state and score', async ({ page }) => {
    await setupMockApi(page, 'basketball')
    await page.goto('/?e2e=1')
    await openGamePage(page, 'basketball')
    await page.getByRole('button', { name: 'Bật camera thực tế' }).click()

    // Read initial score
    const snapBefore = await page.evaluate(() => window.__SPORTSNAP_AR__?.())
    expect(snapBefore?.phase).toBe('playing')

    // Click toggle camera button to off
    const camToggle = page.locator('main button[aria-label="Tắt camera thực tế"], main button[aria-label="Bật camera thực tế"]').first()
    await camToggle.click()
    await page.waitForTimeout(300)

    // Click toggle camera button back to on
    await camToggle.click()
    await page.waitForTimeout(300)

    const snapAfter = await page.evaluate(() => window.__SPORTSNAP_AR__?.())
    expect(snapAfter?.phase).toBe(snapBefore?.phase)
    expect(snapAfter?.score).toBe(snapBefore?.score)

    await recordReportEntry({
      sport: 'basketball',
      scenario: 'K2.3 Toggling camera preserves game state',
      measured: { phaseBefore: snapBefore?.phase, phaseAfter: snapAfter?.phase },
      passed: snapAfter?.phase === snapBefore?.phase,
    })
  })

  // -------------------------------------------------------------------------
  // K2.5: Busy camera (NotReadableError): retries once then recovers or reports error
  // -------------------------------------------------------------------------
  test('camera 5: transient hardware busy retries once', async ({ page }) => {
    await setupMockApi(page, 'hockey')

    // Subtest 5a: 1 transient failure -> recovers on retry
    await page.goto('/?e2e=1')
    await page.evaluate(() => {
      window.__gumCalls = 0
      window.__gumFailures = ['NotReadableError']
    })
    await openGamePage(page, 'hockey')
    await page.getByRole('button', { name: 'Bật camera thực tế' }).click()

    await expect.poll(async () => {
      return await page.evaluate(() => window.__gumCalls)
    }, { timeout: 4000 }).toBe(2)

    // Verify video recovers and runs
    await expect.poll(async () => {
      return await page.evaluate(() => {
        const v = document.querySelector('main video') as HTMLVideoElement | null
        return Boolean(v && v.readyState >= 2)
      })
    }, { timeout: 4000 }).toBe(true)

    // Subtest 5b: 2 failures -> exhausts retry and shows error
    const closeBtn = page.locator('main button:has-text("Quay lại kết quả")').first()
    await closeBtn.click()
    await page.waitForTimeout(600)

    await page.evaluate(() => {
      window.__gumCalls = 0
      window.__gumFailures = ['NotReadableError', 'NotReadableError']
    })

    const openBtn = page.getByRole('button', { name: 'Xem luật / Trải nghiệm 3D' })
    await openBtn.click()
    await page.getByRole('button', { name: 'Bật camera thực tế' }).click()

    await expect.poll(async () => {
      return await page.evaluate(() => window.__gumCalls)
    }, { timeout: 4000 }).toBe(2)

    const errorMsg = page.locator('main').getByText('Không mở được camera. Bạn vẫn chơi được ở chế độ nền ảo.')
    await expect(errorMsg).toBeVisible()

    await recordReportEntry({
      sport: 'hockey',
      scenario: 'K2.5 Transient hardware busy retry logic',
      measured: { retryAttempts: 2 },
      passed: true,
    })
  })

  // -------------------------------------------------------------------------
  // K2.6: Seamless handoff between Scan screen and AR Dialog
  // -------------------------------------------------------------------------
  test('camera 6: camera handoff Scan -> Dialog -> Scan with no collision', async ({ page }) => {
    await setupMockApi(page, 'tennis')
    await page.goto('/?e2e=1')
    const toggle = page.getByRole('switch', { name: 'Tự hiện AR sau khi quét' })
    await expect(toggle).toBeChecked()
    await page.getByRole('button', { name: 'Quét đa khung hình' }).click()
    const overlay = page.locator('[aria-label="Mô hình 3D trên camera"]')
    await expect(overlay.locator('model-viewer')).toHaveJSProperty('loaded', true, { timeout: 15000 })
    const calls = await page.evaluate(() => window.__gumCalls)
    const download = page.waitForEvent('download')
    await overlay.getByRole('button', { name: 'Chụp ảnh AR' }).click()
    expect((await download).suggestedFilename()).toBe('sportsnap-ar-tennis.png')
    await overlay.getByRole('button', { name: 'Tắt lớp 3D trên camera' }).click()
    await expect(overlay).toHaveCount(0)
    await expect(page.locator('section[aria-label="Kết quả nhận diện"]')).toBeVisible()
    await toggle.uncheck()
    await toggle.check()
    await expect(overlay).toBeVisible()
    await overlay.getByRole('button', { name: 'Quét lại' }).click()
    await expect(overlay).toHaveCount(0)
    await expect(overlay.locator('model-viewer')).toHaveJSProperty('loaded', true, { timeout: 12000 })
    expect(await page.evaluate(() => window.__gumCalls)).toBe(calls)
    await overlay.getByRole('button', { name: 'Mini-game' }).click()
    await expect(page.locator('dialog[open]')).toBeVisible()
    expect(await page.evaluate(() => window.__tracks.every(t => t.readyState === 'ended'))).toBe(true)
    await page.getByRole('button', { name: 'Bật camera thực tế' }).click()

    // Wait for dialog camera to be active
    await expect.poll(async () => {
      return await page.evaluate(() => {
        const v = document.querySelector('dialog[open] video') as HTMLVideoElement | null
        return Boolean(v && v.readyState >= 2)
      })
    }, { timeout: 6000 }).toBe(true)

    // Close the AR dialog
    const closeBtn = page.locator('dialog[open] button[aria-label="Đóng trình xem AR"]').first()
    await closeBtn.click()
    await expect(page.locator('dialog[open]')).toHaveCount(0)

    // Verify video on scan screen is live again
    await expect.poll(async () => {
      return await page.evaluate(() => {
        const v = document.querySelector('video')
        return Boolean(v && v.readyState >= 2)
      })
    }, { timeout: 6000 }).toBe(true)

    await toggle.uncheck()
    await page.reload()
    await expect(toggle).not.toBeChecked()
    await recordReportEntry({
      sport: 'tennis',
      scenario: 'K2.6 Camera handoff between Scan and Game',
      measured: { handoffClean: true },
      passed: true,
    })
  })
})
