import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import type { Ledger, Report } from '../src/model.ts'

export async function openLedger(path?: string): Promise<Ledger & { close(): Promise<void> }> {
  const db = new PGlite(path)
  const { rows } = await db.query("SELECT 1 FROM pg_namespace WHERE nspname = 'nda'")
  if (!rows.length) {
    const sql = await readFile('supabase/migrations/20261201000000_ledger.sql', 'utf8')
    await db.transaction(async (tx) => {
      await tx.exec(sql)
    })
  }
  return {
    close: () => db.close(),
    async add(operation) {
      await db.query('SELECT nda.add_operation($1::jsonb)', [JSON.stringify(operation)])
    },
    async report({ start, end }) {
      const result = await db.query<{ report: Report }>('SELECT nda.report($1, $2) AS report', [
        start,
        end,
      ])
      return result.rows[0].report
    },
  }
}
