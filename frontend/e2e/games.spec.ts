import { test, expect } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promises as fs } from 'node:fs'
import {
  openGamePage,
  startGame,
  getGameSnapshot,
  swipeShoot,
  waitForTimingHit,
  playSteerToWin,
  playRallyMatch,
  playReflexToWin,
  playRhythmSwimToWin,
  waitUntilGameOver,
  shootBasketball,
  setupCameraTracking,
  setupMockApi,
  recordReportEntry,
} from './helpers'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPORT_DIR = path.resolve(__dirname, '..', 'e2e-report')

test.beforeAll(async () => {
  await fs.mkdir(REPORT_DIR, { recursive: true })
})

test.describe('Interactive AR Games - All 20 Sports', () => {
  test.beforeEach(async ({ page }) => {
    const consoleErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text()
        if (!text.includes('model-viewer') && !text.includes('404')) {
          consoleErrors.push(text)
        }
      }
    })
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message)
    })
    ;(page as unknown as { __errors: string[] }).__errors = consoleErrors
    await setupCameraTracking(page)
  })

  test.afterEach(async ({ page }) => {
    const errors = (page as unknown as { __errors?: string[] }).__errors || []
    expect(errors, `Unexpected errors occurred: ${errors.join('; ')}`).toEqual([])
  })

  test('mobile controls stay reachable and counters clear the controls before any auto-scroll', async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width: 360, height: 800 })
    const { setLabel } = await setupMockApi(page)
    await page.goto('/?e2e=1')
    const stage = page.locator('[data-game-stage]')
    for (const label of ['basketball', 'soccer', 'high jump', 'swimming']) {
      await test.step(label, async () => {
        setLabel(label)
        await openGamePage(page, label)
        await startGame(page)
        await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')
        // Only scroll the stage vertically. Clicking a clipped button can reveal it and mask the bug.
        await stage.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
        const controls = stage.locator('[data-game-hud] button')
        await expect(controls).toHaveCount(4)
        const bounds = await stage.boundingBox()
        for (const button of await controls.all()) {
          const box = await button.boundingBox()
          expect(box!.width).toBeGreaterThanOrEqual(44)
          expect(box!.height).toBeGreaterThanOrEqual(44)
          expect(box!.x).toBeGreaterThanOrEqual(bounds!.x)
          expect(box!.x + box!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width)
          expect(await button.evaluate(el => {
            const r = el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          })).toBe(true)
        }
        if (label === 'high jump' || label === 'swimming') {
          const counter = stage.locator('[data-game-counter]')
          await expect(counter).toContainText(label === 'high jump' ? 'Lượt còn' : '⏱')
          const rect = await counter.boundingBox()
          const bar = await stage.locator('[data-game-hud]').boundingBox()
          expect(rect!.y + rect!.height).toBeLessThanOrEqual(bar!.y)
        }
        await page.getByRole('button', { name: 'Quay lại kết quả' }).click()
      })
    }
  })

  // -------------------------------------------------------------------------
  // 1. Basketball & Soccer (Dedicated Three.js 3D AR Games + >=44px HUD)
  // -------------------------------------------------------------------------
  test('sport: basketball (Three.js physics + >=44px HUD)', async ({ page }) => {
    test.setTimeout(120000)
    await setupMockApi(page, 'basketball')
    await page.goto('/?e2e=1')
    await openGamePage(page, 'basketball')

    for (const pattern of [/Tắt âm thanh|Bật âm thanh/, /Tắt camera thực tế|Bật camera thực tế/, /^Chơi lại$/]) {
      const box = await page.locator('main').getByRole('button', { name: pattern }).first().boundingBox()
      expect(box, `Missing button matching ${String(pattern)}`).not.toBeNull()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)
    }

    async function shootSeries(speed: number, count = 5): Promise<{ flew: number; goals: number }> {
      const scoreBefore = (await getGameSnapshot(page))?.score ?? 0
      let flew = 0
      for (let shot = 0; shot < count; shot++) {
        await expect.poll(async () => (await getGameSnapshot(page))?.ballState, { timeout: 6000 }).toBe('idle')
        await shootBasketball(page, speed)
        await expect.poll(async () => (await getGameSnapshot(page))?.ballState, { timeout: 3000 }).not.toBe('idle')
        flew++
        await expect.poll(async () => (await getGameSnapshot(page))?.ballState, { timeout: 6000 }).toBe('idle')
      }
      const scoreAfter = (await getGameSnapshot(page))?.score ?? 0
      return { flew, goals: (scoreAfter - scoreBefore) / 2 }
    }

    const res170 = await shootSeries(1.70, 5)
    expect(res170.flew).toBe(5)
    expect(res170.goals).toBeGreaterThanOrEqual(4)

    const bestInStorage = await page.evaluate(() => localStorage.getItem('sportsnap.ar-best.basketball'))
    expect(bestInStorage).not.toBeNull()

    await page.locator('main button[aria-label="Chơi lại"]').click()
    await expect.poll(async () => (await getGameSnapshot(page))?.score).toBe(0)

    const res080 = await shootSeries(0.80, 3)
    expect(res080.goals).toBe(0)

    await page.screenshot({ path: path.join(REPORT_DIR, 'basketball.png') })
    await recordReportEntry({
      sport: 'basketball',
      scenario: 'Three.js physics + 44px HUD',
      measured: { series_1_70: res170, series_0_80: res080 },
      passed: res170.goals >= 4 && res080.goals === 0,
    })
  })

  test('sport: soccer (Three.js 3D penalty + >=44px HUD)', async ({ page }) => {
    await setupMockApi(page, 'soccer')
    await page.goto('/?e2e=1')
    await openGamePage(page, 'soccer')

    for (const pattern of [/Tắt âm thanh|Bật âm thanh/, /Tắt camera thực tế|Bật camera thực tế/, /^Chơi lại$/]) {
      const box = await page.locator('main').getByRole('button', { name: pattern }).first().boundingBox()
      expect(box, `Missing button matching ${String(pattern)}`).not.toBeNull()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)
    }

    await page.screenshot({ path: path.join(REPORT_DIR, 'soccer.png') })
    await recordReportEntry({
      sport: 'soccer',
      scenario: 'Three.js 3D penalty AR mount & 44px HUD',
      measured: { mounted: true },
      passed: true,
    })
  })

  // -------------------------------------------------------------------------
  // 2. Shoot Mode (7 sports)
  // -------------------------------------------------------------------------
  const SHOOT_SPORTS = [
    { label: 'american football', static: true },
    { label: 'golf', static: true },
    { label: 'hockey', static: false },
    { label: 'field hockey', static: false },
    { label: 'archery', static: false },
    { label: 'polo', static: false },
    { label: 'volleyball', static: false },
  ]

  for (const item of SHOOT_SPORTS) {
    test(`sport: ${item.label} (mode: shoot)`, async ({ page }) => {
      test.setTimeout(60000)
      await setupMockApi(page, item.label)
      await page.goto('/?e2e=1')
      await openGamePage(page, item.label)

      const soundBox = await page.locator('main').getByRole('button', { name: /Tắt âm thanh|Bật âm thanh/ }).boundingBox()
      expect(soundBox!.width).toBeGreaterThanOrEqual(44)
      expect(soundBox!.height).toBeGreaterThanOrEqual(44)

      await startGame(page)
      await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')

      for (let attempt = 0; attempt < 8; attempt++) {
        const snap = await getGameSnapshot(page)
        if (!snap || snap.phase !== 'playing') break
        await swipeShoot(page, snap.openAimX ?? snap.targetX ?? 0.5)
      }

      await expect.poll(async () => (await getGameSnapshot(page))?.phase, { timeout: 6000 }).toBe('over')
      const finalSnap = await getGameSnapshot(page)
      expect(finalSnap!.score).toBeGreaterThanOrEqual(item.static ? 10 : 4)

      const best = await page.evaluate((lbl) => localStorage.getItem(`sportsnap.ar-best.${lbl}`), item.label)
      expect(best).not.toBeNull()

      await page.screenshot({ path: path.join(REPORT_DIR, `${item.label}.png`) })
      await recordReportEntry({
        sport: item.label,
        scenario: '8 attempts sport-authentic shoot',
        measured: { finalScore: finalSnap?.score, bestRecord: best },
        passed: (finalSnap?.score ?? 0) >= (item.static ? 12 : 4),
      })
    })
  }

  // -------------------------------------------------------------------------
  // 3. Visually Synchronized Timing Mode (4 sports)
  // -------------------------------------------------------------------------
  const TIMING_SPORTS = [
    'baseball',
    'high jump',
    'uneven bars',
    'figure skating women',
  ]

  for (const sport of TIMING_SPORTS) {
    test(`sport: ${sport} (mode: timing synchronized)`, async ({ page }) => {
      test.setTimeout(60000)
      await setupMockApi(page, sport)
      await page.goto('/?e2e=1')
      await openGamePage(page, sport)

      await startGame(page)
      await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')

      for (let attempt = 0; attempt < 8; attempt++) {
        const snap = await getGameSnapshot(page)
        if (!snap || snap.phase !== 'playing') break
        await waitForTimingHit(page)
      }

      await expect.poll(async () => (await getGameSnapshot(page))?.phase, { timeout: 6000 }).toBe('over')
      const finalSnap = await getGameSnapshot(page)
      expect(finalSnap!.score).toBeGreaterThanOrEqual(8)

      await page.screenshot({ path: path.join(REPORT_DIR, `${sport}.png`) })
      await recordReportEntry({
        sport,
        scenario: '8 attempts visually synchronized timing',
        measured: { finalScore: finalSnap?.score },
        passed: (finalSnap?.score ?? 0) >= 8,
      })
    })
  }

  // -------------------------------------------------------------------------
  // 4. Steer Mode (3 sports: formula 1 racing, canoe slamon, roller derby)
  // -------------------------------------------------------------------------
  for (const sport of ['formula 1 racing', 'canoe slamon', 'roller derby']) {
    test(`sport: ${sport} (mode: steer win & idle lose)`, async ({ page }) => {
      test.setTimeout(60000)
      await setupMockApi(page, sport)
      await page.goto('/?e2e=1')
      await openGamePage(page, sport)

      await startGame(page)
      await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')
      await playSteerToWin(page)

      await expect.poll(async () => (await getGameSnapshot(page))?.phase, { timeout: 6000 }).toBe('over')
      const winSnap = await getGameSnapshot(page)
      expect(winSnap?.result).toBe('win')
      await page.screenshot({ path: path.join(REPORT_DIR, `${sport}.png`) })

      await page.locator('main').getByRole('button', { name: 'Chơi lại' }).last().click()
      await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')
      await waitUntilGameOver(page, 19000)
      const loseSnap = await getGameSnapshot(page)
      expect(loseSnap?.phase).toBe('over')
      expect(loseSnap?.result).toBe('lose')

      await recordReportEntry({
        sport,
        scenario: '1-finger steer (win) vs idle (lose)',
        measured: { winScore: winSnap?.score, loseScore: loseSnap?.score },
        passed: winSnap?.result === 'win' && loseSnap?.result === 'lose',
      })
    })
  }

  // -------------------------------------------------------------------------
  // 5. Rally Mode (tennis)
  // -------------------------------------------------------------------------
  test('sport: tennis (mode: rally court bounce)', async ({ page }) => {
    test.setTimeout(60000)
    await setupMockApi(page, 'tennis')
    await page.goto('/?e2e=1')
    await openGamePage(page, 'tennis')

    await startGame(page)
    await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')
    await playRallyMatch(page)

    await expect.poll(async () => (await getGameSnapshot(page))?.phase, { timeout: 6000 }).toBe('over')
    const snap = await getGameSnapshot(page)
    expect(snap?.result).toBe('win')
    expect(snap!.score).toBeGreaterThanOrEqual(10)

    await page.screenshot({ path: path.join(REPORT_DIR, 'tennis.png') })
    await recordReportEntry({
      sport: 'tennis',
      scenario: 'court bounce rally taps',
      measured: { finalScore: snap?.score, result: snap?.result },
      passed: snap?.result === 'win',
    })
  })

  // -------------------------------------------------------------------------
  // 6. Reflex Mode (boxing, olympic wrestling)
  // -------------------------------------------------------------------------
  for (const sport of ['boxing', 'olympic wrestling']) {
    test(`sport: ${sport} (mode: reflex win & idle lose)`, async ({ page }) => {
      test.setTimeout(60000)
      await setupMockApi(page, sport)
      await page.goto('/?e2e=1')
      await openGamePage(page, sport)

      await startGame(page)
      await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')
      await playReflexToWin(page)

      await expect.poll(async () => (await getGameSnapshot(page))?.phase, { timeout: 6000 }).toBe('over')
      const winSnap = await getGameSnapshot(page)
      expect(winSnap?.result).toBe('win')
      await page.screenshot({ path: path.join(REPORT_DIR, `${sport}.png`) })

      await page.locator('main').getByRole('button', { name: 'Chơi lại' }).last().click()
      await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')
      await waitUntilGameOver(page, 18000)
      const loseSnap = await getGameSnapshot(page)
      expect(loseSnap?.phase).toBe('over')
      expect(loseSnap?.result).toBe('lose')

      await recordReportEntry({
        sport,
        scenario: 'reflex pad hits (win) vs idle (lose)',
        measured: { winScore: winSnap?.score, koMeter: winSnap?.koMeter, loseScore: loseSnap?.score },
        passed: winSnap?.result === 'win' && loseSnap?.result === 'lose',
      })
    })
  }

  // -------------------------------------------------------------------------
  // 7. Rhythm Mode (swimming)
  // -------------------------------------------------------------------------
  test('sport: swimming (mode: rhythm 50m alternating + 25m turn)', async ({ page }) => {
    test.setTimeout(60000)
    await setupMockApi(page, 'swimming')
    await page.goto('/?e2e=1')
    await openGamePage(page, 'swimming')

    await startGame(page)
    await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')
    await playRhythmSwimToWin(page)

    await expect.poll(async () => (await getGameSnapshot(page))?.phase, { timeout: 6000 }).toBe('over')
    const winSnap = await getGameSnapshot(page)
    expect(winSnap?.result).toBe('win')
    expect(winSnap?.playerProgress).toBeGreaterThanOrEqual(1)
    await page.screenshot({ path: path.join(REPORT_DIR, 'swimming.png') })

    await page.locator('main').getByRole('button', { name: 'Chơi lại' }).last().click()
    await expect.poll(async () => (await getGameSnapshot(page))?.phase).toBe('playing')
    await waitUntilGameOver(page, 18000)
    const loseSnap = await getGameSnapshot(page)
    expect(loseSnap?.phase).toBe('over')
    expect(loseSnap?.result).toBe('lose')

    await recordReportEntry({
      sport: 'swimming',
      scenario: 'alternating L/R cadence + 25m flip turn vs idle',
      measured: { winScore: winSnap?.score, loseScore: loseSnap?.score },
      passed: winSnap?.result === 'win' && loseSnap?.result === 'lose',
    })
  })

  test('sport: archery pull-down bowstring release fires arrow cleanly', async ({ page }) => {
    await setupMockApi(page, 'archery')
    await page.goto('/?e2e=1')
    await openGamePage(page, 'archery')
    await startGame(page)

    const before = await getGameSnapshot(page)
    expect(before?.phase).toBe('playing')
    expect(before?.left).toBe(8)

    await page.evaluate(async () => {
      const canvas = document.querySelector('main canvas') as HTMLCanvasElement
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const sx = rect.left + rect.width / 2
      const sy = rect.top + rect.height * 0.68
      canvas.dispatchEvent(new PointerEvent('pointerdown', {
        clientX: sx, clientY: sy, pointerId: 1, bubbles: true, cancelable: true,
      }))
      await new Promise((r) => setTimeout(r, 80))
      window.dispatchEvent(new PointerEvent('pointermove', {
        clientX: sx, clientY: sy + 105, pointerId: 1, bubbles: true, cancelable: true,
      }))
      await new Promise((r) => setTimeout(r, 120))
      window.dispatchEvent(new PointerEvent('pointerup', {
        clientX: sx, clientY: sy + 105, pointerId: 1, bubbles: true, cancelable: true,
      }))
    })

    await expect.poll(async () => (await getGameSnapshot(page))?.left, { timeout: 3000 }).toBe(7)
  })
})
