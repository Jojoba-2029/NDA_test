import type { Amounts, Fees, Receipt, Report, Sale } from './model.ts'

// SQL owns the cost of each sale. Roll up its posted amounts, never recompute FIFO here.
export function summarize(sales: readonly Sale[]): Amounts & { fees: Fees } {
  const totals = {
    qty: 0,
    revenue: 0,
    cost: 0,
    expenses: 0,
    profit: 0,
    fees: { commission: 0, logistics: 0, ads: 0 },
  }
  for (const sale of sales) {
    totals.qty += sale.qty
    totals.revenue += sale.revenue
    totals.cost += sale.cost
    totals.expenses += sale.expenses
    totals.profit += sale.profit
    totals.fees.commission += sale.commission
    totals.fees.logistics += sale.logistics
    totals.fees.ads += sale.ads
  }
  return totals
}

export function groupSales(sales: readonly Sale[], key: (sale: Sale) => string) {
  const groups = new Map<string, Sale[]>()
  for (const sale of sales) {
    const name = key(sale)
    const group = groups.get(name)
    if (group) group.push(sale)
    else groups.set(name, [sale])
  }
  return Array.from(groups, ([name, rows]) => ({ name, sales: rows, amounts: summarize(rows) }))
}

export function inventory({ products, receipts }: Pick<Report, 'products' | 'receipts'>) {
  // Keep the catalogue order, including products with zero stock.
  const items = products.map((product) => ({ product, lots: [] as Receipt[], qty: 0, value: 0 }))
  const byProduct = new Map(items.map((item) => [item.product, item]))
  let qty = 0
  let value = 0
  for (const lot of receipts) {
    if (!lot.remaining) continue
    const item = byProduct.get(lot.product)
    if (!item) throw Error('Нет товара для партии №' + lot.id)
    const cost = lot.remaining * lot.price
    item.lots.push(lot)
    item.qty += lot.remaining
    item.value += cost
    qty += lot.remaining
    value += cost
  }
  return { items, qty, value }
}
