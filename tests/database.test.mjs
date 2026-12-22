import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'
import { readFileSync, readdirSync } from 'node:fs'
test('migração, isolamento, atomicidade, repetição e reversão', async (t) => {
  const db = new PGlite({ extensions: { uuid_ossp } })
  t.after(() => db.close())
  const one = async (sql) => (await db.query(sql)).rows[0]
  const uid = () => crypto.randomUUID()
  const a = uid(),
    b = uid()
  await db.exec(
    "create role authenticated;create role anon;create schema auth;create table auth.mfa_factors(user_id uuid,status text);create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal',true)) $$;grant usage on schema auth to authenticated;create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid',true)::uuid $$;",
  )
  await db.exec(readFileSync('schema.sql', 'utf8'))
  await db.exec(
    'alter table cards alter column user_id drop default; alter table friends alter column user_id drop default',
  )
  const check = await one(readFileSync('supabase/checks/before_ledger.sql', 'utf8'))
  assert.ok(Object.values(check).every((n) => Number(n) === 0))
  for (const file of readdirSync('supabase/migrations').sort())
    await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'))
  const as = async (id) => db.exec("set role authenticated;set test.uid='" + id + "'")
  await as(a)
  const { id: card_id } = await one(
    'insert into cards(name,"limit",due_day,closing_day) values (\'Banco\',300,10,3) returning id',
  )
  const { id: friend_id } = await one("insert into friends(name) values ('Pessoa') returning id")
  const write = (op, p) => db.query('select fx_write($1,$2::jsonb)', [op, JSON.stringify(p)])
  const item = { amount: 30, due_date: '2027-02-10', shares: [{ amount: 20, friend_id }] }
  const p = {
    id: uid(),
    card_id,
    items: [item],
    description: 'Teste',
    installments_count: 1,
    total_amount: 30,
    is_recurrent: false,
    purchase_date: '2027-02-01',
    category: 'Geral',
  }
  await assert.rejects(write('purchase', { ...p, total_amount: 29 }), /Soma inválida/)
  assert.equal((await one('select count(*)::int n from purchases')).n, 0)
  await write('purchase', p)
  await write('purchase', p)
  assert.equal((await one('select count(*)::int n from installments')).n, 1)
  const { id: share_id } = await one('select id from installment_friends')
  const { id } = await one('select id from installments')
  await write('bank', { id, ids: [id], status: 'paid' })
  const balance = () => one('select received::int amount,status from installment_friends')
  assert.deepEqual(await balance(), { amount: 0, status: 'pending' })
  const r = { id: uid(), share_id, previous: 0, delta: 12 }
  await write('receipt', r)
  await write('receipt', r)
  assert.equal((await balance()).amount, 12)
  await assert.rejects(write('receipt', { ...r, id: uid() }), /Saldo mudou/)
  await assert.rejects(write('receipt', { ...r, id: uid(), previous: 12, delta: 9 }))
  await assert.rejects(write('remove', { id: p.id }), /Histórico protegido/)
  assert.equal((await balance()).amount, 12)
  await write('receipt', { ...r, id: uid(), previous: 12, delta: -12 })
  assert.equal((await balance()).amount, 0)
  await db.exec(
    "reset role;insert into auth.mfa_factors values ('" + a + "','verified');set role authenticated",
  )
  assert.equal((await one('select count(*)::int n from cards')).n, 0)
  await assert.rejects(write('bank', { id, ids: [id], status: 'pending' }))
  await db.exec("set test.aal='aal2'")
  assert.equal((await one('select count(*)::int n from cards')).n, 1)
  await write('purchase', { ...p, id: uid(), items: [{ ...item, historical: true }] })
  const past = await one(
    'select i.id,f.id as share from installments i join installment_friends f on i.id=f.installment_id where historical',
  )
  await assert.rejects(write('bank', { id: past.id, ids: [past.id], status: 'paid' }))
  await assert.rejects(write('receipt', { ...r, id: uid(), share_id: past.share }))
  const removable = { ...p, id: uid() }
  await write('purchase', removable)
  const manage = (op, data) =>
    db.query('select fx_manage($1,$2::jsonb)', [op, JSON.stringify({ id: uid(), ...data })])
  const previous = (await one("select to_jsonb(t) as obj from purchases t where id='" + removable.id + "'"))
    .obj
  await manage('edit', { previous, data: { ...removable, description: 'Alterada' } })
  await assert.rejects(manage('edit', { previous, data: removable }))
  await manage('categories', {
    previous: [],
    from: 'Geral',
    to: 'Viagem',
    data: [{ name: 'Viagem', icon: '★', color: '#cc9944' }],
  })
  assert.equal((await one('select count(*)::int n from fx_history')).n, 2)
  await write('remove', { id: removable.id })
  assert.equal((await one('select count(*)::int n from purchases')).n, 2)
  await as(b)
  for (const name of ['friends', 'cards', 'purchases', 'installments', 'installment_friends', 'receipts'])
    assert.equal((await one('select count(*)::int n from ' + name)).n, 0)
  await assert.rejects(write('purchase', { ...p, id: uid() }), (e) => e.code === '23503')
  assert.equal((await one('select count(*)::int n from fx_history')).n, 0)
  const newCard = uid(),
    newFriend = uid(),
    newPurchase = uid(),
    newInst = uid()
  const restored = {
    cards: [{ id: newCard, name: 'Banco', limit: 900, due_day: 10, closing_day: 3, color: 'black' }],
    friends: [{ id: newFriend, name: 'Lia' }],
    purchases: [{ ...p, id: newPurchase, card_id: newCard }],
    installments: [
      {
        id: newInst,
        purchase_id: newPurchase,
        installment_number: 1,
        amount: 30,
        due_date: item.due_date,
        status: 'pending',
      },
    ],
    installment_friends: [
      { id: uid(), installment_id: newInst, friend_id: newFriend, amount: 10, status: 'pending' },
    ],
    receipts: [],
  }
  await manage('restore', { data: restored })
  await assert.rejects(manage('restore', { data: restored }))
  assert.equal((await one('select count(*)::int n from purchases')).n, 1)
  await db.exec('reset role;set role anon')
  await assert.rejects(db.query('select * from cards'), (e) => e.code === '42501')
})
