import type { Installment, InstallmentFriend } from './lib/supabase'
import { money } from './lib/finance'
export function PersonSummary({
  id,
  items,
  shares,
  month,
  add,
}: {
  id: string
  items: Installment[]
  shares: InstallmentFriend[]
  month: string
  add: () => void
}) {
  const dates = new Map(items.map((i) => [i.id, i.due_date.slice(0, 7)]))
  const balances = new Map<string, number>()
  let received = 0
  for (const s of shares) {
    if (s.friend_id !== id) continue
    const key = dates.get(s.installment_id)
    if (!key) continue
    const paid = Math.round((s.received ?? (s.status === 'paid' ? s.amount : 0)) * 100)
    received += paid
    balances.set(key, (balances.get(key) ?? 0) + Math.round(s.amount * 100) - paid)
  }
  const future = [...balances]
    .filter(([key, n]) => key > month && n > 0)
    .sort(([a], [b]) => a.localeCompare(b))
  return (
    <section className="text-sm space-y-2">
      <p>Recebido até agora · {money(received)}</p>
      <details>
        <summary className="text-accent cursor-pointer">
          Parcelas futuras · {money(future.reduce((n, [, v]) => n + v, 0))}
        </summary>
        {future.length === 0 && <p>Sem parcelas futuras em aberto.</p>}
        {future.map(([key, n]) => (
          <p key={key}>
            {key.split('-').reverse().join('/')} · {money(n)}
          </p>
        ))}
      </details>
      <button type="button" className="text-accent" onClick={add}>
        + Nova compra para esta pessoa
      </button>
    </section>
  )
}
