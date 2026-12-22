export type Period = { start: string; end: string }
export type Market = 'Ozon' | 'WB'
export type Fees = { commission: number; logistics: number; ads: number }
export type Amounts = {
  qty: number
  revenue: number
  cost: number
  expenses: number
  profit: number
}
export type Lot = { date: string; qty: number; price: number }
export type Operation = Lot & { product: string; requestId: string } & (
    | { kind: 'receipt' }
    | ({ kind: 'sale'; market: Market } & Fees)
  )
export type Receipt = Lot & { id: number; product: string; remaining: number }
export type Sale = Lot &
  Fees &
  Amounts & {
    id: number
    product: string
    market: Market
    lots: (Lot & { id: number })[]
  }
export type Report = {
  products: string[]
  sales: Sale[]
  receipts: Receipt[]
  totals: Amounts
}

export interface Ledger {
  report(period: Period): Promise<Report>
  /** Reuse the same requestId when retrying the same operation. */
  add(operation: Operation): Promise<void>
}
