import { chromium } from 'playwright'
import { createRequire } from 'node:module'
import { readFileSync, existsSync } from 'node:fs'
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
  const audit = async () => {
    if (!(await p.evaluate(() => !!window.axe)))
      await p.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') })
    await p.waitForTimeout(350)

    const rules = await p.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
        })
      ).violations.map((x) => [x.id, x.nodes[0].target]),
    )
    errors.push(...rules)
  }
  async function scan() {
    for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
      await p.setViewportSize({ width, height: 844 })
      const problems = await p.evaluate(() => {
        const issues = []
        if (document.documentElement.scrollWidth > innerWidth) issues.push('página')
        for (const el of document.querySelectorAll(
          'main input,main select,main button,main summary,main label,main h2,main h3',
        )) {
          const box = el.getBoundingClientRect()
          if (!box.width || el.classList.contains('sr-only')) continue
          if (
            box.left < -1 ||
            box.right > innerWidth + 1 ||
            (!el.matches('input,select') && el.scrollWidth > el.clientWidth + 3)
          )
            issues.push(el.tagName + ' ' + el.textContent.trim().slice(0, 25))
        }
        for (const el of document.querySelectorAll('.fxdate input')) {
          const a = el.getBoundingClientRect(),
            b = el.nextElementSibling.getBoundingClientRect()
          if (a.width && Math.abs(a.top + a.height / 2 - b.top - b.height / 2) > 1) issues.push('data')
        }
        return issues
      })
      assert.deepEqual(problems, [], String(width) + 'px ' + problems.join(','))
    }
    await p.setViewportSize({ width: 390, height: 844 })
  }
  await click('Entrar em Modo Offline (Demonstração)')
  await p.locator('fieldset:enabled').waitFor()
  for (const width of [320, 390, 768, 1440]) {
    await p.setViewportSize({ width, height: 900 })
    const nav = await p.locator('nav').boundingBox()
    assert(width < 1024 ? nav.y + nav.height === 900 : nav.y < 100)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width)
  }
  await scan()
  await audit()
  await p.setViewportSize({ width: 390, height: 844 })
  await p.getByLabel('Ocultar valores').click()
  assert.equal((await p.locator('main').innerText()).includes('R$'), false)
  await p.getByLabel('Mostrar valores').click()
  await tab('Cartões')
  await click('Novo Cartão')
  await scan()
  await audit()
  await click('Cancelar')
  await click('XP Infinite')
  await scan()
  await click('Marcar Fatura como Paga')
  assert.equal((await read()).installment_friends.at(-1).status, 'pending')
  assert.equal(await p.getByText('Marcar Fatura como Paga').count(), 0)
  await tab('Relatórios')
  await click('Parcial')
  await scan()
  assert.equal((await read()).receipts.length, 1)
  await audit()
  await tab('Amigos')
  await click('Carlos')
  await scan()
  await p.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false }))
  const png = p.waitForEvent('download', { timeout: 12000 })
  await p.getByTitle('Compartilhar fatura').first().click()
  assert.equal((await png).suggestedFilename(), 'FaturaX.png')
  assert.equal(
    readFileSync(await (await png).path())
      .subarray(0, 8)
      .toString('hex'),
    '89504e470d0a1a0a',
  )
  await audit()
  await p.getByText(/Nova compra para esta pessoa/).click()
  assert.equal(
    await p.locator('main form').getByText('Carlos', { exact: true }).first().getAttribute('aria-pressed'),
    'true',
  )
  await p.locator('.fxpeople').getByText('Carlos').click()
  const f = p.locator('main form')
  assert.equal(await f.locator('[type=date]').inputValue(), '2026-06-01')
  await f.locator('[type=text]').fill('Streaming')
  await f.locator('[type=number]').fill('60')
  await click('Assinatura')
  await f.locator('.fxpeople').getByText('Carlos', { exact: true }).click()
  await f.getByText('Mariana', { exact: true }).click()
  await audit()
  await f.locator('[type=submit]').click()
  await p.getByText('Painel Financeiro').waitFor()
  const data = await read()
  assert.equal(data.installments.at(-1).amount, 60)
  assert.equal(data.installment_friends.at(-1).amount, 30)
  await p.reload()
  await click('Entrar em Modo Offline (Demonstração)')
  await tab('Relatórios')
  assert.ok((await p.locator('main').innerText()).includes('Streaming'))
  await p.getByTitle('Lançar Nova Compra').click()
  await click('Importar CSV, PDF ou OFX')
  await p.locator('input[type=file]').setInputFiles({
    name: 'erro.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('data;descricao;valor\n2026-02-30;Mercado;20'),
  })
  await p.getByText(/Confira o formato/).waitFor()
  await p.locator('input[type=file]').setInputFiles({
    name: 'amostra.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('data;descricao;valor\n2026-06-01;Café;20,90'),
  })
  await p.getByText(/2026-06-01 · Café/).click()
  assert.equal(await f.locator('[type=number]').inputValue(), '20.9')
  await f.locator('[type=text]').fill('Compra de fevereiro')
  await f.locator('[type=date]').fill('2026-02-01')
  await f.locator('[type=number]').fill('120')
  await f.getByText('Parcelada', { exact: true }).click()
  await f.getByRole('combobox', { name: 'Parcelas' }).selectOption('10')
  await f.getByLabel('Digitei o valor de uma parcela fixa').check()
  await f.locator('.fxpeople').getByText('Carlos', { exact: true }).click()
  assert.equal(await f.getByRole('combobox', { name: 'Nesta fatura' }).inputValue(), '5')
  await click('Categoria · Geral')
  await click('+ Criar categoria')
  await f.getByLabel('Nome da categoria').fill('  Saúde   familiar  ')
  await click('Usar categoria')
  await click('Conferir com o banco')
  await scan()
  const first = f.locator('input[type=month]').last()
  assert(
    (await f.getByText('Usar cálculo automático').boundingBox()).y >=
      (await first.boundingBox()).y + (await first.boundingBox()).height + 6,
  )
  await f.getByLabel('Continuar lançando nesta fatura').check()
  for (const width of [320, 390, 1440]) {
    await p.setViewportSize({ width, height: 900 })
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width)
    if (process.env.FX_PREVIEW && width === 390) {
      await p.setViewportSize({ width, height: 1800 })
      await p.evaluate(() => window.scrollTo(0, 0))
      await p.waitForTimeout(400)
      await f.screenshot({ path: process.env.FX_PREVIEW })
    }
  }
  await f.locator('[type=submit]').click()
  await f.getByText('Valor total (R$)').waitFor()
  const after = await read()
  assert.equal(after.purchases[0].category, 'Saúde familiar')
  const inserted = after.installments.slice(-10)
  assert.equal(inserted.filter((i) => i.historical).length, 4)
  assert.equal(inserted[4].due_date, '2026-06-10')
  assert.equal(inserted[4].amount, 120)
  assert.equal(after.purchases[0].total_amount, 1200)
  assert.equal(after.installment_friends.at(-1).amount, 120)
  await p.reload()
  await click('Entrar em Modo Offline (Demonstração)')
  await p.getByTitle('Lançar Nova Compra').click()
  assert.equal(await f.getByRole('option', { name: 'Saúde familiar', includeHidden: true }).count(), 1)
  await click('Histórico sem cobrança')
  assert.ok((await p.locator('main').innerText()).includes('4/10 · 10/05/2026'))
  await p.getByTitle('Desativar Recorrência').first().click()
  const ended = await read()
  const streaming = ended.purchases.find((r) => r.description === 'Streaming')
  assert.equal(streaming.ended_on, '2026-06-01')
  assert.equal(ended.installments.filter((i) => i.purchase_id === streaming.id).length, 1)
  await tab('Relatórios')
  await click('Projeção de faturas em aberto')
  assert.equal(
    await p.locator('details').filter({ hasText: 'Projeção de faturas em aberto' }).locator('p.flex').count(),
    12,
  )
  await tab('Início')
  const calendar = p.waitForEvent('download')
  await p.getByText(/Exportar até/).click()
  assert.equal((await calendar).suggestedFilename(), 'FaturaX.ics')
  const ics = readFileSync(await (await calendar).path(), 'utf8')
  assert.match(ics, /BEGIN:VEVENT/)
  assert.doesNotMatch(ics, /Carlos|Streaming|R\$/)
  const json = p.waitForEvent('download')
  await click('Exportar')
  assert.deepEqual(JSON.parse(readFileSync(await (await json).path(), 'utf8')), await read())
  await p.evaluate(() =>
    localStorage.setItem(
      'fx_ledger_v2',
      JSON.stringify({
        cards: [],
        friends: [],
        purchases: [],
        installments: [],
        installment_friends: [],
        receipts: [],
      }),
    ),
  )
  await p.reload()
  await click('Entrar em Modo Offline (Demonstração)')
  await click('Adicionar cartão')
  await p.locator('#NomedoCartoexNubankVisa').fill('Carbono')
  await p.locator('#LimiteTotalR').fill('4000')
  await click('Salvar Cartão')
  await p.getByRole('button', { name: /Adicionar uma pessoa/ }).click()
  await p.locator('#NomeCompletoouApelido').fill('Luiza')
  await click('Cadastrar Amigo')
  await p.getByRole('button', { name: /Conferir minha fatura/ }).click()
  assert(await f.getByLabel('Continuar lançando nesta fatura').isChecked())
  await f.locator('.fxpeople').getByText('Luiza').click()
  await f.locator('#fxAmount').fill('39.90')
  await f.locator('[type=submit]').click()
  await p.waitForFunction(() => JSON.parse(localStorage.fx_ledger_v2).purchases.length === 1)
  assert.equal((await read()).installment_friends[0].amount, 39.9)
  await tab('Cartões')
  await p.getByTitle('Editar Cartão').click()
  await p.locator('#NomedoCartoexNubankVisa').fill('Titânio')
  await click('Salvar Alterações')
  assert.equal((await read()).cards[0].name, 'Titânio')
  await p.getByTitle('Excluir Cartão').click()
  assert.equal((await read()).cards.length, 1)
  await tab('Amigos')
  await p.getByTitle('Remover Amigo').click()
  assert.equal((await read()).friends.length, 1)
  await p.getByTitle('Lançar Nova Compra').click()
  await p.getByTitle('Remover Compra').click()
  assert.equal((await read()).installments.length, 0)
  assert.equal((await read()).installment_friends.length, 0)
  await tab('Amigos')
  await p.getByTitle('Remover Amigo').click()
  assert.equal((await read()).friends.length, 0)
  await tab('Cartões')
  await p.getByTitle('Excluir Cartão').click()
  assert.equal((await read()).cards.length, 0)
  assert.deepEqual(errors, [])
  console.log('Fluxos do navegador concluídos')
} finally {
  await browser.close()
}
