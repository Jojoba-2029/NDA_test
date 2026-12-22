import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { day, expenseLines, feeLabels, label, money, percent } from './format'
import { summarize } from './analytics'
import type { Market, Operation, Period, Sale } from './model'

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = ref.current!
    element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog
      aria-labelledby="modal-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialogBody">
        <div className="row">
          <h2 id="modal-title">{title}</h2>
          <button className="icon" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function PeriodDialog({
  period,
  close,
  apply,
}: {
  period: Period
  close: () => void
  apply: (next: Period) => void
}) {
  const [dates, set] = useState(period)
  return (
    <Dialog title="Период отчёта" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          apply(dates)
        }}
      >
        <div className="fields">
          <label>
            С
            <input
              type="date"
              required
              min="1900-01-01"
              max="9999-12-31"
              value={dates.start}
              onChange={(e) => set({ ...dates, start: e.target.value })}
            />
          </label>
          <label>
            По включительно
            <input
              type="date"
              required
              min={dates.start || '1900-01-01'}
              max="9999-12-31"
              value={dates.end}
              onChange={(e) => set({ ...dates, end: e.target.value })}
            />
          </label>
        </div>
        <div className="row">
          <button
            type="button"
            className="link"
            onClick={() => set({ start: '2026-12-01', end: '2026-12-07' })}
          >
            1–7 декабря 2026
          </button>
          <button className="primary">Применить</button>
        </div>
      </form>
    </Dialog>
  )
}

function Price({ name, title, zero }: { name: string; title: string; zero?: boolean }) {
  return (
    <label>
      {title}, ₽
      <input
        name={name}
        inputMode="decimal"
        required
        defaultValue={zero ? '0' : ''}
        pattern="[0-9]{1,8}([.,][0-9]{1,2})?"
        placeholder="0,00"
        title="Сумма в рублях, до двух знаков после запятой"
      />
    </label>
  )
}

export function OperationDialog({
  products,
  end,
  close,
  save,
}: {
  products: string[]
  end: string
  close: () => void
  save: (op: Operation) => Promise<void>
}) {
  const [sale, setSale] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [requestId] = useState(() => crypto.randomUUID())
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const field = (name: string) => String(data.get(name))
    function kop(name: string) {
      const [rubles, change = ''] = field(name).split(/[.,]/)
      const value = Number(rubles) * 100 + Number(change.padEnd(2, '0'))
      if (!Number.isSafeInteger(value) || value > 1_000_000_000)
        throw Error('Максимальная сумма в одном поле — 10 000 000 ₽')
      return value
    }
    setPending(true)
    setError('')
    try {
      const line = {
        requestId,
        date: field('date'),
        product: field('product'),
        qty: Number(field('qty')),
        price: kop('price'),
      }
      const op: Operation = sale
        ? {
            ...line,
            kind: 'sale',
            market: field('market') as Market,
            commission: kop('commission'),
            logistics: kop('logistics'),
            ads: kop('ads'),
          }
        : { ...line, kind: 'receipt' }
      await save(op)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить операцию')
      setPending(false)
    }
  }
  return (
    <Dialog
      title="Добавить операцию"
      close={() => {
        if (!pending) close()
      }}
    >
      <form onSubmit={submit}>
        <fieldset disabled={pending}>
          <div className="switch">
            {['Поступление', 'Продажа'].map((name, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={sale === Boolean(i)}
                onClick={() => {
                  setSale(Boolean(i))
                  setError('')
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="fields">
            <label>
              Дата
              <input
                name="date"
                type="date"
                min="1900-01-01"
                max="9999-12-31"
                required
                defaultValue={end}
              />
            </label>
            <label>
              Товар
              <select name="product">
                {products.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              Количество, шт.
              <input name="qty" type="number" min="1" max="100000" required defaultValue="1" />
            </label>
            <Price name="price" title={sale ? 'Цена продажи за шт.' : 'Цена закупки за шт.'} />
          </div>
          {sale && (
            <>
              <label>
                Площадка
                <select name="market">
                  <option>Ozon</option>
                  <option value="WB">Wildberries</option>
                </select>
              </label>
              <div>
                <h3>Расходы на всю продажу</h3>
                <div className="fields fees">
                  {Object.entries(feeLabels).map(([field, title]) => (
                    <Price key={field} name={field} title={title} zero />
                  ))}
                </div>
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary">{pending ? 'Сохранение…' : 'Сохранить'}</button>
        </fieldset>
      </form>
    </Dialog>
  )
}

export function SaleDetails({ sale, expanded }: { sale: Sale; expanded?: boolean }) {
  return (
    <details open={expanded}>
      <summary>
        <ChevronDown />
        <span>
          №{sale.id} · {day(sale.date)} · {sale.product} · {label(sale.market)}
        </span>
        <strong>{money(sale.profit)}</strong>
      </summary>
      <div className="breakdown">
        <div className="row">
          Выручка · {sale.qty} × {money(sale.price)}
          <b>{money(sale.revenue)}</b>
        </div>
        <div className="row">
          Себестоимость по FIFO<b>{money(sale.cost)}</b>
        </div>
        {sale.lots.map((lot) => (
          <div key={lot.id} className="row lot">
            Партия №{lot.id} · {day(lot.date)} · {lot.qty} × {money(lot.price)}
            <span>{money(lot.qty * lot.price)}</span>
          </div>
        ))}
        <div className="row">
          Расходы<b>{money(sale.expenses)}</b>
        </div>
        {expenseLines(sale).map(({ name, value }) => (
          <div className="row lot" key={name}>
            {name}
            <span>{money(value)}</span>
          </div>
        ))}
        <div className="row subtotal">
          Прибыль
          <b>
            {money(sale.revenue)} − {money(sale.cost)} − {money(sale.expenses)} ={' '}
            {money(sale.profit)}
          </b>
        </div>
      </div>
    </details>
  )
}

export type Selection = { title: string; sales: Sale[] }
export function Calculation({ selection, close }: { selection: Selection; close: () => void }) {
  const { title, sales } = selection
  const total = summarize(sales)
  return (
    <Dialog title={title} close={close}>
      <div className="breakdown">
        <div className="row">
          Продано<b>{total.qty} шт.</b>
        </div>
        <div className="row">
          Выручка<b>{money(total.revenue)}</b>
        </div>
        <div className="row">
          Себестоимость<b>{money(total.cost)}</b>
        </div>
        <div className="row">
          Расходы<b>{money(total.expenses)}</b>
        </div>
        <div className="row">
          Доля расходов<b>{percent(total.expenses, total.revenue)}</b>
        </div>
        {expenseLines(total.fees).map(({ name, value }) => (
          <div className="row lot" key={name}>
            {name}
            <b>{money(value)}</b>
          </div>
        ))}
        <div className="row subtotal">
          Прибыль<b>{money(total.profit)}</b>
        </div>
        <div className="row">
          Маржинальность<b>{percent(total.profit, total.revenue)}</b>
        </div>
      </div>
      <h3>Прибыль по продажам</h3>
      {sales.map((s) => (
        <SaleDetails key={s.id} sale={s} expanded={sales.length === 1} />
      ))}
    </Dialog>
  )
}
