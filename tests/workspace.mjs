import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
try {
  const p = await browser.newPage({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' })
  p.setDefaultTimeout(4000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('12,30') : d.accept()))
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (u.origin !== 'https://app.invalid') return r.abort()
    return r.fulfill({ path: 'dist' + (u.pathname === '/' ? '/index.html' : u.pathname) })
  })
  await p.clock.install({ time: new Date('2026-06-02T01:30:00Z') })
  await p.goto('https://app.invalid/')
  const click = (t) => p.getByText(t, { exact: true }).first().click()
  const tab = (t) => p.locator('nav').getByText(t).click()
  const read = () => p.evaluate(() => JSON.parse(localStorage.fx_ledger_v2))
  const shot = async (name) => {
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.FX_SHOTS) await p.screenshot({ path: '/tmp/' + name + '.png' })
  }
  await p.setViewportSize({ width: 375, height: 812 })
  await click('Entrar em Modo Offline (Demonstração)')
  await p.locator('fieldset:enabled').waitFor()
  await p.getByLabel('Modo claro').click()
  await p.waitForTimeout(500)
  await shot('day')
  const open = () => p.getByLabel('Busca global e ferramentas').click()
  await open()
  const dialog = p.locator('dialog[open]')
  await dialog.getByLabel('Busca global').fill('jantar')
  await dialog.getByText(/Jantar Compartilhado/).waitFor()
  await dialog.getByText('Categorias', { exact: true }).click()
  await shot('cats')
  await dialog.getByLabel('Nome', { exact: true }).fill('Lazer extra')
  await click('Salvar categoria')
  assert.equal((await read()).categories[0].name, 'Lazer extra')
  await dialog.getByLabel('Gerenciar categoria').selectOption({ label: 'Lazer extra' })
  await dialog.getByLabel('Nome', { exact: true }).fill('Passeios')
  await click('Salvar categoria')
  assert.equal((await read()).categories[0].name, 'Passeios')
  await dialog.getByLabel('Gerenciar categoria').selectOption({ label: 'Passeios' })
  await click('Excluir categoria')
  assert.equal((await read()).categories.length, 0)
  await dialog.getByLabel('Fechar').click()
  await tab('Amigos')
  await click('Carlos')
  await click('Cobrar pelo WhatsApp')
  await p.getByLabel('Chave Pix').fill('pix-teste')
  const url = new URL(await p.locator('a[href*="wa.me"]').first().getAttribute('href'))
  assert.equal(url.hostname, 'wa.me')
  assert.match(url.searchParams.get('text'), /pix-teste/)
  await tab('Cartões')
  await p.waitForTimeout(350)
  await shot('cards')
  await tab('Relatórios')
  await p.waitForTimeout(350)
  await shot('reports')
  await click('Conferir total com o banco')
  await p.getByLabel('Total do extrato').fill('99999')
  await p.getByText(/Falta lançar/).waitFor()
  await p.getByTitle('Lançar Nova Compra').click()
  await click('Importar CSV, PDF ou OFX')
  const stream = 'BT /F1 12 Tf 40 750 Td (05/06/2026 Mercado 120,00) Tj ET'
  let file = '%PDF-1.4\n',
    offs = []
  for (const body of [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]) {
    offs.push(file.length)
    file += offs.length + ' 0 obj\n' + body + '\nendobj\n'
  }
  const pdf = Buffer.from(
    file +
      'xref\n0 6\n0000000000 65535 f \n' +
      offs.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') +
      'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' +
      file.length +
      '\n%%EOF',
  )
  const upload = p.getByLabel('Arquivo CSV, PDF ou OFX')
  await upload.setInputFiles({ name: 'teste.pdf', mimeType: 'application/pdf', buffer: pdf })
  await p.getByRole('button', { name: /2026-06-05 · Mercado/ }).waitFor({ timeout: 12000 })
  await upload.setInputFiles({
    name: 'teste.ofx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('<STMTTRN><DTPOSTED>20260601<TRNAMT>-12.50<NAME>Padaria'),
  })
  await p.getByRole('button', { name: /2026-06-01 · Padaria/ }).waitFor()
  await p.getByPlaceholder('Buscar compras').fill('Jantar')
  await p.getByTitle('Editar compra').click()
  await p.locator('main form [type=text]').fill('Jantar novo')
  await shot('edit')
  await click('Salvar alterações')
  assert((await read()).purchases.some((x) => x.description === 'Jantar novo'))
  await p.setViewportSize({ width: 1280, height: 850 })
  await p.waitForTimeout(500)
  await shot('desktop')
  await open()
  await dialog.getByText('Histórico', { exact: true }).click()
  await dialog
    .getByText(/Jantar novo/)
    .first()
    .waitFor()
  await dialog.getByText('Backup', { exact: true }).click()
  await dialog.getByLabel('Backup JSON').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(await read())),
  })
  await Promise.all([p.waitForEvent('load'), click('Restaurar backup')])
  assert.equal((await read()).history.at(-1).action, 'restore')
  assert(await p.evaluate(() => document.documentElement.classList.contains('day')))
  assert.deepEqual(errors, [])
  console.log('Ferramentas verificadas')
} finally {
  await browser.close()
}
