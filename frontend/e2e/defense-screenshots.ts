import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const DEFENSE_LAPTOP_VIEWPORT = { width: 1280, height: 800 } as const
export const DEFENSE_SCREENSHOT_DIR = path.resolve(__dirname, '..', 'e2e-report', 'defense')

export interface CaptureScreenOptions {
  fullPage?: boolean
}

export interface CaptureAllViewsOptions {
  include3dGame?: boolean
}

export async function ensureDefenseScreenshotDir(): Promise<string> {
  await fs.mkdir(DEFENSE_SCREENSHOT_DIR, { recursive: true })
  return DEFENSE_SCREENSHOT_DIR
}

async function waitForLayoutAndFonts(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if ('fonts' in document) {
      await document.fonts.ready
    }
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve())
      })
    })
  })
}

export async function captureDefenseScreen(
  page: Page,
  filename: string,
  opts?: CaptureScreenOptions,
): Promise<string> {
  const safeName = path.basename(filename)
  if (!safeName || safeName !== filename || !safeName.toLowerCase().endsWith('.png')) {
    throw new Error(`Invalid defense screenshot filename: ${filename}`)
  }
  await ensureDefenseScreenshotDir()
  const currentViewport = page.viewportSize()
  if (
    !currentViewport ||
    currentViewport.width !== DEFENSE_LAPTOP_VIEWPORT.width ||
    currentViewport.height !== DEFENSE_LAPTOP_VIEWPORT.height
  ) {
    await page.setViewportSize(DEFENSE_LAPTOP_VIEWPORT)
  }
  await waitForLayoutAndFonts(page)

  const targetPath = path.resolve(DEFENSE_SCREENSHOT_DIR, safeName)
  if (!targetPath.startsWith(DEFENSE_SCREENSHOT_DIR + path.sep)) {
    throw new Error(`Screenshot target escaped defense directory: ${targetPath}`)
  }

  await page.screenshot({
    path: targetPath,
    fullPage: opts?.fullPage ?? true,
  })
  return targetPath
}

async function clickNavTab(page: Page, label: string): Promise<void> {
  const navBtn = page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: label }).first()
  await navBtn.waitFor({ state: 'visible', timeout: 10000 })
  await navBtn.click()
}

export async function captureAllMainDefenseViews(
  page: Page,
  options?: CaptureAllViewsOptions,
): Promise<string[]> {
  await page.setViewportSize(DEFENSE_LAPTOP_VIEWPORT)
  const captured: string[] = []

  // 1. Scan Home (Light mode)
  await page.goto('/?tab=scan')
  const gallerySwitch = page.locator('div[role="group"][aria-label="Chế độ nhận diện"] button', {
    hasText: /Thư viện|Ảnh/,
  }).first()
  if (await gallerySwitch.isVisible().catch(() => false)) {
    if ((await gallerySwitch.getAttribute('aria-pressed')) !== 'true') {
      await gallerySwitch.click()
    }
  }
  await page.locator('button', { hasText: 'Bóng rổ' }).first().waitFor({ state: 'visible', timeout: 10000 })
  captured.push(await captureDefenseScreen(page, '01-scan-home-light.png'))

  // 2. Scan 2-column result + active Grad-CAM
  await page.locator('button', { hasText: 'Bóng rổ' }).first().click()
  await page.locator('ol[aria-label="Ba dự đoán hàng đầu"]').waitFor({ state: 'visible', timeout: 15000 })
  const gradcamToggle = page.locator('button', { hasText: /Grad-CAM|Vùng AI chú ý/i }).first()
  await gradcamToggle.waitFor({ state: 'visible', timeout: 10000 })
  await gradcamToggle.click()
  await page.getByText('Vùng đỏ là nơi AI chú ý').first().waitFor({ state: 'visible', timeout: 15000 })
  await page.locator('img[src^="data:image/png;base64,"]').first().waitFor({ state: 'visible', timeout: 15000 })
  captured.push(await captureDefenseScreen(page, '02-scan-result-2col-gradcam.png'))

  // 3. Scan uncertain (<60%) hard sample
  const hardBtn = page.locator('button[data-sample-hard="true"], button:has-text("Ảnh khó"), button:has-text("Thử ảnh khó")').first()
  await hardBtn.waitFor({ state: 'visible', timeout: 10000 })
  await hardBtn.click()
  await page.getByText('AI chưa chắc, bạn giúp chọn môn đúng nhé').first().waitFor({ state: 'visible', timeout: 15000 })
  captured.push(await captureDefenseScreen(page, '03-scan-uncertain-under60.png'))

  // 4. Unified Hàng loạt & Kho ảnh + optional Kho ảnh Grad-CAM detail
  await clickNavTab(page, 'Hàng loạt & Kho ảnh')
  captured.push(await captureDefenseScreen(page, '04-bulk-and-library.png'))

  const librarySubTab = page.getByRole('button', { name: /Kho ảnh/i }).first()
  if (await librarySubTab.isVisible().catch(() => false)) {
    await librarySubTab.click()
    await page.waitForTimeout(400)
    const firstLibItem = page.locator('[data-library-card], article button, main [role="button"]').first()
    if (await firstLibItem.isVisible().catch(() => false)) {
      await firstLibItem.click()
      const detailCamBtn = page.locator('button', { hasText: /Grad-CAM|Vùng AI chú ý/i }).first()
      if (await detailCamBtn.isVisible().catch(() => false)) {
        await detailCamBtn.click()
        await page.getByText('Vùng đỏ là nơi AI chú ý').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => undefined)
        captured.push(await captureDefenseScreen(page, '04b-library-gradcam.png'))
        await page.keyboard.press('Escape')
      }
    }
  }

  // 5. Enriched Thống kê thực nghiệm
  await clickNavTab(page, 'Thống kê thực nghiệm')
  await page.getByText('MobileNetV2').first().waitFor({ state: 'visible', timeout: 10000 })
  captured.push(await captureDefenseScreen(page, '05-insights-stats.png'))

  // 6. Khám phá (containing Luật môn)
  await clickNavTab(page, 'Khám phá')
  await page.getByText(/Luật/i).first().waitFor({ state: 'visible', timeout: 10000 })
  captured.push(await captureDefenseScreen(page, '06-explore-rules.png'))

  // 7. Dedicated 3D Game page (optional)
  if (options?.include3dGame !== false) {
    await clickNavTab(page, 'Phân loại & Giải thích')
    await page.locator('button', { hasText: 'Bóng rổ' }).first().click()
    const open3dBtn = page.getByRole('button', { name: 'Xem luật / Trải nghiệm 3D' }).first()
    await open3dBtn.waitFor({ state: 'visible', timeout: 15000 })
    await open3dBtn.click()
    await page.getByRole('button', { name: /Quay lại kết quả/i }).first().waitFor({ state: 'visible', timeout: 15000 })
    captured.push(await captureDefenseScreen(page, '07-game-3d-page.png'))
  }

  return captured
}
