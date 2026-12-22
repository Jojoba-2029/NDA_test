import { useEffect, useState } from 'react'
import { CalendarDays, ChevronDown, LogOut, Plus, X } from 'lucide-react'
import { pretty } from './format'
import { Journal, Overview, Stock } from './Dashboard'
import { Calculation, OperationDialog, PeriodDialog, type Selection } from './Dialogs'
import type { Ledger, Operation, Period, Report } from './model'

function range({ start, end }: Period) {
  if (start === end) return pretty(start)
  const left = start.slice(0, 7) === end.slice(0, 7) ? Number(start.slice(-2)) : pretty(start) + ' '
  return left + '–' + (typeof left === 'number' ? '' : ' ') + pretty(end)
}

const pages = { Обзор: 'Финансовый результат', Операции: 'Операции', Остатки: 'Товарные остатки' }
type Page = keyof typeof pages

export function App({ ledger, onSignOut }: { ledger: Ledger; onSignOut?: () => void }) {
  const [page, setPage] = useState<Page>('Обзор')
  const [period, setPeriod] = useState<Period>({ start: '2026-12-01', end: '2026-12-07' })
  const [report, setReport] = useState<Report>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<Operation>()
  const [dialog, setDialog] = useState<'period' | 'operation' | Selection>()
  const close = () => setDialog(undefined)
  function refresh(next: Period) {
    close()
    setError('')
    setReport(undefined)
    setNotice(undefined)
    setPeriod({ ...next })
  }
  useEffect(() => {
    let current = true
    ledger
      .report(period)
      .then((data) => {
        if (current) setReport(data)
      })
      .catch((e) => {
        if (current) setError(e.message)
      })
    return () => {
      current = false
    }
  }, [ledger, period])

  return (
    <>
      <header>
        <div className="wrap">
          <div className="brand">
            <img src="./mark.svg" alt="" width="24" height="24" />
            NDA
          </div>
          <nav>
            {(Object.keys(pages) as Page[]).map((name) => (
              <button
                key={name}
                onClick={() => setPage(name)}
                aria-current={page === name ? 'page' : undefined}
              >
                {name}
              </button>
            ))}
          </nav>
          <button className="primary add" disabled={!report} onClick={() => setDialog('operation')}>
            <Plus />
            Добавить операцию
          </button>
          {onSignOut && (
            <button className="icon" aria-label="Выйти" onClick={onSignOut}>
              <LogOut />
            </button>
          )}
        </div>
      </header>
      <main className="wrap">
        <div className="row heading">
          <h1>{pages[page]}</h1>
          <button className="calendar" onClick={() => setDialog('period')}>
            <CalendarDays />
            {range(period)}
            <ChevronDown />
          </button>
        </div>
        {notice && (
          <section role="status" className="notice">
            {notice.kind === 'sale' ? 'Продажа добавлена' : 'Поступление добавлено'} ·{' '}
            {pretty(notice.date)}
            {(notice.date < period.start || notice.date > period.end) && (
              <button
                className="link"
                onClick={() => refresh({ start: notice.date, end: notice.date })}
              >
                Показать дату операции
              </button>
            )}
            <button
              className="icon"
              aria-label="Скрыть сообщение"
              onClick={() => setNotice(undefined)}
            >
              <X />
            </button>
          </section>
        )}
        {error ? (
          <section className="card">
            <p role="alert">Не удалось загрузить отчёт. {error}</p>
            <button className="link" onClick={() => refresh(period)}>
              Повторить
            </button>
          </section>
        ) : !report ? (
          <p role="status">Загрузка отчёта…</p>
        ) : page === 'Обзор' ? (
          <Overview
            report={report}
            end={period.end}
            inspect={setDialog}
            stock={() => setPage('Остатки')}
          />
        ) : page === 'Остатки' ? (
          <Stock report={report} end={period.end} />
        ) : (
          <Journal report={report} period={period} />
        )}
      </main>
      {dialog === 'period' && <PeriodDialog period={period} close={close} apply={refresh} />}
      {dialog === 'operation' && report && (
        <OperationDialog
          end={period.end}
          products={report.products}
          close={close}
          save={async (op) => {
            await ledger.add(op)
            refresh(period)
            setNotice(op)
          }}
        />
      )}
      {typeof dialog === 'object' && <Calculation selection={dialog} close={close} />}
    </>
  )
}
