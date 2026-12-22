import { useState, type CSSProperties } from 'react'
import { ArrowUpRight, ChevronRight, Layers } from 'lucide-react'
import { day, expenseLines, label, money, percent, pretty } from './format'
import { groupSales, inventory, summarize } from './analytics'
import type { Amounts, Period, Report, Sale } from './model'
import { SaleDetails, type Selection } from './Dialogs'

type Inspect = (selection: Selection) => void

function Waterfall({ totals, open }: { totals: Amounts; open: () => void }) {
  const { revenue, cost, expenses, profit } = totals
  const steps = [
    { name: 'Выручка', value: revenue, from: 0, to: revenue, kind: 'gross' },
    { name: 'Себестоимость', value: -cost, from: revenue, to: revenue - cost, kind: 'out' },
    { name: 'Расходы', value: -expenses, from: revenue - cost, to: profit, kind: 'out' },
    {
      name: profit < 0 ? 'Убыток' : 'Прибыль',
      value: profit,
      from: 0,
      to: profit,
      kind: profit < 0 ? 'loss' : 'net',
    },
  ]
  const bottom = Math.min(0, profit)
  const range = revenue - bottom || 1
  const position = (value: number) => (100 * (value - bottom)) / range + '%'
  return (
    <section className="card result">
      <div className="row">
        <div className="metrics">
          <div>
            <p>{steps[3].name}</p>
            <strong className={profit < 0 ? 'negative' : ''}>{money(profit)}</strong>
          </div>
          <div>
            <p>Маржинальность</p>
            <strong>{percent(profit, revenue)}</strong>
          </div>
        </div>
        {totals.qty > 0 && (
          <button className="link" onClick={open}>
            Расчёт <ArrowUpRight />
          </button>
        )}
      </div>
      {!totals.qty ? (
        <p className="empty">За этот период продаж нет</p>
      ) : (
        <button
          className="waterfall"
          onClick={open}
          aria-label="Раскрыть расчёт прибыли по продажам"
        >
          <span className="zero" style={{ bottom: position(0) }} />
          {steps.map(({ name, value, from, to, kind }, i) => (
            <span className="step" key={name}>
              <span
                className={'bar ' + kind}
                style={
                  {
                    '--portion': (Math.abs(value) / range) * 100 + '%',
                    height: 'var(--portion)',
                    bottom: position(Math.min(from, to)),
                  } as CSSProperties
                }
              />
              {i < 3 && <span className="bridge" style={{ bottom: position(to) }} />}
              <b style={{ bottom: position(Math.max(from, to)) }}>{money(value)}</b>
              <span className="axis">{name}</span>
            </span>
          ))}
        </button>
      )}
    </section>
  )
}

export function Stock({
  report,
  end,
  expand,
}: {
  report: Report
  end: string
  expand?: () => void
}) {
  const { items, value: total, qty } = inventory(report)
  return (
    <section className="card stock">
      <div className="row">
        <p>Остатки на {pretty(end)}</p>
        {expand && (
          <button className="icon" aria-label="Открыть остатки по партиям" onClick={expand}>
            <ArrowUpRight />
          </button>
        )}
      </div>
      <div className="balance">
        <strong>{money(total)}</strong>
        <span>{qty} шт.</span>
      </div>
      <div className="stockRows">
        {items.map((item) => (
          <div key={item.product}>
            <div className="row">
              {item.product}
              <span className="muted">{item.qty} шт.</span>
              <b>{money(item.value)}</b>
            </div>
            {expand ? (
              <div className="track">
                <div style={{ width: (total ? (100 * item.value) / total : 0) + '%' }} />
              </div>
            ) : (
              item.lots.map((r) => (
                <div className="row lot" key={r.id}>
                  Партия №{r.id} · {day(r.date)} · {r.remaining} × {money(r.price)}
                  <b>{money(r.remaining * r.price)}</b>
                </div>
              ))
            )}
          </div>
        ))}
      </div>
      <div className="note">
        <Layers />
        Общий склад · Все площадки
      </div>
    </section>
  )
}

type Group = { name: string; sales: Sale[]; amounts: Amounts }
function AmountRow({ group, inspect }: { group: Group; inspect: Inspect }) {
  const { name, sales, amounts: a } = group
  return (
    <tr onClick={() => inspect({ title: name, sales })}>
      <th scope="row">
        <button>
          {name}
          <ChevronRight />
        </button>
      </th>
      <td>{a.qty}</td>
      <td>{money(a.revenue)}</td>
      <td>{money(a.cost)}</td>
      <td>{money(a.expenses)}</td>
      <td>{percent(a.expenses, a.revenue)}</td>
      <td className={a.profit < 0 ? 'negative' : 'gain'}>{money(a.profit)}</td>
      <td>{percent(a.profit, a.revenue)}</td>
    </tr>
  )
}

function Summary({ report, inspect }: { report: Report; inspect: Inspect }) {
  const [byProduct, setByProduct] = useState(true)
  const key = (s: Sale) => (byProduct ? s.product : label(s.market))
  const groups = groupSales(report.sales, key)
  const total = { name: 'Итого', sales: report.sales, amounts: report.totals }
  return (
    <section className="card summary">
      <div className="row title">
        <h2>Рентабельность</h2>
        <div className="switch">
          <button aria-pressed={byProduct} onClick={() => setByProduct(true)}>
            По товарам
          </button>
          <button aria-pressed={!byProduct} onClick={() => setByProduct(false)}>
            По площадкам
          </button>
        </div>
      </div>
      {groups.length ? (
        <>
          <table>
            <thead>
              <tr>
                {[
                  byProduct ? 'Товар' : 'Площадка',
                  'Продано, шт.',
                  'Выручка',
                  'Себестоимость',
                  'Расходы',
                  'Доля расходов',
                  'Прибыль',
                  'Маржинальность',
                ].map((h) => (
                  <th scope="col" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <AmountRow key={g.name} group={g} inspect={inspect} />
              ))}
            </tbody>
            <tfoot>
              <AmountRow group={total} inspect={inspect} />
            </tfoot>
          </table>
          <div className="compact">
            {[...groups, total].map((g) => (
              <button key={g.name} onClick={() => inspect({ title: g.name, sales: g.sales })}>
                <span className="row">
                  <b>{g.name}</b>
                  <ChevronRight />
                </span>
                <span className="row">
                  Прибыль{' '}
                  <span>
                    {money(g.amounts.profit)} · {percent(g.amounts.profit, g.amounts.revenue)}
                  </span>
                </span>
                <span className="row">
                  Расходы{' '}
                  <span>
                    {money(g.amounts.expenses)} · {percent(g.amounts.expenses, g.amounts.revenue)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="empty">Нет продаж для сравнения</p>
      )}
    </section>
  )
}

export function Overview({
  report,
  end,
  inspect,
  stock,
}: {
  report: Report
  end: string
  inspect: Inspect
  stock: () => void
}) {
  const sales = report.sales
  return (
    <>
      <div className="overview">
        <Waterfall
          totals={report.totals}
          open={() => inspect({ title: 'Расчёт прибыли', sales })}
        />
        <Stock report={report} end={end} expand={stock} />
      </div>
      <Summary report={report} inspect={inspect} />
      {sales.length > 0 && (
        <section className="card expenses">
          <h2>Расходы по статьям</h2>
          <div>
            {expenseLines(summarize(sales).fees).map(({ name, value }) => (
              <div key={name}>
                <span>{name}</span>
                <b>{money(value)}</b>
              </div>
            ))}
          </div>
          <button className="link" onClick={() => inspect({ title: 'Расходы по продажам', sales })}>
            По продажам <ArrowUpRight />
          </button>
        </section>
      )}
    </>
  )
}

export function Journal({ report, period }: { report: Report; period: Period }) {
  const receipts = report.receipts.filter((r) => r.date >= period.start)
  return (
    <>
      <section className="card journal">
        <div className="row">
          <h2>Продажи</h2>
          <span>Прибыль</span>
        </div>
        {report.sales.map((s) => (
          <SaleDetails key={s.id} sale={s} />
        ))}
        {!report.sales.length && <p className="empty">За этот период продаж нет</p>}
      </section>
      <section className="card journal">
        <div className="row">
          <h2>Поступления</h2>
          <span>Стоимость</span>
        </div>
        {receipts.map((r) => (
          <div key={r.id} className="row receipt">
            <span>
              Партия №{r.id} · {day(r.date)} · {r.product} · {r.qty} × {money(r.price)}
            </span>
            <b>{money(r.qty * r.price)}</b>
          </div>
        ))}
        {!receipts.length && <p className="empty">За этот период поступлений нет</p>}
      </section>
    </>
  )
}
