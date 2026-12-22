import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const db = new PGlite()
await db.exec(`create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql as 'select current_setting(''app.uid'',true)::uuid';
  insert into auth.users values ('67cb62b9-0f47-4949-b119-3faeaccac36c');
  set app.uid='67cb62b9-0f47-4949-b119-3faeaccac36c';`)
for (const f of (await fs.readdir('supabase/migrations')).sort()) {
  await db.exec(await fs.readFile('supabase/migrations/' + f, 'utf8'))
}
const report = () => db.query("select public.nda_report('2026-12-01','2026-12-07') as report")
const post = () =>
  db.query('select public.nda_add($1::jsonb)', [
    JSON.stringify({
      requestId: crypto.randomUUID(),
      kind: 'receipt',
      product: 'Товар А',
      date: '2026-12-02',
      qty: 1,
      price: 90000,
    }),
  ])
await db.exec('set role anon')
await assert.rejects(report, /permission denied/)
await assert.rejects(post, /permission denied/)
await db.exec('set role authenticated')
await assert.rejects(report, /Нет доступа/)
await assert.rejects(post, /Нет доступа/)
await assert.rejects(db.exec('select * from nda.sales'), /permission denied/)
await db.exec(
  'reset role; insert into nda.members select id from auth.users; set role authenticated',
)
assert.equal((await report()).rows[0].report.totals.profit, 161000)
await post()
assert.equal((await report()).rows[0].report.totals.profit, 171000)
// Simulate damaged allocations after an administrative change.
await db.exec(
  'reset role; delete from nda.fifo_allocations where sale_id=1 and receipt_id=1; set role authenticated',
)
await assert.rejects(report, /Нарушена целостность/)
await db.exec(
  'reset role; delete from nda.fifo_allocations where sale_id=1; set role authenticated',
)
await assert.rejects(report, /Нарушена целостность/)
await db.close()
console.log('Roles and RPC OK')
