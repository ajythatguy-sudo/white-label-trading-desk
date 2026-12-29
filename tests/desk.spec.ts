import { expect, test } from 'playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#position')).toContainText('Long 1')
})

test('a sell closes the long and opens only the remaining size short', async ({ page }) => {
  await page.locator('#quantity').fill('3')
  await page.locator('#sell').click()
  await expect(page.locator('#position')).toContainText('Short 2')
  await page.locator('#flatten').click()
  await expect(page.locator('#position')).toContainText('Flat')
})

test('a buy below the market rests until canceled without changing exposure', async ({ page }) => {
  await page.locator('#limit').click()
  await page.locator('#quantity').fill('1')
  await page.locator('#limit-price').fill('9999.75')
  await page.locator('#buy').click()
  await page.locator('#orders-tab').click()
  const cancel = page.locator('#ledger').getByRole('button', { name: /Cancel/i })
  await expect(cancel).toHaveCount(1)
  await cancel.click()
  await expect(cancel).toHaveCount(0)
  await expect(page.locator('#position')).toContainText('Long 1')
})

test('a rejected order leaves the position intact and the ticket usable', async ({ page }) => {
  await page.locator('#quantity').fill('6')
  await page.locator('#buy').click()
  await expect(page.locator('#feedback')).toContainText('Rejected')
  await expect(page.locator('#position')).toContainText('Long 1')
  await page.locator('#quantity').fill('4')
  await page.locator('#buy').click()
  await expect(page.locator('#position')).toContainText('Long 5')
})

test('reset rewinds the clock and restores the opening trade', async ({ page }) => {
  const clock = page.locator('#clock')
  const start = await clock.innerText()
  await page.locator('#flatten').click()
  await page.locator('#step').click()
  await expect(clock).not.toHaveText(start)
  await page.locator('#reset').click()
  await expect(clock).toHaveText(start)
  await expect(page.locator('#position')).toContainText('Long 1')
})

test('each workspace keeps its own trades and branding', async ({ page }) => {
  await page.locator('#switcher').click()
  await page.locator('#workspace-1').click()
  await expect(page.locator('#position')).toContainText('Flat')
  await page.locator('#quantity').fill('1')
  await page.locator('#sell').click()
  await page.locator('#studio').click()
  const name = '<b>North</b>'
  await page.locator('#brand-name').fill(name)
  await page.locator('#save-brand').click()
  await expect(page.locator('#brand')).toHaveText(name)
  await expect(page.locator('#brand b')).toHaveCount(0)

  await page.locator('#switcher').click()
  await page.locator('#workspace-0').click()
  await expect(page.locator('#brand')).toHaveText('Kiteframe')
  await expect(page.locator('#position')).toContainText('Long 1')
  await page.locator('#switcher').click()
  await page.locator('#workspace-1').click()
  await expect(page.locator('#brand')).toHaveText(name)
  await expect(page.locator('#position')).toContainText('Short 1')
})

test('phone layout keeps the ticket reachable without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#flatten').click()
  await expect(page.locator('#position')).toContainText('Flat')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})

test('the next gap flattens the book and locks trading until reset', async ({ page }) => {
  await page.locator('#quantity').fill('4')
  await page.locator('#buy').click()
  for (let i = 0; i < 4; i++) await page.locator('#step').click()
  await expect(page.locator('#position')).toContainText('Flat')
  await expect(page.locator('#realized')).toHaveText('−$1,230.00')
  await expect(page.locator('#buy')).toBeDisabled()
  await expect(page.locator('#sell')).toBeDisabled()
  await expect(page.locator('#ledger')).toContainText('session locked')
  await page.locator('#reset').click()
  await expect(page.locator('#buy')).toBeEnabled()
})

test('replay drives the clock and chart without requiring any outbound data request', async ({ page }) => {
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', r => {
    if (['xhr', 'fetch', 'eventsource', 'websocket'].includes(r.resourceType())) requests.push(r.url())
  })
  await page.reload()
  await page.locator('#five').click()
  await page.locator('#speed').selectOption('5')
  await page.locator('#play').click()
  await expect(page.locator('#clock')).not.toHaveText('10:46')
  await page.locator('#play').click()
  await expect(page.locator('#status')).toHaveText('Paused')
  await page.locator('#chart').press('ArrowLeft')
  await expect(page.locator('#summary')).toContainText('O')
  expect(errors).toEqual([])
  expect(requests).toEqual([])
})
