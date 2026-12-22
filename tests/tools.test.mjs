import { test } from 'node:test'
import assert from 'node:assert/strict'
import { statement } from '../src/lib/statement.ts'
import { backup } from '../src/lib/backup.ts'
import { initial } from '../src/lib/demo.ts'
test('OFX com débito e crédito e PDF textual brasileiro', () => {
  assert.deepEqual(
    statement(
      '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260805120000<TRNAMT>-19.50<NAME>Café</STMTTRN><STMTTRN><TRNAMT>400',
      true,
      2026,
    ),
    [{ description: 'Café', date: '2026-08-05', amount: 1950 }],
  )
  assert.equal(statement('01/02 Loja R$ 1.200,04', false, 2026)[0].amount, 120004)
  assert.throws(() => statement('31/02 Loja 30,00', false, 2026))
})
test('backup mantém os vínculos com novos IDs e recusa órfãos e totais errados', () => {
  const d = initial()
  const copy = backup(JSON.stringify(d)).remap()
  assert.notEqual(copy.cards[0].id, d.cards[0].id)
  backup(JSON.stringify(copy))
  copy.installments[0].amount++
  assert.throws(() => backup(JSON.stringify(copy)))
  assert.throws(() => backup(JSON.stringify({ ...d, friends: [] })))
})
