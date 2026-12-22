import { cents, dayKey } from './finance.ts'
export type Row = { description: string; date: string; amount: number }
export function statement(text: string, ofx: boolean, year: number) {
  const rows: Row[] = []
  const add = (date: string, description: string, value: string) => {
    if (
      !description.trim() ||
      description.length > 200 ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      dayKey(new Date(date + 'T12:00:00')) !== date
    )
      throw Error()
    const amount = cents(value)
    if (amount) rows.push({ date, description: description.trim(), amount })
  }
  if (ofx) {
    for (const block of text.split(/<STMTTRN>/i).slice(1)) {
      const tag = (name: string) =>
        block
          .split(/<\/STMTTRN>/i)[0]
          .match(new RegExp('<' + name + '>([^<\\r\\n]+)', 'i'))?.[1]
          .trim() || ''
      const v = tag('TRNAMT'),
        d = tag('DTPOSTED')
      if (v.startsWith('-') || tag('TRNTYPE').toUpperCase() === 'DEBIT')
        add(
          d.slice(0, 8).replace(/^(....)(..)(..)$/, '$1-$2-$3'),
          tag('NAME') || tag('MEMO'),
          v.replace(/^-/, ''),
        )
    }
  } else
    for (const line of text.split('\n')) {
      const m = line.trim().match(/^(\d\d)\/(\d\d)(?:\/(\d{4}|\d{2}))?\s+(.+?)\s+(?:R\$\s*)?([\d.]+,\d{2})$/)
      if (m && !/pagamento recebido|estorno|crédito em conta/i.test(m[4]))
        add(
          [m[3]?.length === 2 ? '20' + m[3] : m[3] || year, m[2], m[1]].join('-'),
          m[4],
          m[5].split('.').join(''),
        )
    }
  if (!rows.length || rows.length > 500) throw Error()
  return rows
}
export async function readStatement(file: File, year: number) {
  if (file.size > 10_000_000) throw Error()
  if (/\.ofx$/i.test(file.name)) {
    const data = await file.arrayBuffer()
    let text = new TextDecoder().decode(data)
    if (text.includes('�')) text = new TextDecoder('windows-1252').decode(data)
    return statement(text, true, year)
  }
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const task = pdf.getDocument({ data: await file.arrayBuffer(), useWorkerFetch: false })
  try {
    const doc = await task.promise
    if (doc.numPages > 60) throw Error()
    const lines: string[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      let y = -Infinity
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue
        if (Math.abs(item.transform[5] - y) > 2) lines.push('')
        y = item.transform[5]
        lines[lines.length - 1] += ' ' + item.str.trim()
      }
    }
    return statement(lines.join('\n'), false, year)
  } finally {
    await task.destroy()
  }
}
