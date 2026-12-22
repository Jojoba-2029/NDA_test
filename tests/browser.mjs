import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'

process.env.NDA_DB = 'memory://'
const server = await preview({
  mode: 'smoke',
  preview: { host: '127.0.0.1', port: 4317, strictPort: true },
})
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 } })
  await page.route(/^https:/, (route) => route.abort())
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.locator('dialog [name=' + name + ']')
  const expectText = async (text) =>
    page.getByText(text).filter({ visible: true }).first().waitFor()
  await page.goto('http://127.0.0.1:4317/')
  await expectText('23,33 %')
  await button('По площадкам').click()
  await button('Wildberries').click()
  await expectText('Себестоимость по FIFO')
  await page.keyboard.press('Escape')
  await button('Операции').click()
  await page.locator('summary').first().click()
  await expectText('Партия №1 · 01.12.2026 · 1 × 800 ₽')
  await button('Остатки').click()
  await expectText('Партия №2 · 03.12.2026 · 1 × 1 000 ₽')
  await button('Обзор').click()
  await button('Добавить операцию').click()
  await field('date').fill('2026-12-02')
  await field('price').fill('900,00')
  await button('Сохранить').click()
  await expectText('1 710 ₽')
  await page.reload()
  await expectText('3 800 ₽')

  await page.setViewportSize({ width: 375, height: 812 })
  await button('Добавить операцию').click()
  await button('Продажа').click()
  await field('qty').fill('3')
  await field('price').fill('1500')
  await field('commission').fill('50,25')
  await button('Сохранить').click()
  await expectText('не хватает 1')
  await field('qty').fill('1')
  await field('date').fill('2026-12-08')
  await button('Сохранить').click()
  await button('Показать дату операции').click()
  await expectText('449,75 ₽')
  await button('8 декабря 2026').click()
  await page.locator('dialog input').first().fill('2026-12-01')
  await page.locator('dialog input').last().fill('2026-12-04')
  await button('Применить').click()
  await expectText('За этот период продаж нет')
  await expectText('7 700 ₽')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
  assert.deepEqual(errors, [])
  console.log('Desktop and mobile flows OK')
} finally {
  await browser.close()
  server.httpServer.close()
}
