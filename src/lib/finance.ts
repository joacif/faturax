export const dayKey = (d = new Date()) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
export const money = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export function cents(value: string) {
  const matched = /^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  if (!matched) throw Error('Informe um valor com até duas casas decimais.')
  return Number(matched[1]) * 100 + Number((matched[2] || '').padEnd(2, '0'))
}
export function monthlyDate(date: string, offset: number, day: number) {
  const [year, month] = date.split('-').map(Number)
  const d = new Date(year, month + offset, 0, 12)
  d.setDate(Math.min(day, d.getDate()))
  return dayKey(d)
}
export function due(date: string, closing: number, payment: number) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    dayKey(new Date(date + 'T12:00:00')) !== date ||
    date < '1900-01-01' ||
    date > '9900-12-31'
  )
    throw Error('Data inválida.')
  const offset = Number(date >= monthlyDate(date, 0, closing))
  const end = monthlyDate(date, offset, closing)
  const candidate = monthlyDate(date, offset, payment)
  return candidate > end ? candidate : monthlyDate(date, offset + 1, payment)
}
export function divide(total: number, n: number, offset = 0) {
  if (!Number.isSafeInteger(total) || total < 0 || !Number.isInteger(n) || n < 1)
    throw Error('Divisão inválida.')
  return Array.from(
    { length: n },
    (_, i) => Math.floor(total / n) + Number((i + n - (offset % n)) % n < total % n),
  )
}
export type Mode = 'igual' | 'valor' | 'percentual'
export function schedule(
  total: number,
  count: number,
  monthly: boolean,
  ids: string[],
  mode: Mode,
  inputs: Record<string, string>,
) {
  if (!Number.isInteger(count) || count < 1 || count > 24 || total < count || !Number.isSafeInteger(total))
    throw Error('Use ao menos um centavo por parcela.')
  const people = ids.length ? ids : ['user']
  if (new Set(people).size !== people.length) throw Error('Participante repetido.')
  let quotas = divide(total, people.length)
  if (mode !== 'igual' && ids.length) {
    const values = people.map((id) => cents(inputs[id] || ''))
    if (values.reduce((a, b) => a + b, 0) !== (mode === 'valor' ? total : 10000))
      throw Error('Confira a soma dos valores ou percentuais.')
    if (mode === 'valor') quotas = values
    else {
      let accumulated = 0
      quotas = values.map((v) => {
        const old = accumulated
        accumulated += v
        const rounded = (x: number) => Number((BigInt(total) * BigInt(x) + 5000n) / 10000n)
        return rounded(accumulated) - rounded(old)
      })
    }
  }
  // Rotate the start of each remainder so both row and column totals balance.
  let offset = 0
  const shares = quotas.map((q) => {
    const parts = divide(q, count, offset)
    offset = (offset + q) % count
    return parts
  })
  return Array.from({ length: monthly ? 60 : count }, (_, i) => {
    const parts = people.map((id, j) => ({ id, amount: shares[j][monthly ? 0 : i] }))
    return { amount: parts.reduce((s, p) => s + p.amount, 0) / 100, parts }
  })
}

// Use civil months, never elapsed days: February may shorten a due date.
export function monthDistance(from: string, to: string) {
  const serial = (s: string) => {
    const [y, m] = s.split('-').map(Number)
    if (!/^\d{4}-\d\d$/.test(s.slice(0, 7)) || y < 1900 || y > 9900 || m < 1 || m > 12)
      throw Error('Confira o mês da fatura.')
    return y * 12 + m
  }
  return serial(to) - serial(from)
}

export function invoiceDates(
  date: string,
  closing: number,
  payment: number,
  firstMonth: string,
  count: number,
  historyBefore: string,
) {
  const estimate = due(date, closing, payment)
  const delta = firstMonth ? monthDistance(estimate, firstMonth) : 0
  const first = monthlyDate(estimate, delta, payment)
  if (first < date || delta > 2)
    throw Error('A primeira fatura não corresponde à data da compra. Confira o extrato.')
  return Array.from({ length: count }, (_, i) => {
    const due_date = monthlyDate(first, i, payment)
    return { due_date, historical: !!historyBefore && monthDistance(due_date, historyBefore) > 0 }
  })
}
