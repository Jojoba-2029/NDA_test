import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Ledger, Operation, Report } from './model'

async function request(path: string, operation?: Operation) {
  const response = await fetch(
    './api/' + path,
    operation
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(operation),
        }
      : undefined,
  )
  const data = await response.json()
  if (!response.ok) throw Error(data.message || 'Ошибка запроса')
  return data
}

const httpLedger: Ledger = {
  report(period) {
    return request('report?' + new URLSearchParams(period))
  },
  async add(operation) {
    await request('operations', operation)
  },
}

function supabaseLedger(client: SupabaseClient): Ledger {
  return {
    async report({ start, end }) {
      const { data, error } = await client.rpc('nda_report', { p_start: start, p_end: end })
      if (error) throw Error(error.message)
      return data as Report
    },
    async add(op) {
      const { error } = await client.rpc('nda_add', { op })
      if (error) throw Error(error.message)
    },
  }
}

const url = import.meta.env.VITE_SUPABASE_URL
const client = url ? createClient(url, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) : null
export const ledger = client ? supabaseLedger(client) : httpLedger
export const auth = client?.auth
