import type { CreditCard, Friend, Purchase, Installment, InstallmentFriend } from './supabase'
// Mock Data inicial para o Modo offline/demonstração
const INITIAL_CARDS: CreditCard[] = [
  {
    id: 'c1',
    user_id: 'guest',
    name: 'Nubank Violeta',
    limit: 5000,
    due_day: 10,
    closing_day: 3,
    color: 'from-purple-600 to-indigo-700',
  },
  {
    id: 'c2',
    user_id: 'guest',
    name: 'XP Infinite',
    limit: 12000,
    due_day: 25,
    closing_day: 15,
    color: 'from-zinc-800 via-zinc-900 to-black',
  },
]

const INITIAL_FRIENDS: Friend[] = [
  { id: 'f1', user_id: 'guest', name: 'Carlos' },
  { id: 'f2', user_id: 'guest', name: 'Mariana' },
  { id: 'f3', user_id: 'guest', name: 'Beatriz' },
]

const INITIAL_PURCHASES: Purchase[] = [
  {
    id: 'p1',
    user_id: 'guest',
    card_id: 'c1',
    description: 'Notebook de Trabalho',
    total_amount: 3600,
    installments_count: 12,
    purchase_date: '2026-05-10',
    category: 'Tecnologia',
    friend_ids: ['f1', 'f3'],
  },
  {
    id: 'p2',
    user_id: 'guest',
    card_id: 'c2',
    description: 'Jantar Compartilhado',
    total_amount: 300,
    installments_count: 1,
    purchase_date: '2026-06-08',
    category: 'Alimentação',
    friend_ids: ['f1', 'f2'],
  },
]

// Gera as parcelas correspondentes às compras iniciais
const generateInitialInstallments = (): Installment[] => {
  const installments: Installment[] = []

  // Notebook (c1) - R$ 3600 em 12x de R$ 300. Compra em 10/05/2026. Parcelas vencem em Junho/2026 até Maio/2027
  // Primeira parcela vence em 10/06/2026 (Devido ao dia de vencimento ser 10)
  for (let i = 1; i <= 12; i++) {
    const dueMonth = 5 + i // Começa em Junho (mês 6)
    const year = dueMonth > 12 ? 2027 : 2026
    const monthStr = String(dueMonth > 12 ? dueMonth - 12 : dueMonth).padStart(2, '0')
    installments.push({
      id: `inst-p1-${i}`,
      purchase_id: 'p1',
      installment_number: i,
      amount: 300,
      due_date: `${year}-${monthStr}-10`,
      status: i === 1 ? 'paid' : 'pending', // primeira já paga como teste
    })
  }

  // Jantar (c2) - R$ 300 em 1x. Compra em 08/06/2026. Vence em 25/06/2026
  installments.push({
    id: `inst-p2-1`,
    purchase_id: 'p2',
    installment_number: 1,
    amount: 300,
    due_date: '2026-06-25',
    status: 'pending',
  })

  return installments
}

// Gera as divisões entre os amigos
const generateInitialInstallmentFriends = (): InstallmentFriend[] => {
  const instFriends: InstallmentFriend[] = []

  // Notebook (p1): Carlos (f1) e Beatriz (f3) pagam R$ 100 cada. Você (guest) paga R$ 100.
  // Geramos divisões para as 12 parcelas
  for (let i = 1; i <= 12; i++) {
    instFriends.push({
      id: `if-p1-f1-${i}`,
      installment_id: `inst-p1-${i}`,
      friend_id: 'f1',
      amount: 100,
      status: i === 1 ? 'paid' : 'pending',
    })
    instFriends.push({
      id: `if-p1-f3-${i}`,
      installment_id: `inst-p1-${i}`,
      friend_id: 'f3',
      amount: 100,
      status: i === 1 ? 'paid' : 'pending',
    })
  }

  // Jantar (p2): R$ 300 dividido igualmente entre Você, Carlos (f1) e Mariana (f2). Cada um paga R$ 100.
  instFriends.push({
    id: `if-p2-f1-1`,
    installment_id: `inst-p2-1`,
    friend_id: 'f1',
    amount: 100,
    status: 'pending',
  })
  instFriends.push({
    id: `if-p2-f2-1`,
    installment_id: `inst-p2-1`,
    friend_id: 'f2',
    amount: 100,
    status: 'pending',
  })

  return instFriends
}

export const initial = () => ({
  cards: INITIAL_CARDS,
  friends: INITIAL_FRIENDS,
  purchases: INITIAL_PURCHASES,
  installments: generateInitialInstallments(),
  installment_friends: generateInitialInstallmentFriends(),
  receipts: [],
})
