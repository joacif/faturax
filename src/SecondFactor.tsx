import { useState } from 'react'
import { supabase } from './lib/supabase'

export function SecondFactor({ challenge, done }: { challenge?: string; done: () => void }) {
  const [id, setId] = useState(challenge || '')
  const [qr, setQr] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [code, setCode] = useState('')
  const api = supabase!.auth.mfa
  async function start() {
    setBusy(true)
    try {
      const { data, error } = await api.enroll({ factorType: 'totp', issuer: 'FaturaX' })
      if (error) throw error
      setId(data.id)
      setQr(data.totp.qr_code)
    } catch {
      setError('Não foi possível iniciar. Confira os fatores da conta.')
    } finally {
      setBusy(false)
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const { error } = await api.challengeAndVerify({ factorId: id, code })
      if (error) throw error
      done()
    } catch {
      setError('Confira o código e tente novamente.')
    } finally {
      setCode('')
      setBusy(false)
    }
  }
  return (
    <section className="p-5 bg-card rounded-xl space-y-3">
      <h2>Verificação em duas etapas</h2>
      {!id ? (
        <button disabled={busy} onClick={start}>
          Configurar aplicativo autenticador
        </button>
      ) : (
        <>
          {qr && (
            <>
              <p>
                Escaneie com seu autenticador. Guarde uma cópia segura no aplicativo para não perder acesso.
              </p>
              <img className="bg-white p-3" width="220" src={qr} alt="QR de ativação do autenticador" />
            </>
          )}
          <form onSubmit={submit}>
            <label>
              Código do autenticador{' '}
              <input
                className="bg-background p-2"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button className="px-4 text-accent" disabled={busy}>
              Verificar
            </button>
          </form>
          {!challenge && (
            <button
              disabled={busy}
              onClick={async () => {
                await api.unenroll({ factorId: id })
                setQr('')
                setId('')
              }}
            >
              Cancelar
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
