import { useState, useRef } from 'react'
import { Search, Sun, Moon, X } from 'lucide-react'
import type { Ledger } from './lib/supabase'
import { money, cents } from './lib/finance'
import { backup } from './lib/backup'
import './tools.css'
type Cat = NonNullable<Ledger['categories']>[number]
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
export function Tools({
  ledger,
  guest,
  manage,
  defaults,
}: {
  ledger: Ledger
  guest: boolean
  manage: (d: Ledger, op: string, p: Record<string, unknown>, done: () => void) => void
  defaults: string[]
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState(0),
    [q, query] = useState(''),
    [current, pick] = useState(''),
    [name, rename] = useState(''),
    [icon, symbol] = useState('●'),
    [color, tint] = useState('#ba9351'),
    [message, msg] = useState('')
  const [light, setLight] = useState(document.documentElement.classList.contains('day'))
  const [pending, stage] = useState<ReturnType<typeof backup>>()
  const cats = ledger.categories || []
  const all = [
    ...new Set([...defaults, ...cats.map((c) => c.name), ...ledger.purchases.map((p) => p.category)]),
  ]
  function choose(n: string) {
    pick(n)
    rename(n)
    msg('')
    const c = cats.find((c) => c.name === n)
    symbol(c?.icon || '●')
    tint(c?.color || '#ba9351')
  }
  function save(remove = false) {
    const to = remove ? 'Geral' : name.trim().replace(/\s+/g, ' ')
    if (!to || (!remove && all.some((n) => n !== current && norm(n) === norm(to))))
      return msg('Escolha um nome diferente.')
    if (remove && !confirm('Mover as compras desta categoria para Geral?')) return
    const data: Cat[] = cats.filter((c) => c.name !== current)
    if (!remove) data.push({ name: to, icon, color })
    manage(
      {
        ...ledger,
        categories: data,
        purchases: ledger.purchases.map((p) => (p.category === current ? { ...p, category: to } : p)),
      },
      'categories',
      { data, from: current || null, to, previous: cats },
      () => {
        choose('')
        msg('Categorias atualizadas.')
      },
    )
  }
  const results = [
    ...ledger.cards.map((c) => 'Cartão · ' + c.name + ' · ' + money(Math.round(c.limit * 100))),
    ...ledger.friends.map((f) => 'Pessoa · ' + f.name),
    ...all.map((c) => 'Categoria · ' + c),
    ...ledger.purchases.map((p) =>
      [
        p.description,
        p.purchase_date,
        p.category,
        ledger.cards.find((c) => c.id === p.card_id)?.name,
        money(Math.round(p.total_amount * 100)),
      ].join(' · '),
    ),
  ]
  return (
    <>
      <button
        aria-label="Busca global e ferramentas"
        onClick={() => {
          setTab(0)
          query('')
          msg('')
          dialog.current?.showModal()
        }}
      >
        <Search size={19} />
      </button>
      <button
        aria-label={light ? 'Modo escuro' : 'Modo claro'}
        onClick={() => {
          document.documentElement.classList.toggle('day', !light)
          localStorage.setItem('fx-theme', light ? 'dark' : 'day')
          setLight(!light)
        }}
      >
        {light ? <Moon size={18} /> : <Sun size={18} />}
      </button>
      <dialog
        ref={dialog}
        className="toolbox"
        aria-label="Ferramentas"
        onClose={() => {
          stage(undefined)
          choose('')
        }}
      >
        <div className="flex justify-between items-center">
          <h2>Ferramentas</h2>
          <button aria-label="Fechar" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <div className="tooltabs">
          {['Buscar', 'Categorias', 'Histórico', 'Backup'].map((s, i) => (
            <button
              key={s}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i)
                msg('')
              }}
            >
              {s}
            </button>
          ))}
        </div>
        {tab === 0 && (
          <>
            <input
              placeholder="Compra, pessoa, cartão ou categoria"
              aria-label="Busca global"
              value={q}
              onChange={(e) => query(e.target.value)}
            />
            {q.trim() && (
              <>
                {results
                  .filter((s) => norm(s).includes(norm(q.trim())))
                  .map((s, i) => (
                    <p key={i}>{s}</p>
                  ))}
                {!results.some((s) => norm(s).includes(norm(q.trim()))) && <p>Nenhum resultado.</p>}
              </>
            )}
          </>
        )}
        {tab === 1 && (
          <>
            <select aria-label="Gerenciar categoria" value={current} onChange={(e) => choose(e.target.value)}>
              <option value="">Nova categoria</option>
              {all.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <input
              aria-label="Nome"
              placeholder="Nome"
              maxLength={40}
              value={name}
              disabled={defaults.includes(current)}
              onChange={(e) => rename(e.target.value)}
            />
            <div className="flex gap-2">
              <select aria-label="Ícone" value={icon} onChange={(e) => symbol(e.target.value)}>
                {['●', '★', '♥', '✈', '☕', '♫', '⚽', '✚', '⌂', '◆'].map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
              <input type="color" aria-label="Cor" value={color} onChange={(e) => tint(e.target.value)} />
            </div>
            <button className="tool-action" onClick={() => save()}>
              Salvar categoria
            </button>
            {current && !defaults.includes(current) && (
              <button onClick={() => save(true)}>Excluir categoria</button>
            )}
          </>
        )}
        {tab === 2 && (
          <>
            <p>Alterações de compras e categorias, restaurações e recebimentos.</p>
            {[
              ...(ledger.history || []),
              ...ledger.receipts.map((r) => ({
                action: 'receipt',
                created_at: r.created_at,
                before_data: null,
                after_data: {
                  description: ledger.friends.find(
                    (f) => f.id === ledger.installment_friends.find((s) => s.id === r.share_id)?.friend_id,
                  )?.name,
                  total_amount: r.delta,
                },
              })),
            ]
              .sort((a, b) => b.created_at.localeCompare(a.created_at))
              .map((h, i) => {
                const label = (v: unknown) => {
                  const x = v as {
                    description?: string
                    total_amount?: number
                    category?: string
                    from?: string
                    to?: string
                    purchase_date?: string
                  } | null
                  return [
                    x?.description,
                    x?.purchase_date,
                    x?.category,
                    x?.total_amount != null ? money(Math.round(Number(x.total_amount) * 100)) : null,
                    x?.from,
                    x?.to,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }
                return (
                  <p key={i}>
                    <b>
                      {(
                        {
                          edit: 'Compra editada',
                          restore: 'Restauração',
                          categories: 'Categorias',
                          receipt: 'Recebimento ou estorno',
                        } as Record<string, string>
                      )[h.action] || h.action}
                    </b>{' '}
                    · {new Date(h.created_at).toLocaleString('pt-BR')}
                    <br />
                    {[label(h.before_data), label(h.after_data)].filter(Boolean).join(' → ')}
                  </p>
                )
              })}
          </>
        )}
        {tab === 3 && (
          <>
            <p>
              {guest
                ? 'A restauração substitui os dados deste navegador. Exporte uma cópia antes de continuar.'
                : 'Para proteger os lançamentos, restaure apenas em uma conta vazia. O histórico de edições da conta anterior permanece no arquivo.'}
            </p>
            <input
              type="file"
              aria-label="Backup JSON"
              accept=".json"
              onChange={async (e) => {
                stage(undefined)
                msg('')
                try {
                  const file = e.target.files?.[0]
                  if (!file || file.size > 10000000) throw Error()
                  stage(backup(await file.text()))
                } catch {
                  msg('Backup inválido ou acima de 10 MB.')
                }
              }}
            />
            {pending && (
              <>
                <p>
                  {pending.ledger.cards.length} cartões · {pending.ledger.purchases.length} compras ·{' '}
                  {pending.ledger.friends.length} pessoas
                </p>
                <button
                  className="tool-action"
                  onClick={() => {
                    if (!guest && (ledger.cards.length || ledger.friends.length))
                      return msg('A conta já contém dados.')
                    if (confirm('Confirmar restauração do backup?'))
                      manage(pending.ledger, 'restore', { data: guest ? null : pending.remap() }, () =>
                        location.reload(),
                      )
                  }}
                >
                  Restaurar backup
                </button>
              </>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
      </dialog>
    </>
  )
}
export function MatchBill({ sum }: { sum: number }) {
  const [value, set] = useState('')
  let result = 'Informe o total do extrato do banco.'
  try {
    const diff = cents(value) - Math.round(sum * 100)
    result =
      diff === 0
        ? 'Totais conferem'
        : (diff > 0 ? 'Falta lançar ' : 'Lançado a mais ') + money(Math.abs(diff))
  } catch {}
  return (
    <details className="billcheck">
      <summary>Conferir total com o banco</summary>
      <label>
        Total do extrato (R$)
        <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} />
      </label>
      <p role="status">{result}</p>
    </details>
  )
}
export function Charge({ ledger, id, month }: { ledger: Ledger; id: string; month: string }) {
  const [pix, set] = useState('')
  const lines: string[] = []
  let total = 0
  for (const s of ledger.installment_friends) {
    if (s.friend_id !== id || s.status === 'paid') continue
    const i = ledger.installments.find((r) => r.id === s.installment_id)
    if (!i || i.historical || i.due_date.slice(0, 7) > month) continue
    const due = Math.round((s.amount - (s.received || 0)) * 100)
    if (due <= 0) continue
    total += due
    lines.push(
      ledger.purchases.find((p) => p.id === i.purchase_id)?.description +
        ' · ' +
        i.due_date.split('-').reverse().join('/') +
        ' · ' +
        money(due),
    )
  }
  if (!total) return null
  const text = [
    'Olá, ' +
      ledger.friends.find((f) => f.id === id)?.name +
      '! Segue o resumo das compras em aberto até ' +
      month.split('-').reverse().join('/') +
      '.',
    ...lines,
    'Total: ' + money(total),
    pix ? 'Pix: ' + pix : '',
  ].join('\n')
  return (
    <details className="billcheck">
      <summary>Cobrar pelo WhatsApp</summary>
      <input
        aria-label="Chave Pix"
        placeholder="Chave Pix (opcional)"
        value={pix}
        onChange={(e) => set(e.target.value)}
      />
      <p className="whitespace-pre-line">{text}</p>
      <a
        className="text-accent"
        href={'https://wa.me/?text=' + encodeURIComponent(text)}
        target="_blank"
        rel="noreferrer"
      >
        Escolher contato e revisar no WhatsApp ↗
      </a>
    </details>
  )
}
