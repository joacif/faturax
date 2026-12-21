import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Verifica se as credenciais estão presentes
export const isSupabaseConfigured = !!(supabaseUrl && supabaseAnonKey && supabaseUrl !== 'SEU_SUPABASE_URL')

// Cria o cliente Supabase se as credenciais existirem, caso contrário exporta nulo
export const supabase = isSupabaseConfigured ? createClient(supabaseUrl, supabaseAnonKey) : null

if (!isSupabaseConfigured) {
  console.warn(
    'FaturaX: Variáveis de ambiente VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY não encontradas. O app funcionará em Modo de Demonstração Local (Offline) com persistência em LocalStorage.',
  )
}

// Interface para as entidades da aplicação
export interface Profile {
  id: string
  email: string
}

export interface CreditCard {
  id: string
  user_id: string
  name: string
  limit: number
  due_day: number
  closing_day: number
  color: string // Ex: gradiente ou hex color para estilizar o card
}

export interface Friend {
  id: string
  user_id: string
  name: string
}

export interface Purchase {
  id: string
  user_id: string
  card_id: string
  description: string
  total_amount: number
  installments_count: number
  purchase_date: string
  category: string
  friend_ids?: string[] // IDs de amigos vinculados a esta compra
  is_recurrent?: boolean
  ended_on?: string | null
}

export interface Installment {
  historical?: boolean
  id: string
  purchase_id: string
  installment_number: number
  amount: number
  due_date: string
  status: 'pending' | 'paid'
}

export interface InstallmentFriend {
  received?: number
  id: string
  installment_id: string
  friend_id: string
  amount: number
  status: 'pending' | 'paid'
}
export interface Receipt {
  id: string
  share_id: string
  delta: number
  created_at: string
}
export interface Ledger {
  cards: CreditCard[]
  friends: Friend[]
  purchases: Purchase[]
  installments: Installment[]
  installment_friends: InstallmentFriend[]
  receipts: Receipt[]
}
export async function loadLedger(): Promise<Ledger> {
  const entries = await Promise.all(
    ['cards', 'friends', 'purchases', 'installments', 'installment_friends', 'receipts'].map(
      async (table) => {
        const rows: unknown[] = []
        for (;;) {
          const { data, error } = await supabase!
            .from(table)
            .select('*')
            .order('id')
            .range(rows.length, rows.length + 499)
          if (error) throw error
          if (!data.length) break
          rows.push(...data)
        }
        return [table, rows]
      },
    ),
  )
  return Object.fromEntries(entries)
}
