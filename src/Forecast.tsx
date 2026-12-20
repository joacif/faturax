import { money, monthlyDate } from './lib/finance'
import type { Ledger } from './lib/supabase'

export function Forecast({
  ledger,
  card,
  month,
  year,
}: {
  ledger: Ledger
  card: string
  month: number
  year: number
}) {
  const ids = new Set(ledger.purchases.filter((p) => card === 'all' || p.card_id === card).map((p) => p.id))
  const totals = new Map<string, number>()
  for (const i of ledger.installments) {
    if (i.status === 'paid' || !ids.has(i.purchase_id)) continue
    const key = i.due_date.slice(0, 7)
    totals.set(key, (totals.get(key) || 0) + Math.round(i.amount * 100))
  }
  return (
    <details className="mt-5">
      <summary>Projeção de faturas em aberto</summary>
      <p className="text-sm text-textMuted">
        Próximas 12 competências a partir do filtro, incluindo mensalidades previstas.
      </p>
      {Array.from({ length: 12 }, (_, i) => {
        const key = monthlyDate([year, month, 1].join('-'), i, 1).slice(0, 7)
        return (
          <p key={key} className="flex justify-between py-2">
            <span>{key.split('-').reverse().join('/')}</span>
            <span>{money(totals.get(key) || 0)}</span>
          </p>
        )
      })}
    </details>
  )
}
