import { test, expect } from '@playwright/test'
import { DUMMY_JPEG, setupCameraTracking, setupMockApi } from './helpers'

test.describe('Sport Rules Feature (Luật môn)', () => {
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

  test('browse 20 sports, search, inspect detail SVG + quiz, compare 2 sports, and jump to 3D preview', async ({ page }) => {
    await setupMockApi(page, 'basketball')
    await page.goto('/?e2e=1')

    // Open Luật môn tab
    await page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: 'Luật môn' }).click()
    await expect(page.getByRole('heading', { name: 'Cẩm nang Luật 20 Môn Thể Thao' })).toBeVisible()

    // Search diacritic-insensitive Vietnamese term
    const searchInput = page.getByLabel('Tìm kiếm môn thể thao, thuật ngữ hoặc quy tắc')
    await searchInput.fill('bong ro')
    await expect(page.getByRole('heading', { name: 'Bóng rổ' })).toBeVisible()
    await page.getByRole('heading', { name: 'Bóng rổ' }).click()

    // Detail view: SVG diagram & 4 inner tabs
    await expect(page.locator('svg[aria-label="Sơ đồ khu vực thi đấu môn Bóng rổ"]')).toBeVisible()
    await page.getByRole('tab', { name: /Lỗi & Phạt/ }).click()
    await expect(page.getByText('Lỗi cá nhân (Personal Foul)')).toBeVisible()

    await page.getByRole('tab', { name: /Quiz nhanh/ }).click()
    await page.getByRole('button', { name: /B\. 5 lỗi/ }).click()
    await expect(page.getByText('Chính xác!')).toBeVisible()

    // Compare mode from detail view
    await page.getByRole('button', { name: 'So sánh môn' }).click()
    await expect(page.getByRole('heading', { name: 'So Sánh Luật 2 Môn Thể Thao' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Bảng so sánh 2 môn thể thao' })).toBeVisible()

    // Return to detail and jump to 3D preview on Scan page
    await page.getByRole('button', { name: 'Chi tiết →' }).first().click()
    await page.getByRole('button', { name: /Xem 3D & Chơi AR/ }).click()
    await expect(page.locator('section[aria-label^="Luật chơi nhanh môn"]')).toBeVisible()
  })

  test('Scan page shows Quick Rules + Rule Drawer for certain results and quick disambiguation for uncertain results', async ({ page }) => {
    await setupMockApi(page, 'basketball', {
      label: 'basketball',
      confidence: 0.96,
      is_uncertain: false,
      threshold: 0.6,
      top3: [
        { label: 'basketball', confidence: 0.96 },
        { label: 'volleyball', confidence: 0.03 },
        { label: 'soccer', confidence: 0.01 },
      ],
    })
    await page.goto('/?e2e=1')

    await page.locator('div[role="group"][aria-label="Chế độ nhận diện"] button:has-text("Thư viện")').click()
    await page.locator('#scan-image').setInputFiles({
      name: 'basketball_clear.jpg',
      mimeType: 'image/jpeg',
      buffer: DUMMY_JPEG,
    })

    await expect(page.locator('section[aria-label="Luật chơi nhanh môn Bóng rổ"]')).toBeVisible({ timeout: 8000 })

    // Open slide-over Rule Drawer
    await page.locator('section[aria-label="Kết quả nhận diện"] button:has-text("Luật nhanh")').click()
    const drawer = page.locator('dialog[open][aria-label="Luật nhanh môn Bóng rổ"]')
    await expect(drawer).toBeVisible()
    await drawer.getByRole('button', { name: /Mở cẩm nang đầy đủ/ }).click()
    await expect(page.locator('svg[aria-label="Sơ đồ khu vực thi đấu môn Bóng rổ"]')).toBeVisible()

    // Now test uncertain disambiguation flow
    await setupMockApi(page, 'hockey', {
      label: 'hockey',
      confidence: 0.51,
      is_uncertain: true,
      threshold: 0.6,
      top3: [
        { label: 'hockey', confidence: 0.51 },
        { label: 'field hockey', confidence: 0.34 },
        { label: 'roller derby', confidence: 0.09 },
      ],
    })
    await page.locator('nav[aria-label="Điều hướng chính"] button', { hasText: 'Quét' }).click()
    await page.locator('#scan-image').setInputFiles({
      name: 'hockey_ambiguous.jpg',
      mimeType: 'image/jpeg',
      buffer: DUMMY_JPEG,
    })

    await expect(page.getByText('Phân biệt nhanh 2 gợi ý hàng đầu')).toBeVisible({ timeout: 8000 })
    await page.getByRole('button', { name: 'So sánh đầy đủ' }).click()
    await expect(page.getByRole('heading', { name: 'So Sánh Luật 2 Môn Thể Thao' })).toBeVisible()
  })
})
