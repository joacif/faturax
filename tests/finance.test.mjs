import { test } from 'node:test'
import assert from 'node:assert/strict'
import { schedule, due, monthlyDate, cents } from '../src/lib/finance.ts'
test('centavos exatos para cada parcela e participante', () => {
  for (const total of [1, 2, 3, 5, 12, 24, 111, 10000, 999999999999])
    for (let count = 1; count <= 24; count++)
      for (let n = 1; n <= 8; n++) {
        const args = [total, count, false, Array.from({ length: n }, (_, i) => String(i)), 'igual', {}]
        if (total < count) {
          assert.throws(() => schedule(...args))
          continue
        }
        const plan = schedule(...args)
        const sums = plan.map((r) => Math.round(r.amount * 100))
        assert.equal(
          sums.reduce((a, b) => a + b),
          total,
        )
        assert.ok(Math.max(...sums) - Math.min(...sums) <= 1)
        for (const row of plan)
          assert.equal(
            row.parts.reduce((s, p) => s + p.amount, 0),
            Math.round(row.amount * 100),
          )
      }
})
test('mensalidade, rateio fixo e percentual', () => {
  const ids = ['user', 'b']
  assert.ok(
    schedule(6000, 1, true, ids, 'igual', {}).every((r) => r.amount === 60 && r.parts[1].amount === 3000),
  )
  for (const mode of ['valor', 'percentual']) {
    const rows = schedule(10000, 3, false, ids, mode, { user: '75', b: '25' })
    assert.equal(
      rows.reduce((a, r) => a + r.parts[0].amount, 0),
      7500,
    )
    assert.throws(() => schedule(10000, 3, false, ids, mode, { user: '75', b: '26' }))
  }
  assert.equal(cents('12,09'), 1209)
  for (const value of ['-5', '1e5', '1.001', '']) assert.throws(() => cents(value))
})
test('calendário civil', () => {
  assert.equal(due('2026-08-20', 25, 5), '2026-09-05')
  assert.equal(due('2026-08-25', 25, 5), '2026-10-05')
  assert.equal(due('2026-12-03', 3, 10), '2027-01-10')
  assert.equal(due('2027-02-01', 20, 31), '2027-02-28')
  assert.equal(monthlyDate('2027-02-28', 1, 31), '2027-03-31')
  assert.equal(due('2028-02-01', 20, 31), '2028-02-29')
})
import { invoiceDates } from '../src/lib/finance.ts'
test('primeiro extrato, fechamento, ajuste manual e histórico opcional', () => {
  const plan = invoiceDates('2026-08-05', 10, 18, '', 10, '2026-12')
  assert.equal(plan.filter((i) => i.historical).length, 4)
  assert.deepEqual(plan[4], { due_date: '2026-12-18', historical: false })
  assert.equal(plan[9].due_date, '2027-05-18')
  assert.equal(invoiceDates('2026-08-10', 10, 18, '', 10, '')[0].due_date, '2026-09-18')
  assert.equal(invoiceDates('2026-08-10', 10, 18, '2026-08', 10, '')[0].due_date, '2026-08-18')
  assert.throws(() => invoiceDates('2026-08-20', 10, 18, '2026-08', 10, ''))
  assert.deepEqual(
    invoiceDates('2024-01-07', 10, 31, '', 3, '').map((i) => i.due_date),
    ['2024-01-31', '2024-02-29', '2024-03-31'],
  )
  assert.equal(invoiceDates('2025-12-27', 26, 5, '', 60, '2026-03')[0].due_date, '2026-02-05')
})
