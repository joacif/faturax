import type { Ledger } from './supabase'
import { dayKey } from './finance.ts'
export function backup(text: string) {
  const d: Ledger = JSON.parse(text)
  const check = (v: unknown) => {
    if (!v) throw Error('Arquivo inválido')
  }
  const date = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v) && dayKey(new Date(v + 'T12:00:00')) === v
  const name = (v: string) => typeof v === 'string' && v.trim() && v.length <= 200
  const amount = (v: number) => Number.isFinite(v) && v > 0 && v < 1e10 && Number(v.toFixed(2)) === v
  const ids = new Map<string, string>()
  for (const list of [d.cards, d.friends, d.purchases, d.installments, d.installment_friends, d.receipts]) {
    check(Array.isArray(list))
    for (const r of list) {
      check(name(r.id) && !ids.has(r.id))
      ids.set(r.id, crypto.randomUUID())
    }
  }
  for (const c of d.cards)
    check(
      name(c.name) &&
        amount(c.limit) &&
        [c.due_day, c.closing_day].every((v) => Number.isInteger(v) && v > 0 && v <= 31) &&
        typeof c.color === 'string',
    )
  for (const f of d.friends) check(name(f.name))
  for (const p of d.purchases) {
    check(
      name(p.description) &&
        name(p.category) &&
        date(p.purchase_date) &&
        amount(p.total_amount) &&
        d.cards.some((c) => c.id === p.card_id) &&
        Number.isInteger(p.installments_count) &&
        p.installments_count > 0 &&
        p.installments_count <= 60,
    )
    const rows = d.installments.filter((i) => i.purchase_id === p.id)
    check(new Set(rows.map((i) => i.installment_number)).size === rows.length)
    if (!p.ended_on) check(rows.length === p.installments_count)
    if (!p.is_recurrent && !p.description.includes('[Recorrente]'))
      check(rows.reduce((t, i) => t + Math.round(i.amount * 100), 0) === Math.round(p.total_amount * 100))
  }
  for (const i of d.installments) {
    check(
      date(i.due_date) &&
        amount(i.amount) &&
        Number.isInteger(i.installment_number) &&
        i.installment_number > 0 &&
        d.purchases.some(
          (p) =>
            p.id === i.purchase_id &&
            i.installment_number <= p.installments_count &&
            i.due_date >= p.purchase_date,
        ),
    )
    const parts = d.installment_friends.filter((s) => s.installment_id === i.id)
    check(
      new Set(parts.map((s) => s.friend_id)).size === parts.length &&
        parts.reduce((t, s) => t + Math.round(s.amount * 100), 0) <= Math.round(i.amount * 100),
    )
  }
  for (const s of [...d.installments, ...d.installment_friends]) check(['paid', 'pending'].includes(s.status))
  for (const s of d.installment_friends)
    check(
      amount(s.amount) &&
        d.friends.some((f) => f.id === s.friend_id) &&
        d.installments.some((i) => i.id === s.installment_id) &&
        (s.received === undefined || s.received === 0 || (amount(s.received) && s.received <= s.amount)),
    )
  for (const r of d.receipts)
    check(
      amount(Math.abs(r.delta)) &&
        d.installment_friends.some((s) => s.id === r.share_id) &&
        Number.isFinite(Date.parse(r.created_at)),
    )
  check(Array.isArray(d.categories ?? []) && Array.isArray(d.history ?? []))
  for (const c of d.categories ?? [])
    check(name(c.name) && typeof c.icon === 'string' && /^#[a-f0-9]{6}$/i.test(c.color))
  for (const h of d.history ?? []) check(name(h.action) && typeof h.created_at === 'string')
  return {
    ledger: d,
    remap: () =>
      JSON.parse(
        JSON.stringify(d, (k, v) =>
          ['id', 'purchase_id', 'friend_id', 'card_id', 'installment_id', 'share_id'].includes(k)
            ? (ids.get(v) ?? v)
            : v,
        ),
      ) as Ledger,
  }
}
