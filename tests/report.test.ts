import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { openLedger } from '../server/ledger.ts'
import { groupSales, inventory, summarize } from '../src/analytics.ts'

let db: Awaited<ReturnType<typeof openLedger>>
before(async () => {
  db = await openLedger()
})
after(async () => {
  await db?.close()
})

const week = { start: '2026-12-01', end: '2026-12-07' }
test('продажа с двумя партиями и тремя расходами учтена один раз', async () => {
  const report = await db.report(week)
  assert.deepEqual(report.totals, {
    revenue: 690000,
    cost: 400000,
    expenses: 129000,
    profit: 161000,
    qty: 5,
  })
  assert.deepEqual(
    report.sales[0].lots.map((l) => [l.date, l.qty, l.price]),
    [
      ['2026-12-01', 1, 80000],
      ['2026-12-03', 1, 100000],
    ],
  )
  assert.deepEqual(
    report.sales.map((s) => s.profit),
    [65000, 20000, 76000],
  )
  assert.deepEqual(
    report.receipts.map((r) => r.remaining),
    [0, 1, 3],
  )
})

test('разрезы сохраняют суммы, состав продаж и стоимость доступных партий', async () => {
  const report = await db.report(week)
  const products = groupSales(report.sales, (sale) => sale.product)
  const markets = groupSales(report.sales, (sale) => sale.market)
  assert.deepEqual(
    products.map((g) => [g.name, g.amounts.profit]),
    [
      ['Товар А', 85000],
      ['Товар Б', 76000],
    ],
  )
  assert.deepEqual(
    markets.map((g) => [g.name, g.amounts.expenses, g.amounts.profit]),
    [
      ['Ozon', 99000, 141000],
      ['WB', 30000, 20000],
    ],
  )
  assert.deepEqual(
    markets[0].sales.map((s) => s.id),
    [1, 3],
  )
  assert.deepEqual(summarize(report.sales).fees, {
    commission: 69000,
    logistics: 27000,
    ads: 33000,
  })
  const stock = inventory(report)
  assert.equal(stock.value, 280000)
  assert.equal(stock.qty, 4)
  assert.deepEqual(
    stock.items.map((i) => [i.product, i.value, i.lots.map((l) => l.id)]),
    [
      ['Товар А', 100000, [2]],
      ['Товар Б', 180000, [3]],
    ],
  )
})

test('границы периода меняют обороты и исключают будущие списания из остатков', async () => {
  const day = await db.report({ start: '2026-12-06', end: '2026-12-06' })
  assert.equal(day.totals.profit, 20000)
  assert.equal(day.totals.cost, 100000)
  assert.deepEqual(
    day.receipts.map((r) => r.remaining),
    [0, 1, 5],
  )
  const early = await db.report({ ...week, end: '2026-12-04' })
  assert.deepEqual(early.sales, [])
  assert.deepEqual(
    groupSales(early.sales, (sale) => sale.market),
    [],
  )
  assert.equal(inventory(early).value, 680000)
  assert.equal(inventory(day).value, 400000)
  assert.deepEqual(
    early.receipts.map((r) => r.remaining),
    [1, 3, 5],
  )
})

test('запись атомарна при дефиците и пересчитывает поздние продажи', async () => {
  const sale = {
    requestId: crypto.randomUUID(),
    kind: 'sale',
    market: 'Ozon',
    product: 'Товар А',
    qty: 2,
    price: 150000,
    date: '2026-12-04',
    commission: 0,
    logistics: 0,
    ads: 0,
  } as const
  await assert.rejects(db.add(sale), /06.12.2026.*не хватает 1/)
  assert.equal((await db.report(week)).totals.profit, 161000)
  const receipt = {
    requestId: crypto.randomUUID(),
    kind: 'receipt',
    product: 'Товар А',
    qty: 1,
    price: 90000,
    date: '2026-12-02',
  } as const
  await db.add(receipt)
  await db.add(receipt)
  await assert.rejects(db.add({ ...receipt, qty: 2 }), /уже использован/)
  const updated = await db.report(week)
  assert.equal(updated.totals.profit, 171000)
  assert.deepEqual(
    updated.receipts.map((r) => r.remaining),
    [0, 0, 2, 3],
  )
  await db.add({ ...sale, date: '2026-12-08', commission: 10000, logistics: 5000, ads: 2500 })
  const next = await db.report({ ...week, end: '2026-12-08' })
  assert.equal(next.sales.at(-1)?.profit, 82500)
  assert.equal(next.totals.profit, 253500)
  assert.equal((await db.report(week)).totals.profit, 171000)
})
