import { useState, type ReactNode } from 'react'
import { Eye, EyeOff, Nfc, LockKeyhole } from 'lucide-react'
import './access.css'

export function Access({
  recovery = false,
  children,
  title,
  hint,
}: {
  recovery?: boolean
  children: ReactNode
  title: string
  hint?: string
}) {
  return (
    <main className={recovery ? 'access reset-view' : 'access'}>
      <div className="engraving" aria-hidden="true">
        <div className="titanium">
          <div>
            <b>
              Fatura<span>X</span>
            </b>
            <Nfc size={28} />
          </div>
          <i />
          <svg viewBox="0 0 36 32">
            <path d="M1 4h22l-4 6H1zm0 10h15l-4 6H1zm24-10h8l-8 12 8 12h-8l-4-6-4 6H9z" />
          </svg>
        </div>
      </div>
      <div className="access-body">
        <div className="wordmark">
          <svg width="36" height="32" viewBox="0 0 36 32" aria-hidden="true">
            <path d="M1 4h22l-4 6H1zm0 10h15l-4 6H1zm24-10h8l-8 12 8 12h-8l-4-6-4 6H9z" />
          </svg>
          <b>
            Fatura<span>X</span>
          </b>
        </div>
        <div key={title} className="animate-slide-up">
          {recovery && (
            <div className="lock-seal" aria-hidden="true">
              <LockKeyhole size={32} strokeWidth={1.5} />
            </div>
          )}
          <h1>{title}</h1>
          {hint && <p>{hint}</p>}
          {children}
        </div>
      </div>
    </main>
  )
}
export function Password({
  label,
  value,
  change,
  fresh = false,
}: {
  label: string
  value: string
  change: (v: string) => void
  fresh?: boolean
}) {
  const [visible, toggle] = useState(false)
  return (
    <div>
      <label htmlFor={label}>{label}</label>
      <div className="secret">
        <input
          id={label}
          required
          type={visible ? 'text' : 'password'}
          autoComplete={fresh ? 'new-password' : 'current-password'}
          value={value}
          onChange={(e) => change(e.target.value)}
        />
        <button
          type="button"
          aria-label={(visible ? 'Ocultar ' : 'Mostrar ') + label.toLowerCase()}
          onClick={() => toggle(!visible)}
        >
          {visible ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
    </div>
  )
}
