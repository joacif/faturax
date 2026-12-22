import { readStatement } from './lib/statement'
import { useState } from 'react'
import { cents, money } from './lib/finance'
import type { Purchase } from './lib/supabase'
type Row = { description: string; date: string; amount: number }
export function Import({ purchases, select }: { purchases: Purchase[]; select: (r: Row) => void }) {
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState('')
  const [year, setYear] = useState(new Date().getFullYear())
  const [busy, loading] = useState(false)
  async function read(file: File) {
    loading(true)
    setRows([])
    setError('')
    try {
      if (/\.(ofx|pdf)$/i.test(file.name)) {
        setRows(await readStatement(file, year))
        return
      }
      if (file.size > 1000000) throw Error()
      const { default: csv } = await import('papaparse')
      const result = csv.parse<string[]>(await file.text(), { skipEmptyLines: 'greedy' })
      if (result.errors.length || result.data.length < 2 || result.data.length > 501) throw Error()
      const [header, ...body] = result.data
      if (header.join(';').toLowerCase() !== 'data;descricao;valor') throw Error()
      setRows(
        body.map(([date, description, value]) => {
          const amount = cents(value)
          if (
            !amount ||
            !description.trim() ||
            description.length > 200 ||
            new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date
          )
            throw Error()
          return { description: description.trim(), amount, date }
        }),
      )
    } catch {
      setError(
        'Confira o formato e as datas. Use CSV até 1 MB ou PDF textual e OFX até 10 MB. Máximo de 500 lançamentos.',
      )
    } finally {
      loading(false)
    }
  }
  return (
    <details className="text-sm">
      <summary>Importar CSV, PDF ou OFX</summary>
      <p>
        Use data;descricao;valor com datas AAAA-MM-DD. Escolha uma linha para revisar no formulário antes de
        salvar.
      </p>
      <p>
        PDF com texto em linhas de data, descrição e valor em reais. OFX com débitos. Confira omissões,
        créditos e duplicatas antes de salvar.
      </p>
      <label>
        Ano para datas sem ano no PDF{' '}
        <select
          aria-label="Ano do PDF"
          className="bg-card"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
        >
          {Array.from({ length: 20 }, (_, i) => (
            <option key={i}>{new Date().getFullYear() - i}</option>
          ))}
        </select>
      </label>
      {busy && <p role="status">Lendo arquivo…</p>}
      {rows.length > 0 && (
        <p>
          {rows.length} lançamentos · {money(rows.reduce((a, b) => a + b.amount, 0))}
        </p>
      )}
      <input
        disabled={busy}
        aria-label="Arquivo CSV, PDF ou OFX"
        type="file"
        accept=".csv,.pdf,.ofx"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) read(f)
          e.target.value = ''
        }}
      />
      {error && <p role="alert">{error}</p>}
      {rows.map((r, i) => (
        <button className="block text-left py-2" key={i} onClick={() => select(r)}>
          {r.date} · {r.description} · {money(r.amount)}{' '}
          {purchases.some(
            (p) =>
              p.purchase_date === r.date &&
              p.description === r.description &&
              Math.round(p.total_amount * 100) === r.amount,
          ) && '· Possível duplicata'}
        </button>
      ))}
    </details>
  )
}
