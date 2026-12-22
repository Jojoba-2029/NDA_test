import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Ledger } from '../src/model.ts'

export function ledgerHandler(ledger: Ledger) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    const host = req.headers.host
    if (
      !host ||
      !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)
    ) {
      res.statusCode = 403
      return res.end('{}')
    }
    try {
      const url = new URL(req.url!, 'http://localhost')
      if (req.method === 'GET' && url.pathname === '/report') {
        const start = url.searchParams.get('start') || ''
        const end = url.searchParams.get('end') || ''
        if (!start || !end || end < start) throw new RangeError()
        return res.end(JSON.stringify(await ledger.report({ start, end })))
      }
      if (
        req.method === 'POST' &&
        url.pathname === '/operations' &&
        req.headers['content-type'] === 'application/json'
      ) {
        let body = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body += chunk
          if (body.length > 4096) throw new RangeError()
        }
        await ledger.add(JSON.parse(body))
        return res.end('{}')
      }
      res.statusCode = 404
      res.end('{}')
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? String(error.code) : ''
      if (error instanceof Error && code === 'P0001') {
        res.statusCode = 422
        res.end(JSON.stringify({ message: error.message }))
      } else if (
        error instanceof SyntaxError ||
        error instanceof RangeError ||
        code.startsWith('22')
      ) {
        res.statusCode = 400
        res.end(JSON.stringify({ message: 'Проверьте параметры запроса' }))
      } else {
        console.error(
          'NDA database error',
          code,
          error instanceof Error ? error.message : 'unknown',
        )
        res.statusCode = 500
        res.end(JSON.stringify({ message: 'Ошибка сервера. Повторите запрос позже.' }))
      }
    }
  }
}
