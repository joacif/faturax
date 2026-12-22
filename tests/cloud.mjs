import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const dest = 'node_modules/.cloud-test'
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dest], {
  env: { ...process.env, VITE_SUPABASE_URL: 'https://banco.invalid', VITE_SUPABASE_ANON_KEY: 'local' },
})
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
try {
  const p = await browser.newPage()
  p.setDefaultTimeout(5000)
  const user = {
    id: crypto.randomUUID(),
    email: 'teste@example.invalid',
    app_metadata: {},
    user_metadata: {},
    factors: [],
  }
  const card = {
    id: crypto.randomUUID(),
    name: 'Teste',
    limit: 3000,
    due_day: 10,
    closing_day: 3,
    color: '',
    user_id: user.id,
  }
  let fail = true
  let writes = []
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (u.origin === 'https://app.invalid')
      return r.fulfill({ path: dest + (u.pathname === '/' ? '/index.html' : u.pathname) })
    if (u.hostname !== 'banco.invalid') return r.abort()
    const reply = (json, status = 200) =>
      r.fulfill({
        json,
        status,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': '*',
          'access-control-allow-headers': '*',
        },
      })
    if (r.request().method() === 'OPTIONS') return reply({})
    if (u.pathname === '/auth/v1/recover') return reply({})
    if (u.pathname === '/auth/v1/signup') return reply(user)
    if (u.pathname === '/auth/v1/token') {
      const payload = Buffer.from(
        JSON.stringify({ aal: 'aal1', sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }),
      ).toString('base64url')
      return reply({
        access_token: 'e30.' + payload + '.bW9jaw',
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'local',
        user,
      })
    }
    if (u.pathname === '/auth/v1/logout') return reply({})
    if (u.pathname === '/auth/v1/user') return reply(user)
    if (u.pathname === '/rest/v1/cards') return reply(Number(u.searchParams.get('offset')) ? [] : [card])
    if (u.pathname === '/rest/v1/purchases' && fail) return reply({ message: 'indisponível' }, 400)
    if (u.pathname === '/rest/v1/rpc/fx_write') {
      writes.push(r.request().postDataJSON())
      return reply({ message: 'erro simulado' }, 400)
    }
    return reply([])
  })
  await p.goto('https://app.invalid/')
  await p.evaluate(() => (localStorage.fx_cards_guest = '[]'))
  await p.locator('[type=email]').fill(user.email)
  async function capture(name) {
    for (const width of [320, 390, 1440]) {
      await p.setViewportSize({ width, height: 860 })
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width)
      if (process.env.FX_SHOTS && width !== 320) {
        await p.waitForTimeout(450)
        await p.screenshot({ path: process.env.FX_SHOTS + '/' + name + width + '.png' })
      }
    }
  }
  await p.getByText('Esqueci a senha').click()
  await p.getByText('Enviar link').click()
  await p.getByText(/Confira o e-mail de recuperação/).waitFor()
  await p.getByText('Voltar ao login').click()
  await p.getByText(/Cadastre-se/).click()
  await p.locator('[type=password]').fill('Local-apenas!123')
  await p.locator('form [type=submit]').click()
  await p.getByText(/Confirme o e-mail se necessário/).waitFor()
  await p.getByText(/Faça Login/).click()
  await p.locator('[type=password]').fill('local-apenas')
  await p.locator('form [type=submit]').click()
  await p.getByRole('alert').waitFor()
  assert.equal(await p.evaluate(() => localStorage.fx_cards_guest), '[]')
  fail = false
  await p.getByText('Tentar novamente').click()
  await p.getByText('Sua primeira fatura').waitFor()
  await p.getByTitle('Lançar Nova Compra').click()
  const form = p.locator('main form')
  await form.locator('[type=text]').fill('Café')
  await form.locator('[type=number]').fill('45')
  await form.locator('[type=submit]').click()
  await p.getByText(/Não foi possível gravar/).waitFor()
  assert.equal(await form.locator('[type=text]').inputValue(), 'Café')
  assert.equal(writes.length, 1)
  await form.locator('[type=submit]').click()
  await p.waitForTimeout(300)
  assert.equal(writes[1].payload.id, writes[0].payload.id)
  await p.getByTitle('Sair').click()
  await p.locator('[type=password]').waitFor()
  assert.equal(await p.locator('[type=password]').inputValue(), '')
  await capture('Login')
  const jwt = Buffer.from(
    JSON.stringify({ aal: 'aal1', sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString('base64url')
  await p.goto(
    'https://app.invalid/?test=reset#access_token=e30.' +
      jwt +
      '.bW9jaw&refresh_token=local&expires_in=3600&token_type=bearer&type=recovery',
  )
  await p.getByText('Crie uma nova senha').waitFor()
  await capture('Recuperacao')
  const passwords = p.locator('input[type=password]')
  await passwords.first().fill('teste-simulado1')
  await passwords.last().fill('teste-simulado2')
  await p.getByText('Salvar nova senha').click()
  await p.getByText('As senhas não coincidem.').waitFor()
  await passwords.last().fill('teste-simulado1')
  await p.getByText('Salvar nova senha').click()
  await p.getByText('Sua primeira fatura').waitFor()
  console.log('Sessão e falhas da API simuladas com sucesso')
} finally {
  await browser.close()
}
