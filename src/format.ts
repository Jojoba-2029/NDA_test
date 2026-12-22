import type { Fees } from './model'

const number = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
export function money(value: number) {
  const amount = number
    .format(Math.abs(value) / 100)
    .replace(/,00$/, '')
    .replace(/^(\d)(\d{3})(?=,|$)/, '$1 $2')
  return (value < 0 ? '−' : '') + amount + ' ₽'
}

export function percent(part: number, total: number) {
  return total ? number.format((part / total) * 100) + ' %' : '—'
}

export function label(market: string) {
  return market === 'WB' ? 'Wildberries' : market
}

export const feeLabels = {
  commission: 'Комиссия',
  logistics: 'Логистика',
  ads: 'Реклама',
} satisfies Record<keyof Fees, string>

export function expenseLines(fees: Fees) {
  return (Object.keys(feeLabels) as (keyof Fees)[]).map((key) => ({
    name: feeLabels[key],
    value: fees[key],
  }))
}

export function day(date: string) {
  return date.split('-').reverse().join('.')
}

export function pretty(date: string) {
  return new Date(date + 'T12:00:00')
    .toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    .replace(/ г\.$/, '')
}
