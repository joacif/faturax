import { Tools, Charge, MatchBill } from './Tools'
import { Access, Password } from './Access'
import { FirstInvoice } from './FirstInvoice'
import { PersonSummary } from './PersonSummary'
import { Forecast } from './Forecast'
import { SecondFactor } from './SecondFactor'
import { Import } from './Import'
import { remind } from './lib/calendar'
import React, { useState, useEffect, useMemo } from 'react'
import { dayKey, monthlyDate, invoiceDates, cents, schedule, money, Mode } from './lib/finance'
import { loadLedger, Ledger } from './lib/supabase'
import { initial } from './lib/demo'
import { useRef } from 'react'
import {
  CreditCard as CardIcon,
  Users,
  FileText,
  Home,
  LogOut,
  Plus,
  Eye,
  EyeOff,
  Nfc,
  Trash2,
  Check,
  User as UserIcon,
  AlertCircle,
  CheckCircle2,
  Smartphone,
  ArrowLeft,
  Edit,
  Share2,
} from 'lucide-react'
import { supabase, isSupabaseConfigured, CreditCard, Purchase, InstallmentFriend } from './lib/supabase'
const paid = (s: InstallmentFriend) => s.received ?? (s.status === 'paid' ? s.amount : 0)
const empty: Ledger = {
  cards: [],
  friends: [],
  purchases: [],
  installments: [],
  installment_friends: [],
  receipts: [],
}
const key = 'fx_ledger_v2'
function readLocal(): Ledger {
  const raw = localStorage.getItem(key)
  if (raw) return JSON.parse(raw)
  const old = ['cards', 'friends', 'purchases', 'installments', 'inst_friends'].map((k) =>
    localStorage.getItem('fx_' + k + '_guest'),
  )
  if (old.every((v) => v === null)) return initial()
  if (old.some((v) => !v)) throw Error('Dados incompletos')
  const [cards, friends, purchases, installments, installment_friends] = old.map((v) => JSON.parse(v!))
  return { cards, friends, purchases, installments, installment_friends, receipts: [] }
}

// Helpers para compras recorrentes
const isPurchaseRecurrent = (purchase: Purchase): boolean => {
  return purchase.is_recurrent ?? !!(purchase.description && purchase.description.includes('[Recorrente]'))
}

const cleanPurchaseDescription = (desc: string): string => {
  if (!desc) return ''
  return desc.replace(' [Recorrente]', '')
}

export default function App() {
  // Estado de Autenticação
  const [session, setSession] = useState<{ user: { id: string; email: string } } | null>(null)
  const [challenge, setChallenge] = useState('')
  const [verified, setVerified] = useState(false)
  const [repeat, setRepeat] = useState('')
  const [forgot, setForgot] = useState(false)
  const [recover, setRecover] = useState(location.hash.includes('type=recovery'))
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authLoading, setAuthLoading] = useState(false)
  const [isGuest, setIsGuest] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const [ledger, setLedger] = useState(empty)
  const {
    cards,
    friends,
    purchases,
    installments,
    installment_friends: installmentFriends,
    receipts,
  } = useMemo(() => {
    const history = new Set(ledger.installments.filter((i) => i.historical).map((i) => i.id))
    return {
      ...ledger,
      installments: ledger.installments.filter((i) => !i.historical),
      installment_friends: ledger.installment_friends.filter((f) => !history.has(f.installment_id)),
    }
  }, [ledger])
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<Mode>('igual')
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const [search, setSearch] = useState('')
  const snapshot = useRef<string | null>(null)
  const request = useRef({ body: '', id: '' })
  const [today, setToday] = useState(() => dayKey())
  useEffect(() => {
    const timer = setInterval(() => setToday(dayKey()), 60000)
    return () => clearInterval(timer)
  }, [])
  const now = new Date()
  const identity = session?.user.id || (isGuest ? 'guest' : '')
  const current = useRef(identity)
  current.current = identity
  const [loadingData, setLoadingData] = useState(true)
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null)
  const [sessionLoaded, setSessionLoaded] = useState(false)

  // Navegação
  const [activeTab, setActiveTab] = useState<'home' | 'cards' | 'friends' | 'purchases' | 'reports'>('home')

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [activeTab])
  // Reseta seleção de cartão ao mudar de aba
  useEffect(() => {
    if (activeTab !== 'cards') {
      setSelectedCardId(null)
    }
  }, [activeTab])

  // Controle de Mês/Ano selecionado no Relatório
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1)
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear())
  const [selectedReportCardId, setSelectedReportCardId] = useState<string>('all')

  // Estados dos Formulários
  const [showAddCardForm, setShowAddCardForm] = useState(false)
  const [cardName, setCardName] = useState('')
  const [cardLimit, setCardLimit] = useState('')
  const [cardDueDay, setCardDueDay] = useState('10')
  const [cardClosingDay, setCardClosingDay] = useState('3')
  const [cardColor, setCardColor] = useState('from-neutral-700 to-neutral-950')
  const [editingCardId, setEditingCardId] = useState<string | null>(null)
  const [expandedFriendId, setExpandedFriendId] = useState<string | null>(null)

  const [showAddFriendForm, setShowAddFriendForm] = useState(false)
  const [friendName, setFriendName] = useState('')

  const [purchaseDesc, setPurchaseDesc] = useState('')
  const [purchaseAmount, setPurchaseAmount] = useState('')
  const [purchaseInstallments, setPurchaseInstallments] = useState('1')
  const [purchaseCard, setPurchaseCard] = useState('')
  const [purchaseCategory, setPurchaseCategory] = useState('Geral')
  const [purchaseDate, setPurchaseDate] = useState(dayKey())
  const [selectedFriendsForDivision, setSelectedFriendsForDivision] = useState<string[]>([])
  const [purchaseIsRecurrent, setPurchaseIsRecurrent] = useState(false)

  // Alertas
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Cores de cartões pré-definidas para o design premium
  const CARD_COLORS = [
    { label: 'Carbono', value: 'from-neutral-700 to-neutral-950' },
    { label: 'Indigo Violeta', value: 'from-indigo-600 to-purple-600' },
    { label: 'Esmeralda Teal', value: 'from-emerald-600 to-teal-700' },
    { label: 'Rose Gold', value: 'from-rose-500 via-pink-600 to-purple-600' },
    { label: 'Carbon Dark', value: 'from-zinc-800 via-zinc-900 to-black' },
    { label: 'Ocean Blue', value: 'from-blue-600 to-cyan-500' },
    { label: 'Amber Orange', value: 'from-amber-500 to-orange-600' },
  ]

  const [custom, setCustom] = useState<string | null>(null)
  const defaults = ['Alimentação', 'Lazer', 'Tecnologia', 'Serviços', 'Supermercado', 'Transporte', 'Geral']
  const categories = Array.from(
    new Set([
      ...defaults,
      ...(ledger.categories || []).map((c) => c.name),
      ...purchases.map((p) => p.category),
      purchaseCategory,
    ]),
  ).filter(Boolean)
  const cleanCategory = custom?.trim().replace(/\s+/g, ' ') || ''
  function confirmCategory() {
    if (!cleanCategory) return
    setPurchaseCategory(
      categories.find((c) => c.localeCompare(cleanCategory, 'pt-BR', { sensitivity: 'accent' }) === 0) ??
        cleanCategory,
    )
    setCustom(null)
  }

  // Notificação temporária
  const triggerNotification = (text: string, type: 'success' | 'error' = 'success') => {
    setNotification({ text, type })
    setTimeout(() => setNotification(null), 3000)
  }

  // Monitora alterações de sessão do Supabase (se configurado)
  useEffect(() => {
    if (supabase) {
      // Pega sessão inicial
      supabase.auth
        .getSession()
        .then(({ data: { session } }) => {
          if (session) {
            if (current.current && current.current !== session.user.id) {
              window.location.reload()
              return
            }
            setSession({ user: { id: session.user.id, email: session.user.email || '' } })
            setIsGuest(false)
          }
          setSessionLoaded(true)
        })
        .catch(() => {
          setSessionLoaded(true)
        })

      // Escuta mudanças
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session) {
          if (current.current && current.current !== session.user.id) {
            window.location.reload()
            return
          }
          setSession({ user: { id: session.user.id, email: session.user.email || '' } })
          setIsGuest(false)
        } else {
          if (current.current && current.current !== 'guest') window.location.reload()
          setSession(null)
        }
        if (_event === 'PASSWORD_RECOVERY') setRecover(true)
        setSessionLoaded(true)
      })

      return () => subscription.unsubscribe()
    } else {
      setSessionLoaded(true)
    }
  }, [])

  // Carrega os dados quando autenticado ou no modo guest
  useEffect(() => {
    if (session || isGuest) {
      loadAllData()
    }
  }, [identity, recover])

  const loadAllData = async () => {
    setLoadingData(true)
    try {
      if (!isGuest) {
        const { data, error } = await supabase!.auth.mfa.getAuthenticatorAssuranceLevel()
        if (error) throw error
        if (data.nextLevel === 'aal2' && data.currentLevel !== 'aal2') {
          const factors = await supabase!.auth.mfa.listFactors()
          const factor = factors.data?.totp[0]
          if (!factor) throw Error()
          setChallenge(factor.id)
          return
        }
        setVerified(data.currentLevel === 'aal2')
        if (recover) return
      }
      if (isGuest) snapshot.current = localStorage.getItem(key)
      const data = isGuest ? readLocal() : await loadLedger()
      if (!Object.keys(empty).every((k) => Array.isArray(data[k as keyof Ledger]))) throw Error()
      if (current.current === identity) {
        setLedger(data)
        setFailed(false)
        setSelectedReportCardId((id) => (data.cards.some((c) => c.id === id) ? id : 'all'))
        setSelectedFriendsForDivision((ids) =>
          ids.filter((id) => id === 'user' || data.friends.some((f) => f.id === id)),
        )
      }
    } catch {
      if (current.current === identity) setFailed(true)
    } finally {
      if (current.current === identity) setLoadingData(false)
    }
  }
  const mutate = async (next: Ledger, op: string, payload: object, done?: () => void) => {
    if (busy || loadingData || failed) return
    setBusy(true)
    try {
      if (isGuest) {
        if (localStorage.getItem(key) !== snapshot.current) {
          setFailed(true)
          return
        }
        const raw = JSON.stringify(next)
        localStorage.setItem(key, raw)
        snapshot.current = raw
        setLedger(next)
      } else {
        const { error } = await supabase!.rpc(
          ['categories', 'restore', 'edit'].includes(op) ? 'fx_manage' : 'fx_write',
          { op, payload },
        )
        if (error) throw error
        await loadAllData()
      }
      done?.()
      triggerNotification('Alteração registrada.')
    } catch {
      triggerNotification('Não foi possível gravar. Confira o saldo e tente de novo.', 'error')
    } finally {
      setBusy(false)
    }
  }
  const [editing, setEditing] = useState<Purchase | null>(null)
  const manage = (next: Ledger, op: string, info: Record<string, unknown>, done: () => void) => {
    const event = {
      action: op,
      created_at: new Date().toISOString(),
      before_data: info.previous,
      after_data: op === 'edit' ? info.data : { from: info.from, to: info.to },
    }
    return mutate(
      { ...next, history: [...(next.history || []), event] },
      op,
      { ...info, id: crypto.randomUUID() },
      () => {
        if (op === 'categories' && info.from === purchaseCategory) {
          setPurchaseCategory(String(info.to))
          setCustom(null)
        }
        done()
      },
    )
  }
  function cancelEdit() {
    setEditing(null)
    setPurchaseAmount('')
    setPurchaseDesc('')
    setPurchaseInstallments('1')
    setPurchaseIsRecurrent(false)
    setPurchaseDate(today)
    setSelectedFriendsForDivision([])
    setMode('igual')
    setPurchaseCategory('Geral')
    setFirstMonth('')
    setTrackPast(false)
    setInvoice(today.slice(0, 7))
    setPerItem(false)

    setInputs({})
    setCustom(null)
  }
  useEffect(() => {
    if (editing && activeTab !== 'purchases') cancelEdit()
  }, [activeTab, editing])
  function editPurchase(id: string) {
    const p = purchases.find((x) => x.id === id)!
    const items = ledger.installments
      .filter((i) => i.purchase_id === id)
      .sort((a, b) => a.installment_number - b.installment_number)
    const parts = ledger.installment_friends.filter((f) => items.some((i) => i.id === f.installment_id))
    if (
      !items.length ||
      p.ended_on ||
      items.some((i) => i.status === 'paid') ||
      parts.some((f) => paid(f) > 0 || receipts.some((r) => r.share_id === f.id))
    )
      return triggerNotification('Compra encerrada ou com pagamentos protegidos.', 'error')
    if ((purchaseAmount || purchaseDesc) && !confirm('Substituir o rascunho?')) return
    setEditing(p)
    setPurchaseCard(p.card_id)
    setPurchaseAmount(String(p.total_amount))
    setPurchaseDesc(p.description)
    setPurchaseCategory(p.category)
    setPurchaseDate(p.purchase_date)
    setPerItem(false)
    setBatch(false)
    setCustom(null)
    setPurchaseIsRecurrent(isPurchaseRecurrent(p))
    setPurchaseInstallments(String(items.length))
    setFirstMonth(items[0].due_date.slice(0, 7))
    setInvoice(
      items.find((i) => !i.historical)?.due_date.slice(0, 7) ??
        monthlyDate(items[items.length - 1].due_date, 1, 1).slice(0, 7),
    )
    setTrackPast(!items.some((i) => i.historical))
    const amounts: Record<string, number> = {}
    for (const f of parts)
      if (!isPurchaseRecurrent(p) || f.installment_id === items[0].id)
        amounts[f.friend_id] = (amounts[f.friend_id] || 0) + Math.round(f.amount * 100)
    const owner = Math.round(p.total_amount * 100) - Object.values(amounts).reduce((a, b) => a + b, 0)
    if (owner > 0) amounts.user = owner
    setSelectedFriendsForDivision(Object.keys(amounts))
    setMode(Object.keys(amounts).length > 1 ? 'valor' : 'igual')
    setInputs(Object.fromEntries(Object.entries(amounts).map(([id, v]) => [id, String(v / 100)])))
    window.scrollTo(0, 0)
  }
  const exportData = () => {
    if (!confirm('Baixar dados financeiros em JSON sem criptografia? Guarde o arquivo em local seguro.'))
      return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(ledger)], { type: 'application/json' }))
    link.download = 'FaturaX-' + today + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  // Define cartão padrão no formulário ao carregar cartões de forma segura e dinâmica
  useEffect(() => {
    if (cards.length > 0) {
      const exists = cards.some((c) => c.id === purchaseCard)
      if (!exists) {
        setPurchaseCard(cards[0].id)
      }
    } else {
      setPurchaseCard('')
    }
  }, [cards, purchaseCard])

  // LOGIN / CADASTRO COM SUPABASE
  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')

    if (!isSupabaseConfigured) {
      setErrorMessage('O Supabase não está configurado. Use o modo Convidado para testar.')
      return
    }

    if (!authEmail || !authPassword) {
      setErrorMessage('Preencha todos os campos.')
      return
    }

    setAuthLoading(true)
    try {
      if (authMode === 'login') {
        const { error } = await supabase!.auth.signInWithPassword({
          email: authEmail,
          password: authPassword,
        })
        if (error) throw error
        triggerNotification('Login realizado com sucesso!')
      } else {
        const { error } = await supabase!.auth.signUp({
          email: authEmail,
          password: authPassword,
        })
        if (error) throw error
        setSuccessMessage('Cadastro realizado! Confirme o e-mail se necessário.')
        triggerNotification('Cadastro realizado!')
      }
    } catch (err: any) {
      setErrorMessage('Confira seus dados e tente novamente.')
    } finally {
      setAuthPassword('')
      setAuthLoading(false)
    }
  }

  const handleLogout = async () => {
    if (supabase && !isGuest) {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) {
        triggerNotification('Falha ao sair.', 'error')
        return
      }
    }

    window.location.reload()
  }
  // --- MÓDULO DE CARTÕES ---
  const startEditCard = (card: CreditCard) => {
    setEditingCardId(card.id)
    setCardName(card.name)
    setCardLimit(card.limit.toString())
    setCardDueDay(card.due_day.toString())
    setCardClosingDay(card.closing_day.toString())
    setCardColor(card.color)
    setShowAddCardForm(true)
  }

  const clearCardForm = () => {
    setCardName('')
    setCardLimit('')
    setCardDueDay('10')
    setCardClosingDay('3')
    setCardColor('from-neutral-700 to-neutral-950')
    setEditingCardId(null)
    setShowAddCardForm(false)
  }

  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cardName || !cardLimit) return

    const finishCard = () => {
      clearCardForm()
      if (!cards.length && !purchases.length) setActiveTab('home')
    }
    const newCardData = {
      name: cardName.trim(),
      limit: parseFloat(cardLimit),
      due_day: parseInt(cardDueDay),
      closing_day: parseInt(cardClosingDay),
      color: cardColor,
    }

    if (!newCardData.name || newCardData.limit <= 0) return
    if (isGuest) {
      const c = { ...newCardData, id: editingCardId || crypto.randomUUID(), user_id: 'guest' }
      return mutate(
        {
          ...ledger,
          cards: editingCardId ? cards.map((v) => (v.id === editingCardId ? c : v)) : [...cards, c],
        },
        '',
        {},
        finishCard,
      )
    }
    setBusy(true)
    try {
      const q = supabase!.from('cards')
      const { error } = await (
        editingCardId ? q.update(newCardData).eq('id', editingCardId) : q.insert(newCardData)
      )
        .select('id')
        .single()
      if (error) throw error
      await loadAllData()
      finishCard()
    } catch {
      triggerNotification('Falha ao salvar cartão.', 'error')
    } finally {
      setBusy(false)
    }
  }
  const handleDeleteCard = (id: string) => {
    if (purchases.some((p) => p.card_id === id))
      return triggerNotification('Cartão com histórico protegido.', 'error')
    if (confirm('Excluir este cartão?'))
      mutate({ ...ledger, cards: cards.filter((c) => c.id !== id) }, 'card', { id }, () => {
        clearCardForm()
        setSelectedReportCardId('all')
      })
  }
  const bank = (ids: string[], status: 'pending' | 'paid') =>
    mutate(
      {
        ...ledger,
        installments: ledger.installments.map((i) => (ids.includes(i.id) ? { ...i, status } : i)),
      },
      'bank',
      { id: ids[0], ids, status },
    )
  const toggleInstallmentStatus = (id: string, status: string) =>
    bank([id], status === 'pending' ? 'paid' : 'pending')

  const handlePayCardInvoice = async (cardId: string) => {
    const card = cards.find((c) => c.id === cardId)
    if (!card) return

    const cycle = cardActiveBillCycles[cardId]
    if (!cycle) return

    if (
      !confirm(
        `Deseja realmente marcar como paga a fatura de ${['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][cycle.month - 1]}/${cycle.year} deste cartão?`,
      )
    ) {
      return
    }

    // Identificar compras deste cartão
    const cardPurchases = purchases.filter((p) => p.card_id === cardId)
    const cardPurchaseIds = cardPurchases.map((p) => p.id)

    // Filtrar parcelas pendentes deste ciclo
    const targetInstallments = installments.filter((inst) => {
      if (inst.status !== 'pending' || !cardPurchaseIds.includes(inst.purchase_id)) return false
      const parts = inst.due_date.split('-')
      if (parts.length >= 2) {
        const year = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10)
        return month === cycle.month && year === cycle.year
      }
      return false
    })

    const targetInstallmentIds = targetInstallments.map((i) => i.id)

    if (targetInstallmentIds.length === 0) {
      triggerNotification('Nenhuma parcela pendente nesta fatura.', 'error')
      return
    }

    await bank(targetInstallmentIds, 'paid')
  }
  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = friendName.trim()
    if (!name) return
    const done = () => {
      if (!purchases.length) setActiveTab('home')
      setFriendName('')
      setShowAddFriendForm(false)
    }
    if (isGuest)
      return mutate(
        { ...ledger, friends: [...friends, { name, id: crypto.randomUUID(), user_id: 'guest' }] },
        '',
        {},
        done,
      )
    setBusy(true)
    try {
      const { error } = await supabase!.from('friends').insert({ name }).select('id').single()
      if (error) throw error
      await loadAllData()
      done()
    } catch {
      triggerNotification('Falha ao adicionar pessoa.', 'error')
    } finally {
      setBusy(false)
    }
  }
  const handleDeleteFriend = (id: string) => {
    if (ledger.installment_friends.some((f) => f.friend_id === id))
      return triggerNotification('Pessoa com histórico protegido.', 'error')
    if (confirm('Remover esta pessoa?'))
      mutate({ ...ledger, friends: friends.filter((f) => f.id !== id) }, 'friend', { id }, () =>
        setSelectedFriendsForDivision((ids) => ids.filter((i) => i !== id)),
      )
  }
  const [invoice, setInvoice] = useState(today.slice(0, 7))
  const [firstMonth, setFirstMonth] = useState('')
  const [perItem, setPerItem] = useState(false)
  const [trackPast, setTrackPast] = useState(false)
  const [batch, setBatch] = useState(false)
  const [startMode, setStartMode] = useState('single')
  const chosenCard = cards.find((c) => c.id === purchaseCard)
  const count = purchaseIsRecurrent ? 1 : Number(purchaseInstallments)
  const kind = purchaseIsRecurrent ? 2 : count > 1 ? 1 : 0
  const totalCents = () => cents(purchaseAmount) * (perItem ? count : 1)
  const resetCycle = () => {
    setFirstMonth('')
    setTrackPast(startMode === 'past')
  }
  const plan = () => {
    try {
      if (!chosenCard || !/^\d{4}-(0[1-9]|1[0-2])$/.test(invoice))
        throw Error('Selecione o cartão e a fatura.')
      const dates = invoiceDates(
        purchaseDate,
        chosenCard.closing_day,
        chosenCard.due_day,
        firstMonth,
        purchaseIsRecurrent ? 60 : count,
        trackPast ? '' : invoice > today.slice(0, 7) ? today.slice(0, 7) : invoice,
      )
      return schedule(
        totalCents(),
        purchaseIsRecurrent ? 1 : Number(purchaseInstallments),
        purchaseIsRecurrent,
        selectedFriendsForDivision,
        mode,
        inputs,
      ).map((row, i) => ({ ...row, ...dates[i] }))
    } catch (e) {
      return (e as Error).message
    }
  }
  const preview = plan()
  const currentIndex =
    typeof preview === 'string' ? -1 : preview.findIndex((i) => i.due_date.startsWith(invoice))
  const archived = typeof preview === 'string' ? 0 : preview.filter((r) => r.historical).length
  const earlier =
    typeof preview === 'string' ? 0 : preview.filter((r) => r.due_date.slice(0, 7) < invoice).length
  const handleAddPurchase = async (e: React.FormEvent) => {
    e.preventDefault()
    const card = cards.find((c) => c.id === purchaseCard)
    if (custom !== null) return triggerNotification('Confirme ou cancele a nova categoria.', 'error')
    if (!card || typeof preview === 'string')
      return triggerNotification('Confira os campos da compra.', 'error')
    if (selectedFriendsForDivision.some((id) => id !== 'user' && !friends.some((f) => f.id === id)))
      return triggerNotification('Atualize os participantes.', 'error')
    try {
      const items = preview.map((row) => ({
        amount: row.amount,
        due_date: row.due_date,
        historical: row.historical,
        shares: row.parts
          .filter((p) => p.id !== 'user' && p.amount > 0)
          .map((p) => ({ friend_id: p.id, amount: p.amount / 100 })),
      }))
      const purchase = {
        description: purchaseDesc.trim() || 'Compra · ' + card.name,
        total_amount: totalCents() / 100,
        card_id: card.id,
        installments_count: items.length,
        purchase_date: purchaseDate,
        category: purchaseCategory,
        is_recurrent: purchaseIsRecurrent,
      }
      const body = JSON.stringify({ purchase, items })
      if (request.current.body !== body) request.current = { body, id: crypto.randomUUID() }
      const id = editing?.id ?? request.current.id
      const inst = items.map((row, i) => ({
        id: crypto.randomUUID(),
        purchase_id: id,
        installment_number: i + 1,
        amount: row.amount,
        due_date: row.due_date,
        historical: row.historical,
        status: 'pending' as const,
      }))
      const shares = items.flatMap((row, i) =>
        row.shares.map((s) => ({
          ...s,
          id: crypto.randomUUID(),
          installment_id: inst[i].id,
          status: 'pending' as const,
        })),
      )
      const replaced = new Set(ledger.installments.filter((i) => i.purchase_id === id).map((i) => i.id))
      const next = {
        ...ledger,
        purchases: [{ ...purchase, id, user_id: 'guest' }, ...purchases.filter((p) => p.id !== id)],
        installments: [...ledger.installments.filter((i) => !replaced.has(i.id)), ...inst],
        installment_friends: [
          ...ledger.installment_friends.filter((f) => !replaced.has(f.installment_id)),
          ...shares,
        ],
      }
      const done = () => {
        setEditing(null)
        request.current.body = ''
        setMode('igual')
        setInputs({})
        resetCycle()
        setPerItem(false)
        if (!batch) setPurchaseDate(dayKey())
        setPurchaseDesc('')
        setPurchaseAmount('')
        setPurchaseInstallments('1')
        setSelectedFriendsForDivision([])
        setCustom(null)
        setPurchaseCategory('Geral')
        setPurchaseIsRecurrent(false)
        if (!batch) setActiveTab('home')
        else document.getElementById('fxAmount')?.focus()
      }
      const data = { ...purchase, id, items }
      if (editing) {
        if (
          !purchases.includes(editing) ||
          ledger.installments.some((i) => replaced.has(i.id) && i.status === 'paid') ||
          ledger.installment_friends.some(
            (f) =>
              replaced.has(f.installment_id) && (paid(f) > 0 || receipts.some((r) => r.share_id === f.id)),
          )
        )
          return triggerNotification('A compra mudou. Cancele a edição e abra novamente.', 'error')
        if (!confirm('Substituir a compra e recalcular todas as parcelas e cotas conforme a prévia?')) return
        await manage(next, 'edit', { previous: editing, data }, done)
      } else await mutate(next, 'purchase', data, done)
    } catch {
      triggerNotification('Confira os dados e a data da compra.', 'error')
    }
  }
  const remove = (id: string, end: boolean) => {
    const targets = ledger.installments.filter(
      (i) => i.purchase_id === id && (!end || i.due_date.slice(0, 7) > today.slice(0, 7)),
    )
    const protectedItem = (i: (typeof installments)[number]) =>
      i.status === 'paid' ||
      installmentFriends.some(
        (f) => f.installment_id === i.id && (paid(f) > 0 || receipts.some((r) => r.share_id === f.id)),
      )
    if (!end && targets.some(protectedItem))
      return triggerNotification('Compra com histórico protegido.', 'error')
    if (
      !confirm(
        end
          ? 'Encerrar projeções após este mês e preservar pagamentos?'
          : 'Excluir a compra e as parcelas em aberto?',
      )
    )
      return
    const ids = new Set(targets.filter((i) => !protectedItem(i)).map((i) => i.id))
    mutate(
      {
        ...ledger,
        purchases: end
          ? purchases.map((p) => (p.id === id ? { ...p, ended_on: today } : p))
          : purchases.filter((p) => p.id !== id),
        installments: ledger.installments.filter((i) => !ids.has(i.id)),
        installment_friends: ledger.installment_friends.filter((f) => !ids.has(f.installment_id)),
      },
      end ? 'end' : 'remove',
      { id },
    )
  }
  const handleDeletePurchase = (id: string) => remove(id, false)
  const handleDeactivateRecurrence = (id: string) => remove(id, true)
  const toggleFriendPaidStatus = (id: string, _status: string, partial = false) => {
    const share = installmentFriends.find((f) => f.id === id)!
    const previous = paid(share)
    const target = partial
      ? prompt('Total já recebido desta cota em reais. Use zero para desfazer.', String(previous))
      : String(share.status === 'paid' ? 0 : share.amount)
    if (target === null) return
    try {
      const amount = cents(target) / 100
      if (amount > share.amount) throw Error()
      if (amount === previous) return
      const receipt = {
        id: crypto.randomUUID(),
        share_id: id,
        delta: Math.round((amount - previous) * 100) / 100,
        created_at: new Date().toISOString(),
      }
      mutate(
        {
          ...ledger,
          receipts: [...receipts, receipt],
          installment_friends: ledger.installment_friends.map((f) =>
            f.id === id ? { ...f, received: amount, status: amount === f.amount ? 'paid' : 'pending' } : f,
          ),
        },
        'receipt',
        { ...receipt, previous },
      )
    } catch {
      triggerNotification('Valor inválido para esta cota.', 'error')
    }
  }
  // Função para gerar e compartilhar a imagem estilizada do cartão de dívidas de um amigo
  const handleShareCardImage = async (elementId: string, friendName: string) => {
    const element = document.getElementById(elementId)
    if (!element) {
      triggerNotification('Elemento de fatura não encontrado.', 'error')
      return
    }

    try {
      const { default: html2canvas } = await import('html2canvas')
      if (!confirm('Gerar resumo de ' + friendName + ' com valores e período?')) return
      const canvas = await html2canvas(element, {
        backgroundColor: '#0a0a0a',
        scale: 2,
        useCORS: true,
        logging: false,

        ignoreElements: (el) => el.tagName === 'BUTTON',
      })

      canvas.toBlob(async (blob) => {
        if (!blob) {
          triggerNotification('Não foi possível gerar a imagem da fatura.', 'error')
          return
        }

        const fileName = `FaturaX.png`
        const file = new File([blob], fileName, { type: 'image/png' })

        if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              title: 'Sua Fatura no FaturaX',
              text: `Fala ${friendName}, segue o resumo da sua parte na fatura!`,
            })
          } catch (shareError: any) {
            if (shareError.name !== 'AbortError') {
              console.error('Erro ao compartilhar fatura:', shareError)

              triggerNotification('Não foi possível compartilhar.', 'error')
            }
          }
        } else {
          // Fallback para download (desktop ou sem suporte Web Share de arquivos)

          if (!confirm('Baixar o comprovante neste aparelho?')) return
          const link = document.createElement('a')
          link.download = fileName
          link.href = canvas.toDataURL('image/png')
          link.click()
          triggerNotification('Imagem baixada! Encaminhe para o seu amigo.')
        }
      }, 'image/png')
    } catch (error: any) {
      console.error('Erro ao capturar imagem da fatura:', error)
      triggerNotification('Erro ao processar imagem para compartilhamento.', 'error')
    }
  }

  // --- COMPUTAÇÕES ANALÍTICAS (DASHBOARD & RELATÓRIOS) ---

  // Retorna as compras com seus respectivos cartões
  const purchasesWithDetails = useMemo(() => {
    return purchases.map((p) => {
      const card = cards.find((c) => c.id === p.card_id)
      const isRecurrent = isPurchaseRecurrent(p)
      const cleanDesc = cleanPurchaseDescription(p.description) + (p.ended_on ? ' (encerrada)' : '')
      return {
        ...p,
        description: cleanDesc,
        cardName: card ? card.name : 'Cartão Excluído',
        cardColor: card ? card.color : 'from-gray-600 to-gray-800',
        isRecurrent,
      }
    })
  }, [purchases, cards])

  // Retorna para cada cardId o mês e ano da fatura pendente mais antiga
  const cardActiveBillCycles = useMemo(() => {
    const cycles: { [cardId: string]: { month: number; year: number } } = {}

    cards.forEach((card) => {
      // Filtra parcelas pendentes de compras deste cartão
      const cardPurchases = purchases.filter((p) => p.card_id === card.id)
      const cardPurchaseIds = cardPurchases.map((p) => p.id)
      const cardPendingInstallments = installments.filter(
        (inst) => inst.status === 'pending' && cardPurchaseIds.includes(inst.purchase_id),
      )

      if (cardPendingInstallments.length > 0) {
        // Encontra a com data de vencimento mais antiga
        let oldestInst = cardPendingInstallments[0]
        cardPendingInstallments.forEach((inst) => {
          if (new Date(inst.due_date).getTime() < new Date(oldestInst.due_date).getTime()) {
            oldestInst = inst
          }
        })

        const parts = oldestInst.due_date.split('-')
        cycles[card.id] = {
          month: parseInt(parts[1], 10),
          year: parseInt(parts[0], 10),
        }
      } else {
        cycles[card.id] = { month: now.getMonth() + 1, year: now.getFullYear() }
      }
    })

    return cycles
  }, [cards, purchases, installments, today])

  // Resumo de gastos por pessoa para o cartão selecionado no ciclo ativo aberto
  const cardPersonGastos = useMemo(() => {
    if (!selectedCardId) return []

    const cycle = cardActiveBillCycles[selectedCardId] || {
      month: now.getMonth() + 1,
      year: now.getFullYear(),
    }
    const targetMonth = cycle.month
    const targetYear = cycle.year

    // Filtra compras deste cartão
    const cardPurchases = purchases.filter((p) => p.card_id === selectedCardId)
    const cardPurchaseIds = cardPurchases.map((p) => p.id)

    // Parcelas deste cartão no ciclo alvo
    const cardMonthInstallments = installments.filter((inst) => {
      if (!cardPurchaseIds.includes(inst.purchase_id)) return false
      const parts = inst.due_date.split('-')
      if (parts.length >= 2) {
        const year = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10)
        return month === targetMonth && year === targetYear
      }
      return false
    })

    const personMap = new Map<string, number>()
    for (const inst of cardMonthInstallments) {
      let owner = Math.round(inst.amount * 100)
      for (const f of installmentFriends.filter((f) => f.installment_id === inst.id)) {
        const value = Math.round(f.amount * 100)
        owner -= value
        personMap.set(f.friend_id, (personMap.get(f.friend_id) || 0) + value)
      }
      if (owner > 0) personMap.set('user', (personMap.get('user') || 0) + owner)
    }
    return Array.from(personMap, ([id, value]) => ({
      id,
      name: id === 'user' ? 'Você' : friends.find((f) => f.id === id)?.name || 'Pessoa',
      amount: value / 100,
    }))
  }, [selectedCardId, purchases, installments, installmentFriends, friends, cardActiveBillCycles])

  // Histórico de parcelas da fatura do mês ativo para o cartão selecionado
  const cardDetailedPurchases = useMemo(() => {
    if (!selectedCardId) return []

    const cycle = cardActiveBillCycles[selectedCardId] || {
      month: now.getMonth() + 1,
      year: now.getFullYear(),
    }
    const targetMonth = cycle.month
    const targetYear = cycle.year

    const cardPurchases = purchases.filter((p) => p.card_id === selectedCardId)
    const cardPurchaseIds = cardPurchases.map((p) => p.id)

    // Parcelas deste cartão no ciclo alvo
    const cardMonthInstallments = installments.filter((inst) => {
      if (!cardPurchaseIds.includes(inst.purchase_id)) return false
      const parts = inst.due_date.split('-')
      if (parts.length >= 2) {
        const year = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10)
        return month === targetMonth && year === targetYear
      }
      return false
    })

    return cardMonthInstallments
      .map((inst) => {
        const purchase = purchases.find((p) => p.id === inst.purchase_id)
        if (!purchase) return null

        const friendsAssigned = installmentFriends.filter((ifriend) => ifriend.installment_id === inst.id)

        let ownerNames = 'Você'
        if (friendsAssigned.length > 0) {
          const friendNames = friendsAssigned
            .map((fa) => friends.find((f) => f.id === fa.friend_id)?.name || 'Amigo')
            .join(', ')
          ownerNames = `Dividido com ${friendNames}`
        }

        const isRecurrent = isPurchaseRecurrent(purchase)
        const cleanDesc = cleanPurchaseDescription(purchase.description)

        return {
          id: inst.id,
          purchaseId: purchase.id,
          description: cleanDesc,
          purchaseDate: purchase.purchase_date,
          installmentNumber: inst.installment_number,
          totalInstallments: purchase.installments_count,
          amount: inst.amount,
          owners: ownerNames,
          category: purchase.category,
          isRecurrent,
        }
      })
      .filter(Boolean)
  }, [selectedCardId, purchases, installments, installmentFriends, friends, cardActiveBillCycles])

  // Parcelas do mês e ano selecionados
  const selectedMonthInstallments = useMemo(() => {
    return installments.filter((inst) => {
      const parts = inst.due_date.split('-')
      if (parts.length >= 2) {
        const year = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10)
        const matchesMonth = month === selectedMonth && year === selectedYear
        if (!matchesMonth) return false

        if (selectedReportCardId && selectedReportCardId !== 'all') {
          const purchase = purchases.find((p) => p.id === inst.purchase_id)
          return purchase?.card_id === selectedReportCardId
        }
        return true
      }
      return false
    })
  }, [installments, selectedMonth, selectedYear, selectedReportCardId, purchases])

  // Limite estimado do cartão selecionado no mês escolhido
  const estimatedReportCardLimit = useMemo(() => {
    if (!selectedReportCardId || selectedReportCardId === 'all') return null
    const card = cards.find((c) => c.id === selectedReportCardId)
    if (!card) return null

    const futurePendingTotal = installments
      .filter((inst) => {
        if (inst.status !== 'pending') return false
        const purchase = purchases.find((p) => p.id === inst.purchase_id)
        if (purchase?.card_id !== card.id) return false

        const parts = inst.due_date.split('-')
        if (parts.length >= 2) {
          const year = parseInt(parts[0], 10)
          const month = parseInt(parts[1], 10)
          return isPurchaseRecurrent(purchase)
            ? year === selectedYear && month === selectedMonth
            : year > selectedYear || (year === selectedYear && month >= selectedMonth)
        }
        return false
      })
      .reduce((sum, inst) => sum + inst.amount, 0)

    return Math.max(0, card.limit - futurePendingTotal)
  }, [cards, selectedReportCardId, installments, purchases, selectedMonth, selectedYear])

  // Detalhes completos das parcelas do mês atual (Incluindo descrição da compra, cartão, etc.)
  const enrichedMonthInstallments = useMemo(() => {
    return selectedMonthInstallments.map((inst) => {
      const purchase = purchases.find((p) => p.id === inst.purchase_id)
      const card = purchase ? cards.find((c) => c.id === purchase.card_id) : null
      const friendsAssigned = installmentFriends.filter((ifriend) => ifriend.installment_id === inst.id)

      // Calcula a fatia do dono (total da parcela menos a soma do que os amigos devem)
      const friendsTotal = friendsAssigned.reduce((acc, curr) => acc + curr.amount, 0)
      const ownerShare = Math.max(0, inst.amount - friendsTotal)

      const isRecurrent = purchase ? isPurchaseRecurrent(purchase) : false
      const purchaseDesc = purchase ? cleanPurchaseDescription(purchase.description) : 'Compra Excluída'

      return {
        ...inst,
        purchaseDesc,
        category: purchase ? purchase.category : 'Outros',
        totalInstallments: purchase ? purchase.installments_count : 1,
        cardName: card ? card.name : 'Desconhecido',
        cardColor: card ? card.color : 'from-gray-700 to-gray-900',
        cardId: card ? card.id : '',
        friendsAssigned,
        ownerShare,
        friendsTotal,
        isRecurrent,
      }
    })
  }, [selectedMonthInstallments, purchases, cards, installmentFriends])

  // Rateio consolidado de quanto cada pessoa (amigos e Você) representa no mês/cartão selecionado
  const reportsPersonShares = useMemo(() => {
    const shares: { id: string; name: string; amount: number; isOwner: boolean }[] = []

    // Amigos
    friends.forEach((f) => {
      const totalFriend = enrichedMonthInstallments.reduce((acc, inst) => {
        const assigned = inst.friendsAssigned.find((fa) => fa.friend_id === f.id)
        return acc + (assigned ? assigned.amount : 0)
      }, 0)
      if (totalFriend > 0) {
        shares.push({ id: f.id, name: f.name, amount: totalFriend, isOwner: false })
      }
    })

    // Você
    const totalOwner = enrichedMonthInstallments.reduce((acc, inst) => acc + inst.ownerShare, 0)
    if (totalOwner > 0) {
      shares.push({ id: 'user', name: 'Você', amount: totalOwner, isOwner: true })
    }

    return shares
  }, [friends, enrichedMonthInstallments])

  // Total acumulado de gastos na fatura do mês (Soma das parcelas que vencem neste mês)
  const totalFaturasMese = useMemo(() => {
    return enrichedMonthInstallments.reduce((acc, curr) => acc + curr.amount, 0)
  }, [enrichedMonthInstallments])

  // O quanto você (dono) deve pagar sozinho na fatura deste mês
  const ownerShareTotal = useMemo(() => {
    return enrichedMonthInstallments.reduce((acc, curr) => acc + curr.ownerShare, 0)
  }, [enrichedMonthInstallments])

  // O quanto você tem a receber de amigos neste mês
  const friendsShareTotal = useMemo(() => {
    return enrichedMonthInstallments.reduce((acc, curr) => acc + curr.friendsTotal, 0)
  }, [enrichedMonthInstallments])

  // O quanto já foi recebido/pago pelos amigos neste mês
  const friendsReceivedTotal = useMemo(() => {
    return enrichedMonthInstallments.reduce((acc, inst) => {
      const paidFriends = inst.friendsAssigned.reduce((a, f) => a + paid(f), 0)
      return acc + paidFriends
    }, 0)
  }, [enrichedMonthInstallments])

  // Gastos consolidados por categoria para o gráfico/métrica do mês
  const categoryStats = useMemo(() => {
    const stats: { [key: string]: number } = Object.create(null)
    enrichedMonthInstallments.forEach((inst) => {
      const cat = inst.category || 'Geral'
      stats[cat] = (stats[cat] || 0) + inst.amount
    })
    return Object.entries(stats).map(([name, value]) => ({ name, value }))
  }, [enrichedMonthInstallments])

  // Gastos a receber detalhados por amigo no mês selecionado
  const friendsDebtsForMonth = useMemo(() => {
    const debts: { [friendId: string]: { name: string; toReceive: number; received: number } } = {}

    // Inicializa amigos
    friends.forEach((f) => {
      debts[f.id] = { name: f.name, toReceive: 0, received: 0 }
    })

    enrichedMonthInstallments.forEach((inst) => {
      inst.friendsAssigned.forEach((fAssigned) => {
        if (debts[fAssigned.friend_id]) {
          debts[fAssigned.friend_id].toReceive += fAssigned.amount

          debts[fAssigned.friend_id].received += paid(fAssigned)
        }
      })
    })

    return Object.entries(debts)
      .map(([id, info]) => ({ id, ...info }))
      .filter((item) => item.toReceive > 0)
  }, [enrichedMonthInstallments, friends])

  // Limite total vs limite usado
  const committed = useMemo(() => {
    const recurring = new Set(purchases.filter(isPurchaseRecurrent).map((p) => p.id))
    return installments.filter(
      (i) =>
        i.status === 'pending' &&
        (!recurring.has(i.purchase_id) || i.due_date.slice(0, 7) <= today.slice(0, 7)),
    )
  }, [purchases, installments, today])
  const limitStats = useMemo(() => {
    const totalLimit = cards.reduce((acc, curr) => acc + curr.limit, 0)

    // Limite usado é a soma de todas as parcelas pendentes futuras
    const pendingInstallmentsTotal = committed
      .filter((i) => i.status === 'pending')
      .reduce((acc, curr) => acc + curr.amount, 0)

    const availableLimit = Math.max(0, totalLimit - pendingInstallmentsTotal)
    const usedPercentage = totalLimit > 0 ? (pendingInstallmentsTotal / totalLimit) * 100 : 0

    return {
      total: totalLimit,
      used: pendingInstallmentsTotal,
      available: availableLimit,
      percentage: Math.min(100, usedPercentage),
    }
  }, [cards, committed])

  const upcomingBills = useMemo(() => {
    const limit = new Date(today + 'T12:00:00')
    limit.setDate(limit.getDate() + 15)
    return installments
      .filter((i) => i.status === 'pending' && i.due_date >= today && i.due_date <= dayKey(limit))
      .map((inst) => {
        const purchase = purchases.find((p) => p.id === inst.purchase_id)
        const card = purchase ? cards.find((c) => c.id === purchase.card_id) : null
        const isRecurrent = purchase ? isPurchaseRecurrent(purchase) : false
        const desc = purchase ? cleanPurchaseDescription(purchase.description) : 'Compra'
        return {
          ...inst,
          desc,
          cardName: card ? card.name : 'Cartão',
          cardColor: card ? card.color : 'from-gray-700 to-gray-900',
          isRecurrent,
        }
      })
      .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
  }, [installments, purchases, cards, today])

  const hasFutureInstallments = (id: string) =>
    !purchases.find((p) => p.id === id)?.ended_on &&
    installments.some(
      (i) => i.purchase_id === id && i.status === 'pending' && i.due_date.slice(0, 7) > today.slice(0, 7),
    )
  const [masked, setMasked] = useState(false)
  const display = (v: number) => (masked ? '••••' : money(Math.round(v * 100)))
  const remaining = Math.max(0, friendsShareTotal - friendsReceivedTotal)
  const featured =
    enrichedMonthInstallments.find((r) => r.status === 'pending') ?? enrichedMonthInstallments[0]
  const period = new Date(selectedYear, selectedMonth - 1, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  })
  const years = Array.from(
    new Set([now.getFullYear(), ...installments.map((i) => Number(i.due_date.slice(0, 4))), selectedYear]),
  ).sort()
  // RENDERIZAÇÃO DE TELAS

  // 0. CARREGAMENTO INICIAL DA SESSÃO
  if (!sessionLoaded) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center">
          <div className="w-10 h-10 border-4 border-accent/20 border-t-accent rounded-full animate-spin mb-4"></div>
          <p className="text-textMuted text-xs font-semibold uppercase tracking-wider">
            A carregar aplicação...
          </p>
        </div>
      </div>
    )
  }

  if (challenge)
    return (
      <main className="mx-auto max-w-md p-6">
        <SecondFactor
          challenge={challenge}
          done={() => {
            setChallenge('')
            loadAllData()
          }}
        />
        <button onClick={handleLogout}>Sair</button>
      </main>
    )
  if (recover && session && !loadingData && !failed)
    return (
      <Access
        recovery
        title="Crie uma nova senha"
        hint="Use pelo menos 10 caracteres e escolha uma senha diferente da anterior."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (authPassword.length < 10) return setErrorMessage('Use pelo menos 10 caracteres.')
            if (authPassword !== repeat) return setErrorMessage('As senhas não coincidem.')
            setAuthLoading(true)
            setErrorMessage('')
            try {
              const { error } = await supabase!.auth.updateUser({ password: authPassword })
              if (error)
                return setErrorMessage('Não foi possível salvar. Confira a senha ou solicite outro link.')
              setAuthPassword('')
              setRepeat('')
              setRecover(false)
              triggerNotification('Senha atualizada.')
            } finally {
              setAuthLoading(false)
            }
          }}
        >
          <Password fresh label="Nova senha" value={authPassword} change={setAuthPassword} />
          <Password fresh label="Confirme a nova senha" value={repeat} change={setRepeat} />
          {errorMessage && <p role="alert">{errorMessage}</p>}
          <button type="submit" className="primary" disabled={authLoading}>
            {authLoading ? 'Salvando…' : 'Salvar nova senha'}
          </button>
        </form>
        <button className="secondary" disabled={authLoading} onClick={handleLogout}>
          Voltar ao login
        </button>
      </Access>
    )
  if (!session && !isGuest) {
    const login = authMode === 'login'
    return (
      <Access
        recovery={forgot}
        title={
          !isSupabaseConfigured
            ? 'Demonstração'
            : forgot
              ? 'Recuperar senha'
              : login
                ? 'Entrar'
                : 'Criar conta'
        }
        hint={forgot ? 'Enviaremos um link para o e-mail da sua conta.' : undefined}
      >
        {isSupabaseConfigured && (
          <>
            <form
              onSubmit={async (e) => {
                if (!forgot) return handleAuth(e)
                e.preventDefault()
                setAuthLoading(true)
                setErrorMessage('')
                setSuccessMessage('')
                try {
                  const { error } = await supabase!.auth.resetPasswordForEmail(authEmail, {
                    redirectTo: location.origin,
                  })
                  if (error) setErrorMessage('Não foi possível enviar. Tente novamente em alguns minutos.')
                  else setSuccessMessage('Confira o e-mail de recuperação, inclusive a pasta de spam.')
                } finally {
                  setAuthLoading(false)
                }
              }}
            >
              <label>
                E-mail
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="voce@exemplo.com"
                />
              </label>
              {!forgot && (
                <Password label="Senha" fresh={!login} value={authPassword} change={setAuthPassword} />
              )}
              {login && !forgot && (
                <button
                  type="button"
                  className="forgot"
                  disabled={authLoading}
                  onClick={() => {
                    setForgot(true)
                    setAuthPassword('')
                    setErrorMessage('')
                    setSuccessMessage('')
                  }}
                >
                  Esqueci a senha
                </button>
              )}
              {errorMessage && <p role="alert">{errorMessage}</p>}
              {successMessage && <p role="status">{successMessage}</p>}
              <button type="submit" className="primary" disabled={authLoading}>
                {authLoading ? 'Aguarde…' : forgot ? 'Enviar link' : login ? 'Entrar' : 'Criar conta'}
              </button>
            </form>
            <button
              className="secondary"
              disabled={authLoading}
              onClick={() => {
                setAuthMode(forgot || !login ? 'login' : 'register')
                setForgot(false)
                setAuthPassword('')
                setErrorMessage('')
                setSuccessMessage('')
              }}
            >
              {forgot
                ? 'Voltar ao login'
                : login
                  ? 'Não tem conta? Cadastre-se'
                  : 'Já possui conta? Faça Login'}
            </button>
          </>
        )}
        {!forgot && login && (
          <button
            className="demo"
            disabled={authLoading}
            onClick={() => {
              setAuthPassword('')
              setIsGuest(true)
            }}
          >
            Entrar em Modo Offline (Demonstração)
          </button>
        )}
      </Access>
    )
  }
  if (loadingData)
    return (
      <p role="status" className="p-8">
        Carregando dados…
      </p>
    )
  if (failed)
    return (
      <main className="p-10" role="alert">
        Dados indisponíveis. Nenhum saldo foi calculado. Confira a conexão e a versão do banco.{' '}
        <button onClick={loadAllData}>Tentar novamente</button> <button onClick={handleLogout}>Sair</button>
      </main>
    )
  // --- APP PRINCIPAL ---
  return (
    <div className="min-h-screen bg-background text-slate-100 font-sans">
      <div className="fx-shell">
        {/* Banner de Modo Convidado */}
        {isGuest && (
          <div className="bg-gradient-to-r from-yellow-600/30 to-amber-700/20 border-b border-yellow-500/20 py-1.5 px-4 text-center text-[11px] text-yellow-300 font-medium tracking-wide flex justify-center items-center gap-1">
            <Smartphone className="w-3.5 h-3.5" />
            <span>Modo Offline: Dados salvos localmente neste navegador.</span>
          </div>
        )}

        {/* TOP BAR */}
        <header className="px-6 py-4 flex items-center justify-between border-b border-border bg-card/40 sticky top-0 z-40">
          <div className="brand flex items-center gap-2">
            <svg width="30" height="28" viewBox="0 0 36 32" fill="#e6c892" aria-hidden="true">
              <path d="M1 4h22l-4 6H1zm0 10h15l-4 6H1zm24-10h8l-8 12 8 12h-8l-4-6-4 6H9z" />
            </svg>
            <span className="font-extrabold text-lg tracking-tight text-white">
              Fatura<span className="text-accent">X</span>
            </span>
            {loadingData && (
              <span className="w-3.5 h-3.5 border-2 border-accent/30 border-t-accent rounded-full animate-spin ml-1.5" />
            )}
          </div>
          <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md md:max-w-3xl lg:max-w-6xl bottom-nav-blur h-20 px-4 flex items-center justify-around z-40">
            <button
              aria-current={activeTab === 'home' ? 'page' : undefined}
              onClick={() => setActiveTab('home')}
              className={`flex flex-col items-center gap-1 py-2 px-3 rounded-xl transition-all ${
                activeTab === 'home' ? 'text-accent' : 'text-textMuted hover:text-slate-200'
              }`}
            >
              <Home className="w-5.5 h-5.5 stroke-[2]" />
              <span className="text-[11px] font-bold">Início</span>
            </button>

            <button
              aria-current={activeTab === 'cards' ? 'page' : undefined}
              onClick={() => setActiveTab('cards')}
              className={`flex flex-col items-center gap-1 py-2 px-3 rounded-xl transition-all ${
                activeTab === 'cards' ? 'text-accent' : 'text-textMuted hover:text-slate-200'
              }`}
            >
              <CardIcon className="w-5.5 h-5.5 stroke-[2]" />
              <span className="text-[11px] font-bold">Cartões</span>
            </button>

            {/* Botão de Adição Rápida centralizado */}
            <button
              aria-current={activeTab === 'purchases' ? 'page' : undefined}
              onClick={() => setActiveTab('purchases')}
              className={`flex flex-col items-center justify-center w-12 h-12 rounded-full bg-gradient-to-tr from-accent to-indigo-700 text-white shadow-lg shadow-accent/20 hover:scale-105 transition-all -translate-y-2 border border-white/10`}
              title="Lançar Nova Compra"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
              <span>Nova compra</span>
            </button>

            <button
              aria-current={activeTab === 'friends' ? 'page' : undefined}
              onClick={() => setActiveTab('friends')}
              className={`flex flex-col items-center gap-1 py-2 px-3 rounded-xl transition-all ${
                activeTab === 'friends' ? 'text-accent' : 'text-textMuted hover:text-slate-200'
              }`}
            >
              <Users className="w-5.5 h-5.5 stroke-[2]" />
              <span className="text-[11px] font-bold">Amigos</span>
            </button>

            <button
              aria-current={activeTab === 'reports' ? 'page' : undefined}
              onClick={() => setActiveTab('reports')}
              className={`flex flex-col items-center gap-1 py-2 px-3 rounded-xl transition-all ${
                activeTab === 'reports' ? 'text-accent' : 'text-textMuted hover:text-slate-200'
              }`}
            >
              <FileText className="w-5.5 h-5.5 stroke-[2]" />
              <span className="text-[11px] font-bold">Relatórios</span>
            </button>
          </nav>{' '}
          <div className="flex items-center gap-3">
            <Tools ledger={ledger} guest={isGuest} defaults={defaults} manage={manage} />{' '}
            <button onClick={exportData} className="text-xs">
              Exportar
            </button>
            <span className="account-name max-w-24 truncate text-[11px] bg-zinc-800 text-zinc-300 px-2.5 py-1 rounded-full border border-border flex items-center gap-1 font-medium">
              <UserIcon className="w-3 h-3 text-accent" />
              {isGuest ? 'Convidado' : session?.user.email?.split('@')[0]}
            </span>
            <button
              onClick={handleLogout}
              className="p-2 hover:bg-zinc-800 rounded-full transition-all text-textMuted hover:text-danger"
              title="Sair"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* NOTIFICAÇÃO TOAST */}
        {notification && (
          <div
            role="status"
            className={`fixed top-16 left-1/2 -translate-x-1/2 pointer-events-none z-50 px-4 py-2.5 rounded-full text-xs font-semibold shadow-premium-sm border transition-all flex items-center gap-2 ${
              notification.type === 'success'
                ? 'bg-success/15 border-success/30 text-success'
                : 'bg-danger/15 border-danger/30 text-danger'
            }`}
          >
            {notification.type === 'success' ? (
              <Check className="w-4.5 h-4.5" />
            ) : (
              <AlertCircle className="w-4.5 h-4.5" />
            )}
            <span>{notification.text}</span>
          </div>
        )}

        {/* PÁGINAS (CONTEÚDO DINÂMICO BASEADO NA ABA ATIVA) */}

        <main className="flex-1 p-6" aria-busy={busy || loadingData}>
          <fieldset disabled={busy || loadingData} className="min-w-0">
            {activeTab === 'home' && !loadingData && !purchases.length && (
              <FirstInvoice
                card={!!cards.length}
                people={friends.length}
                onCard={() => {
                  setShowAddCardForm(true)
                  setActiveTab('cards')
                }}
                onPerson={() => {
                  setShowAddFriendForm(true)
                  setActiveTab('friends')
                }}
                onPurchase={(multiple) => {
                  setStartMode(multiple ? 'batch' : 'single')
                  setBatch(multiple)
                  setTrackPast(false)
                  setActiveTab('purchases')
                }}
              />
            )}
            {((activeTab === 'home' && purchases.length > 0) || activeTab === 'reports') && (
              <div className="flex flex-wrap gap-3 mb-4">
                <select
                  aria-label="Cartão"
                  className="bg-card p-2 rounded-lg max-w-full"
                  value={selectedReportCardId}
                  onChange={(e) => setSelectedReportCardId(e.target.value)}
                >
                  <option value="all">Todos os cartões</option>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Mês"
                  className="bg-card p-2 rounded-lg"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {new Date(2000, i, 1).toLocaleDateString('pt-BR', { month: 'long' })}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Ano"
                  className="bg-card p-2 rounded-lg"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                >
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </div>
            )}

            {/* ================= ABA: INÍCIO (DASHBOARD) ================= */}
            {activeTab === 'home' && purchases.length > 0 && (
              <div className="space-y-6 animate-slide-up responsive">
                <div className="fxdash" key={period + selectedReportCardId}>
                  <section>
                    <h2 className="sr-only">Painel Financeiro</h2>
                    <div className="flex justify-between items-center">
                      <span>Total das faturas</span>
                      <button
                        aria-label={masked ? 'Mostrar valores' : 'Ocultar valores'}
                        onClick={() => setMasked(!masked)}
                      >
                        {masked ? <EyeOff /> : <Eye />}
                      </button>
                    </div>
                    <strong className="text-4xl tracking-tight">{display(totalFaturasMese)}</strong>
                    <div className="flex gap-1 my-4 h-1" aria-hidden="true">
                      {[ownerShareTotal, friendsReceivedTotal, remaining].map((v, i) => (
                        <span key={i} style={{ flex: v, background: ['#e6c892', '#929193', '#49494c'][i] }} />
                      ))}
                    </div>
                    <div className="fxstats">
                      {['Sua parte', 'Recebido', 'A receber'].map((name, i) => (
                        <div key={name}>
                          <small>{name}</small>
                          <b>{display([ownerShareTotal, friendsReceivedTotal, remaining][i])}</b>
                        </div>
                      ))}
                    </div>
                    {!cards.length ? (
                      <button
                        className="fxmetal"
                        onClick={() => {
                          setShowAddCardForm(true)
                          setActiveTab('cards')
                        }}
                      >
                        Cadastrar primeiro cartão <Plus />
                      </button>
                    ) : (
                      featured && (
                        <button
                          className="fxmetal"
                          onClick={() => {
                            setSelectedReportCardId(featured.cardId)
                            setActiveTab('reports')
                          }}
                        >
                          <span className="flex justify-between">
                            {featured.cardName}
                            <Nfc />
                          </span>
                          <i />
                          <span>
                            <span className="block text-xs">
                              Fatura de {period} · vence dia {featured.due_date.slice(-2)}
                            </span>
                            <b className="text-2xl">
                              {display(
                                enrichedMonthInstallments
                                  .filter((r) => r.cardId === featured.cardId)
                                  .reduce((n, r) => n + r.amount, 0),
                              )}
                            </b>
                          </span>
                        </button>
                      )
                    )}
                  </section>
                  <section>
                    <h3>Reembolsos</h3>
                    {!friendsDebtsForMonth.length && <small>Sem rateios neste período.</small>}
                    {friendsDebtsForMonth.map((f) => (
                      <button
                        key={f.id}
                        className="fxrow"
                        onClick={() => {
                          setExpandedFriendId(f.id)
                          setActiveTab('friends')
                        }}
                      >
                        <span>
                          {f.name}
                          <small>
                            {Math.round((f.toReceive - f.received) * 100) > 0 ? 'A receber' : 'Recebido'}
                          </small>
                        </span>
                        <b>
                          {display(
                            Math.round((f.toReceive - f.received) * 100) > 0
                              ? f.toReceive - f.received
                              : f.received,
                          )}
                        </b>
                      </button>
                    ))}
                    <h3 className="mt-6">Compras da fatura</h3>
                    {!enrichedMonthInstallments.length && <small>Nenhum lançamento neste período.</small>}
                    {enrichedMonthInstallments.slice(0, 5).map((r) => (
                      <button key={r.id} className="fxrow" onClick={() => setActiveTab('reports')}>
                        <span>
                          {r.purchaseDesc}
                          <small>
                            {r.cardName} ·{' '}
                            {r.isRecurrent ? 'Assinatura' : r.installment_number + '/' + r.totalInstallments}
                          </small>
                        </span>
                        <b>{display(r.amount)}</b>
                      </button>
                    ))}
                  </section>
                </div>
                {!masked && (
                  <>
                    {' '}
                    {/* MÉTROCA DE LIMITE GERAL */}
                    <div className="bg-card border border-border rounded-2xl p-4">
                      <div className="flex justify-between items-center mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <CardIcon className="w-4 h-4 text-textMuted" />
                          <span className="text-xs text-textMuted font-medium">
                            Limite de Crédito Consolidado
                          </span>
                        </div>
                        <span className="text-xs font-bold text-white">
                          {limitStats.percentage.toFixed(0)}% Utilizado
                        </span>
                      </div>
                      <div className="w-full bg-zinc-900 rounded-full h-2 overflow-hidden mb-3">
                        <div
                          className="bg-gradient-to-r from-accent to-amber-200 h-full transition-all duration-500"
                          style={{ width: `${limitStats.percentage}%` }}
                        ></div>
                      </div>
                      <div className="flex justify-between text-xs">
                        <div>
                          <span className="text-textMuted block text-[11px] uppercase">Disponível</span>
                          <span className="font-semibold text-emerald-400">
                            R$ {limitStats.available.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-textMuted block text-[11px] uppercase">Total</span>
                          <span className="font-semibold text-zinc-400">
                            R$ {limitStats.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    </div>
                    {/* GRÁFICO SIMPLES POR CATEGORIA */}
                    <div className="bg-card border border-border rounded-2xl p-4">
                      <h4 className="text-xs font-semibold text-white uppercase tracking-wider mb-3">
                        Gastos por Categoria ({period})
                      </h4>

                      {categoryStats.length === 0 ? (
                        <p className="text-xs text-textMuted text-center py-4">
                          Nenhuma compra parcelada neste mês.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {categoryStats.map((stat) => {
                            const percentage =
                              totalFaturasMese > 0 ? (stat.value / totalFaturasMese) * 100 : 0
                            return (
                              <div key={stat.name} className="space-y-1">
                                <div className="flex justify-between text-xs">
                                  <span className="text-slate-300 font-medium">
                                    {ledger.categories?.find((c) => c.name === stat.name)?.icon} {stat.name}
                                  </span>
                                  <span className="text-white font-bold">
                                    R$ {stat.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                  </span>
                                </div>
                                <div className="w-full bg-zinc-900 rounded-full h-1">
                                  <div
                                    className="bg-accent h-1 rounded-full"
                                    style={{
                                      backgroundColor: ledger.categories?.find((c) => c.name === stat.name)
                                        ?.color,
                                      width: `${percentage}%`,
                                    }}
                                  ></div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                    {/* PRÓXIMOS VENCIMENTOS */}
                    <div className="space-y-3">
                      <h4 className="text-xs font-semibold text-white uppercase tracking-wider">
                        Próximos Vencimentos (15 dias)
                      </h4>
                      <button className="text-sm text-accent" onClick={() => remind(installments, today)}>
                        Exportar até 12 lembretes para o calendário
                      </button>

                      {upcomingBills.length === 0 ? (
                        <p className="text-xs text-textMuted text-center py-6 bg-card/30 border border-dashed border-border rounded-2xl">
                          Nenhuma parcela pendente nos próximos 15 dias.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {upcomingBills.map((bill) => (
                            <div
                              key={bill.id}
                              className="bg-card border border-border hover:border-border/80 p-3.5 rounded-xl flex items-center justify-between card-hover-effect"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-2.5 h-10 rounded bg-danger"></div>
                                <div>
                                  <span className="text-xs font-bold text-white block">{bill.desc}</span>
                                  <span className="text-[11px] text-textMuted flex items-center gap-1">
                                    <span
                                      className={`w-2 h-2 rounded-full bg-gradient-to-r ${bill.cardColor}`}
                                    ></span>
                                    {bill.cardName} •{' '}
                                    {bill.isRecurrent ? 'Recorrente' : `Parc. ${bill.installment_number}`}
                                  </span>
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="text-xs font-extrabold text-white block">
                                  R$ {bill.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                                <span className="text-[11px] text-danger font-semibold bg-danger/10 px-1.5 py-0.5 rounded uppercase">
                                  Vence{' '}
                                  {new Date(bill.due_date + 'T12:00:00').toLocaleDateString('pt-BR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                  })}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}{' '}
              </div>
            )}

            {/* ================= ABA: CARTÕES ================= */}
            {activeTab === 'cards' && (
              <div className="space-y-6 animate-slide-up ">
                {selectedCardId ? (
                  // ================= TELA DE DETALHAMENTO DO CARTÃO =================
                  (() => {
                    const card = cards.find((c) => c.id === selectedCardId)
                    if (!card) {
                      return <button onClick={() => setSelectedCardId(null)}>Voltar</button>
                    }

                    // Calcula limites e gastos
                    const cardUsedLimit = committed
                      .filter((i) => i.status === 'pending')
                      .filter((i) => {
                        const purchase = purchases.find((p) => p.id === i.purchase_id)
                        return purchase?.card_id === card.id
                      })
                      .reduce((acc, curr) => acc + curr.amount, 0)

                    const cardAvailableLimit = Math.max(0, card.limit - cardUsedLimit)
                    const selectedMonthTotalFatura = cardDetailedPurchases.reduce(
                      (acc, curr) => acc + (curr?.amount || 0),
                      0,
                    )
                    const cardActiveCycle = cardActiveBillCycles[card.id] || {
                      month: now.getMonth() + 1,
                      year: now.getFullYear(),
                    }

                    return (
                      <div className="space-y-6 animate-slide-up responsive">
                        {/* Cabeçalho do Detalhamento */}
                        <div className="flex items-center justify-between">
                          <button
                            onClick={() => setSelectedCardId(null)}
                            className="flex items-center gap-1 text-xs text-textMuted hover:text-white transition-all py-1.5 px-3 rounded-lg bg-zinc-900 border border-border"
                          >
                            <ArrowLeft className="w-4 h-4" />
                            Voltar
                          </button>
                          <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                            Detalhamento
                          </h3>
                          <div className="w-16"></div> {/* Espaçador para centralizar */}
                        </div>

                        {/* Cartão físico em destaque */}
                        <div
                          className={`relative bg-gradient-to-tr ${card.color} text-white rounded-2xl p-6 shadow-premium overflow-hidden aspect-[1.58/1]`}
                        >
                          <div className="absolute top-6 left-6 w-10 h-8 bg-amber-400/20 border border-amber-300/30 rounded-md"></div>
                          <div className="absolute top-6 right-6 font-extrabold text-sm tracking-wide opacity-90 uppercase">
                            {card.name}
                          </div>
                          <div className="absolute top-16 right-6 rotate-90 text-white/40">
                            <span className="text-xs">)))</span>
                          </div>
                          <div className="absolute bottom-16 left-6">
                            <span className="text-[11px] uppercase tracking-wider text-white/60">
                              Limite Disponível
                            </span>
                            <h4 className="text-xl font-bold tracking-tight">
                              R$ {cardAvailableLimit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                            </h4>
                          </div>
                          <div className="absolute bottom-6 left-6 right-6 flex justify-between items-center text-[11px] text-white/70">
                            <div>
                              <span className="block text-[8px] uppercase text-white/50">Limite Total</span>
                              <span className="font-semibold text-white">
                                R$ {card.limit.toLocaleString('pt-BR')}
                              </span>
                            </div>
                            <div className="flex gap-4">
                              <div>
                                <span className="block text-[8px] uppercase text-white/50">Melhor Dia</span>
                                <span className="font-semibold text-white">{card.closing_day}</span>
                              </div>
                              <div>
                                <span className="block text-[8px] uppercase text-white/50">Vencimento</span>
                                <span className="font-semibold text-white">{card.due_day}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Resumo da Fatura */}
                        <div className="bg-card border border-border p-4 rounded-2xl">
                          <div className="flex justify-between items-center">
                            <div>
                              <span className="text-[11px] text-textMuted uppercase font-medium">
                                Fatura de{' '}
                                {
                                  [
                                    'Janeiro',
                                    'Fevereiro',
                                    'Março',
                                    'Abril',
                                    'Maio',
                                    'Junho',
                                    'Julho',
                                    'Agosto',
                                    'Setembro',
                                    'Outubro',
                                    'Novembro',
                                    'Dezembro',
                                  ][cardActiveCycle.month - 1]
                                }
                                /{cardActiveCycle.year}
                              </span>
                              <h4 className="text-2xl font-extrabold text-white mt-0.5">
                                R${' '}
                                {selectedMonthTotalFatura.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                })}
                              </h4>
                            </div>
                            <span className="text-[11px] bg-accent/10 border border-accent/20 text-accent font-bold px-3 py-1 rounded-full">
                              {cardDetailedPurchases.length}{' '}
                              {cardDetailedPurchases.length === 1 ? 'Lançamento' : 'Lançamentos'}
                            </span>
                          </div>
                          {installments.some(
                            (i) =>
                              i.status === 'pending' && cardDetailedPurchases.some((p) => p?.id === i.id),
                          ) && (
                            <button
                              onClick={() => handlePayCardInvoice(card.id)}
                              className="w-full mt-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 rounded-xl transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-1.5"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              Marcar Fatura como Paga
                            </button>
                          )}
                        </div>

                        {/* SEÇÃO 1: RESUMO DE GASTOS POR PESSOA */}
                        <div className="bg-card border border-border p-4 rounded-2xl space-y-4">
                          <div className="flex justify-between items-center pb-2 border-b border-border/60">
                            <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                              Gastos por Pessoa
                            </h4>
                            <span className="text-[11px] text-textMuted font-medium font-sans">
                              Divisão no Cartão
                            </span>
                          </div>

                          {cardPersonGastos.length === 0 ? (
                            <p className="text-xs text-textMuted text-center py-4">
                              Sem compras parceladas para este cartão no mês selecionado.
                            </p>
                          ) : (
                            <div className="space-y-3">
                              {cardPersonGastos.map((gasto) => {
                                const percentage =
                                  selectedMonthTotalFatura > 0
                                    ? (gasto.amount / selectedMonthTotalFatura) * 100
                                    : 0
                                return (
                                  <div key={gasto.id} className="space-y-1">
                                    <div className="flex justify-between items-center text-xs">
                                      <div className="flex items-center gap-2.5">
                                        <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-accent/20 to-purple-600/10 border border-accent/20 flex items-center justify-center font-extrabold text-[11px] text-accent">
                                          {gasto.name.substring(0, 2).toUpperCase()}
                                        </div>
                                        <span className="text-slate-200 font-semibold">{gasto.name}</span>
                                      </div>
                                      <span className="text-white font-bold font-sans">
                                        R${' '}
                                        {gasto.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                      </span>
                                    </div>
                                    <div className="w-full bg-zinc-900 h-1.5 rounded-full overflow-hidden">
                                      <div
                                        className="bg-gradient-to-r from-accent to-amber-200 h-full rounded-full transition-all duration-500"
                                        style={{ width: `${percentage}%` }}
                                      ></div>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>

                        {/* SEÇÃO 2: HISTÓRICO DE COMPRAS DA FATURA */}
                        <div className="space-y-3">
                          <h4 className="text-xs font-semibold text-white uppercase tracking-wider">
                            Histórico de Compras da Fatura
                          </h4>

                          {cardDetailedPurchases.length === 0 ? (
                            <p className="text-xs text-textMuted text-center py-8 bg-card/30 border border-dashed border-border rounded-2xl">
                              Nenhuma compra registrada para este cartão em{' '}
                              {
                                [
                                  'Janeiro',
                                  'Fevereiro',
                                  'Março',
                                  'Abril',
                                  'Maio',
                                  'Junho',
                                  'Julho',
                                  'Agosto',
                                  'Setembro',
                                  'Outubro',
                                  'Novembro',
                                  'Dezembro',
                                ][cardActiveCycle.month - 1]
                              }
                              /{cardActiveCycle.year}.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {cardDetailedPurchases.map((compra) => {
                                if (!compra) return null
                                return (
                                  <div
                                    key={compra.id}
                                    className="bg-card border border-border p-3.5 rounded-xl flex items-center justify-between card-hover-effect"
                                  >
                                    <div className="flex items-center gap-3">
                                      <div className="w-1.5 h-8 rounded bg-accent"></div>
                                      <div>
                                        <span className="text-xs font-bold text-white block">
                                          {compra.description}
                                        </span>
                                        <span className="text-[11px] text-textMuted flex items-center gap-1.5 mt-0.5">
                                          <span>
                                            {new Date(compra.purchaseDate + 'T12:00:00').toLocaleDateString(
                                              'pt-BR',
                                            )}
                                          </span>
                                          <span>•</span>
                                          <span className="text-accent">{compra.owners}</span>
                                        </span>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                      <div className="text-right">
                                        <span className="text-xs font-extrabold text-white block">
                                          R${' '}
                                          {compra.amount.toLocaleString('pt-BR', {
                                            minimumFractionDigits: 2,
                                          })}
                                        </span>
                                        <span className="text-[11px] text-textMuted font-semibold bg-zinc-900 px-1.5 py-0.5 rounded border border-border/60">
                                          {compra.isRecurrent
                                            ? 'Recorrente'
                                            : `${compra.installmentNumber}/${compra.totalInstallments}`}
                                        </span>
                                      </div>
                                      {compra.isRecurrent && hasFutureInstallments(compra.purchaseId) && (
                                        <button
                                          onClick={() => handleDeactivateRecurrence(compra.purchaseId)}
                                          className="p-1.5 text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg transition-all"
                                          title="Desativar Recorrência"
                                        >
                                          <AlertCircle className="w-4 h-4" />
                                        </button>
                                      )}
                                      <button
                                        onClick={() => handleDeletePurchase(compra.purchaseId)}
                                        className="p-1.5 text-textMuted hover:text-danger hover:bg-danger/10 rounded-lg transition-all"
                                        title="Excluir Compra Inteira"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })()
                ) : (
                  // ================= LISTAGEM DE CARTÕES NORMAL =================
                  <div className="space-y-6 animate-slide-up responsive">
                    <div className="flex justify-between items-center">
                      <div>
                        <h2 className="text-2xl font-bold text-white tracking-tight">Seus Cartões</h2>
                        <p className="text-textMuted text-xs font-medium">
                          Toque no cartão para detalhar a fatura
                        </p>
                      </div>
                      <button
                        onClick={() => (showAddCardForm ? clearCardForm() : setShowAddCardForm(true))}
                        className="bg-accent hover:bg-accent-hover text-white text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all"
                      >
                        <Plus className="w-4 h-4" />
                        Novo Cartão
                      </button>
                    </div>

                    {/* FORMULÁRIO ADICIONAR CARTÃO */}
                    {showAddCardForm && (
                      <form
                        onSubmit={handleAddCard}
                        className="bg-card border border-border p-5 rounded-2xl space-y-4 animate-slide-up"
                      >
                        <h3 className="text-sm font-bold text-white">
                          {editingCardId ? 'Editar Cartão' : 'Cadastrar Novo Cartão'}
                        </h3>

                        <div>
                          <label
                            htmlFor="NomedoCartoexNubankVisa"
                            className="block text-[11px] text-textMuted font-medium mb-1"
                          >
                            Nome do Cartão (ex: Nubank Visa)
                          </label>
                          <input
                            id="NomedoCartoexNubankVisa"
                            type="text"
                            maxLength={100}
                            value={cardName}
                            onChange={(e) => setCardName(e.target.value)}
                            placeholder="Nubank, XP, Inter..."
                            className="w-full bg-background border border-border focus:border-accent/40 rounded-xl px-3 py-2 text-xs text-white focus:outline-none transition-all"
                            required
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="LimiteTotalR"
                              className="block text-[11px] text-textMuted font-medium mb-1"
                            >
                              Limite Total (R$)
                            </label>
                            <input
                              id="LimiteTotalR"
                              type="number"
                              step="0.01"
                              min="0.01"
                              max="9999999999.99"
                              value={cardLimit}
                              onChange={(e) => setCardLimit(e.target.value)}
                              placeholder="5000"
                              className="w-full bg-background border border-border focus:border-accent/40 rounded-xl px-3 py-2 text-xs text-white focus:outline-none transition-all"
                              required
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="DiadoVencimento"
                              className="block text-[11px] text-textMuted font-medium mb-1"
                            >
                              Dia do Vencimento
                            </label>
                            <input
                              id="DiadoVencimento"
                              type="number"
                              min="1"
                              max="31"
                              value={cardDueDay}
                              onChange={(e) => setCardDueDay(e.target.value)}
                              className="w-full bg-background border border-border focus:border-accent/40 rounded-xl px-3 py-2 text-xs text-white focus:outline-none transition-all"
                              required
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="DiadoFechamento"
                              className="block text-[11px] text-textMuted font-medium mb-1"
                            >
                              Dia do Fechamento
                            </label>
                            <input
                              id="DiadoFechamento"
                              type="number"
                              min="1"
                              max="31"
                              value={cardClosingDay}
                              onChange={(e) => setCardClosingDay(e.target.value)}
                              className="w-full bg-background border border-border focus:border-accent/40 rounded-xl px-3 py-2 text-xs text-white focus:outline-none transition-all"
                              required
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="EstiloVisual"
                              className="block text-[11px] text-textMuted font-medium mb-1"
                            >
                              Estilo Visual
                            </label>
                            <select
                              id="EstiloVisual"
                              value={cardColor}
                              onChange={(e) => setCardColor(e.target.value)}
                              className="w-full bg-background border border-border focus:border-accent/40 rounded-xl px-3 py-2 text-xs text-white focus:outline-none transition-all"
                            >
                              {CARD_COLORS.map((c) => (
                                <option key={c.value} value={c.value}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex gap-2 pt-2">
                          <button
                            type="submit"
                            className="flex-1 bg-accent hover:bg-accent-hover text-white text-xs font-semibold py-2.5 rounded-xl transition-all"
                          >
                            {editingCardId ? 'Salvar Alterações' : 'Salvar Cartão'}
                          </button>
                          <button
                            type="button"
                            onClick={clearCardForm}
                            className="bg-zinc-800 hover:bg-zinc-700 text-textMuted text-xs font-semibold px-4 py-2.5 rounded-xl transition-all"
                          >
                            Cancelar
                          </button>
                        </div>
                      </form>
                    )}

                    {/* LISTAGEM DE CARTÕES */}
                    {cards.length === 0 ? (
                      <div className="text-center py-12 bg-card/30 border border-dashed border-border rounded-3xl">
                        <CardIcon className="w-10 h-10 text-textMuted mx-auto mb-2 opacity-50" />
                        <p className="text-sm text-textMuted">Nenhum cartão cadastrado ainda.</p>
                      </div>
                    ) : (
                      <div className="space-y-4 card-grid">
                        {cards.map((card) => {
                          // Calcula o gasto total neste cartão
                          const cardUsedLimit = committed
                            .filter((i) => i.status === 'pending')
                            .filter((i) => {
                              const purchase = purchases.find((p) => p.id === i.purchase_id)
                              return purchase?.card_id === card.id
                            })
                            .reduce((acc, curr) => acc + curr.amount, 0)

                          const cardAvailableLimit = Math.max(0, card.limit - cardUsedLimit)
                          const percentage = card.limit > 0 ? (cardUsedLimit / card.limit) * 100 : 0

                          return (
                            <div key={card.id} className="space-y-2">
                              {/* Cartão físico premium clicável */}
                              <div
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault()
                                    setSelectedCardId(card.id)
                                  }
                                }}
                                onClick={() => setSelectedCardId(card.id)}
                                className={`relative bg-gradient-to-tr ${card.color} text-white rounded-2xl p-6 shadow-premium overflow-hidden aspect-[1.58/1] cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-all`}
                              >
                                {/* Chip / Elemento decorativo */}
                                <div className="absolute top-6 left-6 w-10 h-8 bg-amber-400/20 border border-amber-300/30 rounded-md"></div>

                                {/* Nome do cartão */}
                                <div className="absolute top-6 right-6 font-extrabold text-sm tracking-wide opacity-90 uppercase">
                                  {card.name}
                                </div>

                                {/* Ícone Contactless ou decorativo */}
                                <div className="absolute top-16 right-6 rotate-90 text-white/40">
                                  <span className="text-xs">)))</span>
                                </div>

                                {/* Saldo / Limite Disponível */}
                                <div className="absolute bottom-16 left-6">
                                  <span className="text-[11px] uppercase tracking-wider text-white/60">
                                    Limite Disponível
                                  </span>
                                  <h4 className="text-xl font-bold tracking-tight">
                                    R${' '}
                                    {cardAvailableLimit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                  </h4>
                                </div>

                                {/* Rodapé do cartão com Vencimento / Fechamento */}
                                <div className="absolute bottom-6 left-6 right-6 flex justify-between items-center text-[11px] text-white/70">
                                  <div>
                                    <span className="block text-[8px] uppercase text-white/50">
                                      Limite Total
                                    </span>
                                    <span className="font-semibold text-white">
                                      R$ {card.limit.toLocaleString('pt-BR')}
                                    </span>
                                  </div>
                                  <div className="flex gap-4">
                                    <div>
                                      <span className="block text-[8px] uppercase text-white/50">
                                        Melhor Dia
                                      </span>
                                      <span className="font-semibold text-white">{card.closing_day}</span>
                                    </div>
                                    <div>
                                      <span className="block text-[8px] uppercase text-white/50">
                                        Vencimento
                                      </span>
                                      <span className="font-semibold text-white">{card.due_day}</span>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Barra de progresso e botão de deletar abaixo do card */}
                              <div className="bg-card border border-border p-3.5 rounded-xl flex items-center justify-between gap-4">
                                <div className="flex-1">
                                  <div className="flex justify-between text-[11px] text-textMuted mb-1">
                                    <span>Limite Usado: R$ {cardUsedLimit.toLocaleString('pt-BR')}</span>
                                    <span>{percentage.toFixed(0)}%</span>
                                  </div>
                                  <div className="w-full bg-zinc-800 h-1 rounded-full overflow-hidden">
                                    <div
                                      className="bg-white h-full"
                                      style={{ width: `${Math.min(100, percentage)}%` }}
                                    ></div>
                                  </div>
                                </div>
                                <div className="flex gap-1">
                                  <button
                                    onClick={() => startEditCard(card)}
                                    className="p-2 text-textMuted hover:text-white hover:bg-white/10 rounded-lg transition-all"
                                    title="Editar Cartão"
                                  >
                                    <Edit className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteCard(card.id)}
                                    className="p-2 text-textMuted hover:text-danger hover:bg-danger/10 rounded-lg transition-all"
                                    title="Excluir Cartão"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ================= ABA: AMIGOS (PESSOAS) ================= */}
            {activeTab === 'friends' && (
              <div className="space-y-6 animate-slide-up responsive">
                <div className="flex justify-between items-center">
                  <div>
                    <h2 className="text-2xl font-bold text-white tracking-tight">Pessoas & Amigos</h2>
                    <p className="text-textMuted text-xs">
                      Divisões recorrentes e acompanhamento de quem pagou
                    </p>
                  </div>
                  <button
                    onClick={() => setShowAddFriendForm(!showAddFriendForm)}
                    className="bg-accent hover:bg-accent-hover text-white text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all"
                  >
                    <Plus className="w-4 h-4" />
                    Novo Amigo
                  </button>
                </div>

                {/* FORMULÁRIO ADICIONAR AMIGO */}
                {showAddFriendForm && (
                  <form
                    onSubmit={handleAddFriend}
                    className="bg-card border border-border p-5 rounded-2xl space-y-4 animate-slide-up"
                  >
                    <h3 className="text-sm font-bold text-white">Adicionar Novo Amigo</h3>

                    <div>
                      <label
                        htmlFor="NomeCompletoouApelido"
                        className="block text-[11px] text-textMuted font-medium mb-1"
                      >
                        Nome Completo ou Apelido
                      </label>
                      <input
                        id="NomeCompletoouApelido"
                        type="text"
                        maxLength={100}
                        value={friendName}
                        onChange={(e) => setFriendName(e.target.value)}
                        placeholder="Ex: Carlos Santos"
                        className="w-full bg-background border border-border focus:border-accent/40 rounded-xl px-3 py-2 text-xs text-white focus:outline-none transition-all"
                        required
                      />
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="flex-1 bg-accent hover:bg-accent-hover text-white text-xs font-semibold py-2.5 rounded-xl transition-all"
                      >
                        Cadastrar Amigo
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddFriendForm(false)}
                        className="bg-zinc-800 hover:bg-zinc-700 text-textMuted text-xs font-semibold px-4 py-2.5 rounded-xl transition-all"
                      >
                        Cancelar
                      </button>
                    </div>
                  </form>
                )}

                {/* LISTAGEM DE PESSOAS */}
                <div className="space-y-2">
                  {[
                    { id: 'owner_profile', name: 'Você', isOwner: true },
                    ...friends.map((f) => ({ id: f.id, name: f.name, isOwner: false })),
                  ].map((person) => {
                    // Calcula o valor total pendente que este amigo ou dono deve
                    const totalPendingToReceive = person.isOwner
                      ? installments
                          .filter(
                            (inst) =>
                              inst.status === 'pending' && inst.due_date.slice(0, 7) <= today.slice(0, 7),
                          )
                          .reduce((acc, inst) => {
                            const friendsAssigned = installmentFriends.filter(
                              (ifriend) => ifriend.installment_id === inst.id,
                            )
                            const friendsTotal = friendsAssigned.reduce((sum, curr) => sum + curr.amount, 0)
                            const ownerShare = Math.max(0, inst.amount - friendsTotal)
                            return acc + ownerShare
                          }, 0)
                      : installmentFriends
                          .filter(
                            (ifriend) =>
                              ifriend.friend_id === person.id &&
                              ifriend.status === 'pending' &&
                              installments.some(
                                (i) =>
                                  i.id === ifriend.installment_id &&
                                  i.due_date.slice(0, 7) <= today.slice(0, 7),
                              ),
                          )

                          .reduce((acc, curr) => acc + curr.amount - paid(curr), 0)

                    const isExpanded = expandedFriendId === person.id

                    // Group installments of this person by card in the card's active cycle
                    const friendCardGroups = cards
                      .map((card) => {
                        const cycle = { month: now.getMonth() + 1, year: now.getFullYear() }
                        const cardPurchases = purchases.filter((p) => p.card_id === card.id)
                        const cardPurchaseIds = cardPurchases.map((p) => p.id)

                        const activeInstallments = installments.filter((inst) => {
                          if (!cardPurchaseIds.includes(inst.purchase_id)) return false
                          const parts = inst.due_date.split('-')
                          if (parts.length >= 2) {
                            return person.isOwner
                              ? inst.status === 'pending' && inst.due_date.slice(0, 7) <= today.slice(0, 7)
                              : installmentFriends.some(
                                  (f) =>
                                    f.installment_id === inst.id &&
                                    f.friend_id === person.id &&
                                    paid(f) < f.amount,
                                ) && inst.due_date.slice(0, 7) <= today.slice(0, 7)
                          }
                          return false
                        })

                        const items = activeInstallments
                          .map((inst) => {
                            if (person.isOwner) {
                              const friendsAssigned = installmentFriends.filter(
                                (fa) => fa.installment_id === inst.id,
                              )
                              const friendsTotal = friendsAssigned.reduce((sum, curr) => sum + curr.amount, 0)
                              const ownerShare = Math.max(0, inst.amount - friendsTotal)

                              if (ownerShare <= 0) return null

                              const purchase = cardPurchases.find((p) => p.id === inst.purchase_id)
                              const isRecurrent = purchase ? isPurchaseRecurrent(purchase) : false
                              const purchaseDesc = purchase
                                ? cleanPurchaseDescription(purchase.description)
                                : 'Compra'

                              return {
                                instId: inst.id,
                                purchaseId: purchase ? purchase.id : '',
                                purchaseDesc,
                                cardId: card.id,
                                cardName: card.name,
                                cardColor: card.color,
                                installmentNumber: inst.installment_number,
                                totalInstallments: purchase ? purchase.installments_count : 1,
                                amount: ownerShare,
                                status: inst.status,
                                instFriendId: inst.id,
                                dueDate: inst.due_date,
                                isRecurrent,
                              }
                            } else {
                              const assigned = installmentFriends.find(
                                (fa) => fa.friend_id === person.id && fa.installment_id === inst.id,
                              )
                              if (!assigned) return null

                              const purchase = cardPurchases.find((p) => p.id === inst.purchase_id)
                              const isRecurrent = purchase ? isPurchaseRecurrent(purchase) : false
                              const purchaseDesc = purchase
                                ? cleanPurchaseDescription(purchase.description)
                                : 'Compra'

                              return {
                                instId: inst.id,
                                purchaseId: purchase ? purchase.id : '',
                                purchaseDesc,
                                cardId: card.id,
                                cardName: card.name,
                                cardColor: card.color,
                                installmentNumber: inst.installment_number,
                                totalInstallments: purchase ? purchase.installments_count : 1,

                                amount: Math.round((assigned.amount - paid(assigned)) * 100) / 100,
                                status: assigned.status,
                                instFriendId: assigned.id,
                                dueDate: inst.due_date,
                                isRecurrent,
                              }
                            }
                          })
                          .filter(Boolean) as Array<{
                          instId: string
                          purchaseId: string
                          purchaseDesc: string
                          cardId: string
                          cardName: string
                          cardColor: string
                          installmentNumber: number
                          totalInstallments: number
                          amount: number
                          status: 'pending' | 'paid'
                          instFriendId: string
                          dueDate: string
                          isRecurrent: boolean
                        }>

                        if (items.length === 0) return null

                        const total = items.reduce((sum, item) => sum + item.amount, 0)

                        const label = 'Até'
                        return {
                          cardId: card.id,
                          cardName: card.name,
                          cardColor: card.color,
                          total,
                          label,
                          cycle,
                          items,
                        }
                      })
                      .filter(Boolean) as Array<{
                      cardId: string
                      cardName: string
                      cardColor: string
                      total: number
                      label: string
                      cycle: { month: number; year: number }
                      items: Array<{
                        instId: string
                        purchaseId: string
                        purchaseDesc: string
                        cardId: string
                        cardName: string
                        cardColor: string
                        installmentNumber: number
                        totalInstallments: number
                        amount: number
                        status: 'pending' | 'paid'
                        instFriendId: string
                        dueDate: string
                        isRecurrent: boolean
                      }>
                    }>

                    return (
                      <div
                        key={person.id}
                        onClick={() => setExpandedFriendId(isExpanded ? null : person.id)}
                        className={`bg-card border ${
                          isExpanded ? 'border-accent/30 shadow-md shadow-accent/5' : 'border-border'
                        } rounded-xl p-4 cursor-pointer hover:border-border-hover transition-all space-y-3.5`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-accent/20 to-purple-600/10 border border-accent/20 flex items-center justify-center font-bold text-accent">
                              {person.name.substring(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <button className="text-sm font-bold text-white" aria-expanded={isExpanded}>
                                {person.name}
                              </button>
                              <span className="text-[11px] text-textMuted block">
                                {totalPendingToReceive > 0
                                  ? person.isOwner
                                    ? `Possui despesas individuais`
                                    : `Possui rateios pendentes`
                                  : 'Sem pendências financeiras'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                            {totalPendingToReceive > 0 ? (
                              <span className="text-xs font-bold text-accent bg-accent/10 px-2 py-1 rounded-lg">
                                {person.isOwner ? 'A pagar: ' : 'A receber: '}R${' '}
                                {totalPendingToReceive.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-success bg-success/10 px-2.5 py-1 rounded-full uppercase">
                                Sem pendências
                              </span>
                            )}
                            {!person.isOwner && (
                              <button
                                onClick={() => handleDeleteFriend(person.id)}
                                className="p-2 text-textMuted hover:text-danger hover:bg-danger/10 rounded-lg transition-all"
                                title="Remover Amigo"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Conteúdo Expandido */}
                        {isExpanded && (
                          <div
                            className="border-t border-border/50 pt-3.5 space-y-3"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {!person.isOwner && (
                              <Charge ledger={ledger} id={person.id} month={today.slice(0, 7)} />
                            )}{' '}
                            {!person.isOwner && (
                              <PersonSummary
                                id={person.id}
                                items={installments}
                                shares={installmentFriends}
                                month={today.slice(0, 7)}
                                add={() => {
                                  if (
                                    (purchaseAmount || purchaseDesc) &&
                                    !confirm('Substituir o lançamento em edição?')
                                  )
                                    return
                                  setPurchaseAmount('')
                                  setPurchaseDesc('')
                                  setInvoice(today.slice(0, 7))
                                  setPurchaseDate(today)
                                  setFirstMonth('')
                                  setPerItem(false)
                                  setTrackPast(false)
                                  setBatch(false)
                                  setStartMode('single')
                                  setPurchaseIsRecurrent(false)
                                  setPurchaseInstallments('1')
                                  setCustom(null)
                                  setPurchaseCategory('Geral')
                                  setSelectedFriendsForDivision([person.id])
                                  setMode('igual')
                                  setInputs({})
                                  setActiveTab('purchases')
                                }}
                              />
                            )}
                            {friendCardGroups.length === 0 ? (
                              <p className="text-xs text-textMuted text-center py-2">
                                Nenhuma parcela ativa para {person.name} nos ciclos vigentes dos cartões.
                              </p>
                            ) : (
                              <div className="space-y-3">
                                <span className="text-[11px] text-textMuted font-bold uppercase tracking-wider block">
                                  Pendências até este mês
                                </span>

                                {friendCardGroups.map((group) => (
                                  <div
                                    key={group.cardId}
                                    id={`card-capture-${person.id}-${group.cardId}`}
                                    className="bg-zinc-950/60 border border-border/80 rounded-xl p-3.5 space-y-2.5"
                                  >
                                    <div className="flex items-center justify-between border-b border-border/40 pb-2">
                                      <div className="flex items-center gap-2">
                                        <span
                                          className={`w-2.5 h-2.5 rounded-full bg-gradient-to-r ${group.cardColor}`}
                                        ></span>
                                        <span
                                          className="text-xs font-bold text-white"
                                          data-html2canvas-ignore="true"
                                        >
                                          {group.cardName}
                                        </span>
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            handleShareCardImage(
                                              `card-capture-${person.id}-${group.cardId}`,
                                              person.name,
                                            )
                                          }}
                                          className="text-zinc-400 hover:text-indigo-400 transition-all flex-shrink-0 cursor-pointer p-0.5 rounded hover:bg-zinc-800/60"
                                          title="Compartilhar fatura"
                                        >
                                          <Share2 className="w-3.5 h-3.5" />
                                        </button>
                                        <span
                                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                            person.isOwner
                                              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                                              : 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                                          }`}
                                        >
                                          {group.label} (
                                          {
                                            [
                                              'Jan',
                                              'Fev',
                                              'Mar',
                                              'Abr',
                                              'Mai',
                                              'Jun',
                                              'Jul',
                                              'Ago',
                                              'Set',
                                              'Out',
                                              'Nov',
                                              'Dez',
                                            ][group.cycle.month - 1]
                                          }
                                          /{group.cycle.year})
                                        </span>
                                      </div>
                                      <span className="text-xs font-extrabold text-accent">
                                        Total: R${' '}
                                        {group.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                      </span>
                                    </div>
                                    <div className="space-y-2">
                                      {group.items.map((item) => (
                                        <div
                                          key={item.instId}
                                          className="flex justify-between items-center text-xs"
                                        >
                                          <div>
                                            <span
                                              className="text-slate-300 font-medium block"
                                              data-html2canvas-ignore="true"
                                            >
                                              {item.purchaseDesc}
                                            </span>
                                            <span className="text-[11px] text-textMuted">
                                              {item.dueDate.slice(0, 7)} ·{' '}
                                              {item.isRecurrent
                                                ? 'Recorrente'
                                                : `Parcela ${item.installmentNumber}/${item.totalInstallments}`}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-3">
                                            <span className="font-bold text-white">
                                              R${' '}
                                              {item.amount.toLocaleString('pt-BR', {
                                                minimumFractionDigits: 2,
                                              })}
                                            </span>
                                            {item.isRecurrent && hasFutureInstallments(item.purchaseId) && (
                                              <button
                                                onClick={() => handleDeactivateRecurrence(item.purchaseId)}
                                                className="p-1 text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 rounded transition-all"
                                                title="Desativar Recorrência"
                                              >
                                                <AlertCircle className="w-3.5 h-3.5" />
                                              </button>
                                            )}

                                            {!person.isOwner && (
                                              <button
                                                onClick={() => {
                                                  if (person.isOwner) {
                                                    toggleInstallmentStatus(item.instId, item.status)
                                                  } else {
                                                    toggleFriendPaidStatus(item.instFriendId, item.status)
                                                  }
                                                }}
                                                className={`px-2 py-0.75 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all border ${
                                                  item.status === 'paid'
                                                    ? 'bg-success/10 text-success border-success/30 hover:bg-success/20'
                                                    : 'bg-accent/10 text-accent border-accent/25 hover:bg-accent/20'
                                                }`}
                                              >
                                                {item.status === 'paid' ? 'Pago' : 'Pendente'}
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* ================= ABA: LANÇAR COMPRAS ================= */}
            {activeTab === 'purchases' && (
              <div className="space-y-6 animate-slide-up responsive purchase-grid">
                <div>
                  <h2 className="text-2xl font-bold text-white tracking-tight">
                    {editing ? 'Editar compra' : 'Nova Compra'}
                  </h2>
                  {editing && (
                    <button className="text-accent" onClick={cancelEdit}>
                      Cancelar edição
                    </button>
                  )}
                  <p className="text-textMuted text-xs">Escolha a fatura e confira quem paga cada parcela.</p>
                  {!editing && (
                    <Import
                      purchases={purchases}
                      select={(r) => {
                        resetCycle()
                        setPerItem(false)
                        setInputs({})
                        setPurchaseDesc(r.description)
                        setCustom(null)
                        setPurchaseCategory('Geral')
                        setPurchaseDate(r.date)
                        setPurchaseAmount(String(r.amount / 100))
                        setSelectedFriendsForDivision([])
                        setMode('igual')
                        setPurchaseIsRecurrent(false)
                        setPurchaseInstallments('1')
                      }}
                    />
                  )}
                </div>

                {cards.length === 0 ? (
                  <div className="bg-card border border-border p-6 rounded-2xl text-center space-y-3">
                    <AlertCircle className="w-8 h-8 text-yellow-500 mx-auto" />
                    <h3 className="text-sm font-bold text-white">Cadastre um cartão primeiro</h3>
                    <p className="text-xs text-textMuted">
                      Você precisa de pelo menos um cartão de crédito ativo para registrar compras.
                    </p>
                    <button
                      onClick={() => setActiveTab('cards')}
                      className="bg-accent hover:bg-accent-hover text-white text-xs font-semibold px-4 py-2 rounded-xl transition-all"
                    >
                      Ir para Cartões
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleAddPurchase} className="carbon-entry">
                    {(!purchases.length || startMode !== 'single') && (
                      <label>
                        Como deseja começar?
                        <select
                          value={startMode}
                          onChange={(e) => {
                            const preset = e.target.value
                            setStartMode(preset)
                            setBatch(preset !== 'single')
                            setTrackPast(preset === 'past')
                          }}
                        >
                          <option value="single">Começar do zero</option>
                          <option value="batch">Cadastrar minha fatura atual</option>
                          <option value="past">Incluir pendências antigas</option>
                        </select>
                        {startMode === 'past' && (
                          <p>As anteriores entram como pendentes. Confira o calendário antes de salvar.</p>
                        )}
                      </label>
                    )}
                    <label className="fxdate">
                      Fatura em conferência
                      <input
                        type="month"
                        required
                        min="1900-01"
                        max="9899-12"
                        value={invoice}
                        onChange={(e) => {
                          setInvoice(e.target.value)
                          setTrackPast(startMode === 'past')
                        }}
                      />
                      <span aria-hidden="true">{invoice.split('-').reverse().join('/') || 'Selecionar'}</span>
                    </label>
                    <label>
                      {kind === 2 ? 'Valor mensal' : perItem ? 'Valor por parcela' : 'Valor total'} (R$)
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        inputMode="decimal"
                        id="fxAmount"
                        required
                        placeholder="0,00"
                        value={purchaseAmount}
                        onChange={(e) => setPurchaseAmount(e.target.value)}
                      />
                    </label>
                    <div className="fxpair">
                      <label>
                        Cartão
                        <select
                          value={purchaseCard}
                          onChange={(e) => {
                            setPurchaseCard(e.target.value)
                            resetCycle()
                          }}
                        >
                          {cards.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="fxdate">
                        {kind === 2 ? 'Primeira cobrança' : 'Data da compra'}
                        <input
                          type="date"
                          required
                          value={purchaseDate}
                          onChange={(e) => {
                            setPurchaseDate(e.target.value)
                            resetCycle()
                          }}
                        />
                        <span aria-hidden="true">
                          {purchaseDate.split('-').reverse().join('/') || 'Selecionar'}
                        </span>
                      </label>
                    </div>
                    <div className="fxmodes">
                      {['À vista', 'Parcelada', 'Assinatura'].map((t, i) => (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={kind === i}
                          onClick={() => {
                            if (kind === i) return
                            setPerItem(false)
                            resetCycle()
                            setPurchaseIsRecurrent(i === 2)
                            setPurchaseInstallments(i === 1 ? '2' : '1')
                          }}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                    {kind === 1 && (
                      <>
                        <div className="fxpair">
                          <label>
                            Parcelas
                            <select
                              value={purchaseInstallments}
                              onChange={(e) => {
                                setPurchaseInstallments(e.target.value)
                                resetCycle()
                              }}
                            >
                              {Array.from({ length: 23 }, (_, i) => (
                                <option value={i + 2} key={i}>
                                  {i + 2}×
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Nesta fatura
                            <select
                              disabled={!invoice}
                              value={currentIndex + 1}
                              onChange={(e) =>
                                setFirstMonth(
                                  +e.target.value
                                    ? monthlyDate(invoice, 1 - Number(e.target.value), 1).slice(0, 7)
                                    : '',
                                )
                              }
                            >
                              <option value="0">Automático</option>
                              {Array.from({ length: count }, (_, i) => (
                                <option value={i + 1} key={i}>
                                  {i + 1} de {count}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <label>
                          <input
                            type="checkbox"
                            checked={perItem}
                            onChange={(e) => setPerItem(e.target.checked)}
                          />{' '}
                          Digitei o valor de uma parcela fixa
                        </label>
                        {perItem && (
                          <p>
                            O total será o valor informado × {count}. Se houver centavos diferentes, use o
                            total da compra.
                          </p>
                        )}
                      </>
                    )}
                    {kind === 2 && <p>Mensal · projeção de 60 cobranças desde a primeira.</p>}
                    {chosenCard && (
                      <p>
                        Fecha dia {chosenCard.closing_day} · Vence dia {chosenCard.due_day}
                      </p>
                    )}
                    <b>Quem paga?</b>
                    <div className="fxpeople">
                      {[{ id: 'user', name: 'Eu' }, ...friends].map(({ id, name }) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={selectedFriendsForDivision.includes(id)}
                          onClick={() => {
                            setMode('igual')
                            setInputs({})
                            setSelectedFriendsForDivision((ids) =>
                              ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
                            )
                          }}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                    <p>
                      {!selectedFriendsForDivision.length
                        ? 'Por padrão, só você paga. Selecione uma pessoa para atribuir 100% a ela.'
                        : selectedFriendsForDivision
                            .map((id) => (id === 'user' ? 'Você' : friends.find((f) => f.id === id)?.name))
                            .join(' + ')}
                    </p>
                    <input
                      type="text"
                      aria-label="Descrição"
                      placeholder="Descrição (opcional)"
                      maxLength={200}
                      value={purchaseDesc}
                      onChange={(e) => setPurchaseDesc(e.target.value)}
                    />
                    <details>
                      <summary>Categoria · {purchaseCategory}</summary>
                      <select
                        aria-label="Categoria"
                        value={purchaseCategory}
                        onChange={(e) => {
                          setPurchaseCategory(e.target.value)
                          setCustom(null)
                        }}
                      >
                        {categories.map((cat) => (
                          <option key={cat}>{cat}</option>
                        ))}
                      </select>
                      {custom === null ? (
                        <button className="new-category" type="button" onClick={() => setCustom('')}>
                          + Criar categoria
                        </button>
                      ) : (
                        <>
                          <label>
                            Nome da categoria
                            <input
                              autoFocus
                              maxLength={40}
                              placeholder="Ex. Saúde"
                              value={custom}
                              onChange={(e) => setCustom(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  confirmCategory()
                                }
                              }}
                            />
                          </label>
                          <div className="fxpair">
                            <button type="button" onClick={() => setCustom(null)}>
                              Cancelar
                            </button>
                            <button
                              type="button"
                              className="new-category"
                              disabled={!cleanCategory}
                              onClick={confirmCategory}
                            >
                              Usar categoria
                            </button>
                          </div>
                        </>
                      )}
                    </details>
                    {selectedFriendsForDivision.length > 1 && (
                      <div className="space-y-3">
                        <label>
                          Tipo de rateio{' '}
                          <select
                            className="bg-background p-2"
                            value={mode}
                            onChange={(e) => {
                              setInputs({})
                              setMode(e.target.value as Mode)
                            }}
                          >
                            <option value="igual">Igual</option>
                            <option value="valor">Valores em reais</option>
                            <option value="percentual">Percentuais</option>
                          </select>
                        </label>
                        {mode !== 'igual' &&
                          selectedFriendsForDivision.map((id) => (
                            <label key={id} className="flex justify-between">
                              {id === 'user' ? 'Você' : friends.find((f) => f.id === id)?.name}
                              <input
                                className="w-28 bg-background p-2"
                                inputMode="decimal"
                                value={inputs[id] || ''}
                                onChange={(e) => setInputs({ ...inputs, [id]: e.target.value })}
                              />
                            </label>
                          ))}
                      </div>
                    )}
                    <details open={!!firstMonth}>
                      <summary>Conferir com o banco</summary>
                      <label className="fxdate">
                        Fatura da primeira cobrança
                        <input
                          type="month"
                          min="1900-01"
                          max="9899-12"
                          value={firstMonth}
                          onChange={(e) => setFirstMonth(e.target.value)}
                        />
                        <span aria-hidden="true">
                          {firstMonth.split('-').reverse().join('/') || 'Selecionar'}
                        </span>
                      </label>
                      <button type="button" onClick={() => setFirstMonth('')}>
                        Usar cálculo automático
                      </button>
                      <p>Compras no fechamento entram no ciclo seguinte. Confira seu extrato.</p>
                    </details>
                    {purchaseAmount && (
                      <div aria-live="polite" className="fxplan">
                        {typeof preview === 'string' ? (
                          preview
                        ) : (
                          <>
                            <b>
                              {invoice.split('-').reverse().join('/')} ·{' '}
                              {money(Math.round((preview[currentIndex]?.amount ?? 0) * 100))}
                            </b>
                            <p>
                              {currentIndex < 0
                                ? 'Fora da fatura selecionada'
                                : kind === 2
                                  ? 'Mensalidade'
                                  : currentIndex + 1 + ' de ' + preview.length}{' '}
                              · {earlier} anteriores · {preview.length - earlier - Number(currentIndex >= 0)}{' '}
                              futuras
                            </p>
                            {preview[currentIndex]?.parts.map((part) => (
                              <p key={part.id}>
                                {part.id === 'user'
                                  ? 'Sua parte'
                                  : friends.find((f) => f.id === part.id)?.name}{' '}
                                · {money(part.amount)}
                              </p>
                            ))}
                            {(archived > 0 || (trackPast && earlier > 0)) && (
                              <>
                                <p>
                                  {trackPast
                                    ? 'Parcelas anteriores serão cobradas como pendentes.'
                                    : 'Anteriores ao mês de referência ficam no histórico. O mês atual e os futuros continuam ativos.'}
                                </p>
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={trackPast}
                                    onChange={(e) => setTrackPast(e.target.checked)}
                                  />{' '}
                                  Incluir anteriores como pendentes
                                </label>
                              </>
                            )}
                            <details>
                              <summary>
                                Calendário completo · {kind === 2 ? 'mensal ' : 'total '}
                                {money(totalCents())}
                              </summary>
                              <div className="max-h-64 overflow-auto">
                                {preview.map((r, i) => (
                                  <p key={i}>
                                    {i + 1} · {r.due_date.split('-').reverse().join('/')} ·{' '}
                                    {money(Math.round(r.amount * 100))}{' '}
                                    {r.historical
                                      ? '· Histórico'
                                      : i === currentIndex
                                        ? '· Nesta fatura'
                                        : ''}
                                  </p>
                                ))}
                              </div>
                            </details>
                          </>
                        )}
                      </div>
                    )}
                    <label>
                      <input
                        type="checkbox"
                        checked={batch}
                        onChange={(e) => {
                          setBatch(e.target.checked)
                          if (!e.target.checked) setStartMode('single')
                        }}
                      />{' '}
                      Continuar lançando nesta fatura
                    </label>
                    <button type="submit" disabled={typeof preview === 'string' || busy}>
                      {editing ? 'Salvar alterações' : batch ? 'Salvar e lançar outra' : 'Salvar compra'}
                    </button>
                  </form>
                )}

                {/* LISTA DE COMPRAS RECENTES */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-white uppercase tracking-wider">
                    Histórico de Compras
                  </h4>

                  <input
                    aria-label="Buscar compras"
                    placeholder="Buscar compras"
                    className="w-full p-3 bg-card rounded-xl"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {purchases.length === 0 ? (
                    <p className="text-xs text-textMuted text-center py-6">
                      Nenhuma compra cadastrada no histórico.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {purchasesWithDetails
                        .filter((p) => p.description.toLowerCase().includes(search.toLowerCase()))
                        .map((p) => (
                          <div
                            key={p.id}
                            className="bg-card border border-border p-3.5 rounded-xl flex items-center justify-between"
                          >
                            <div>
                              <span className="text-xs font-bold text-white block">{p.description}</span>
                              {ledger.installments.some((i) => i.purchase_id === p.id && i.historical) && (
                                <details className="text-xs text-textMuted">
                                  <summary>Histórico sem cobrança</summary>
                                  {ledger.installments
                                    .filter((i) => i.purchase_id === p.id && i.historical)
                                    .sort((a, b) => a.installment_number - b.installment_number)
                                    .map((i) => (
                                      <p key={i.id}>
                                        {i.installment_number}/{p.installments_count} ·{' '}
                                        {i.due_date.split('-').reverse().join('/')} ·{' '}
                                        {money(Math.round(i.amount * 100))}
                                      </p>
                                    ))}
                                </details>
                              )}
                              <span className="text-[11px] text-textMuted flex items-center gap-2">
                                <span>
                                  {new Date(p.purchase_date + 'T12:00:00').toLocaleDateString('pt-BR')}
                                </span>
                                <span>•</span>
                                <span className="bg-zinc-800 text-zinc-300 px-1.5 py-0.25 rounded text-[8px] uppercase">
                                  {p.category}
                                </span>
                                <span>•</span>
                                <span
                                  className={`w-2 h-2 rounded-full bg-gradient-to-r ${p.cardColor}`}
                                ></span>
                                <span>{p.cardName}</span>
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="text-right">
                                <span className="text-xs font-bold text-white block">
                                  R$ {p.total_amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                                <span className="text-[11px] text-textMuted font-semibold">
                                  {p.isRecurrent
                                    ? 'Recorrente'
                                    : `${p.installments_count}x de R$ ${(p.total_amount / p.installments_count).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                                </span>
                              </div>
                              <button
                                title="Editar compra"
                                disabled={!!editing}
                                onClick={() => editPurchase(p.id)}
                              >
                                <Edit size={16} />
                              </button>
                              {p.isRecurrent && hasFutureInstallments(p.id) && (
                                <button
                                  onClick={() => handleDeactivateRecurrence(p.id)}
                                  className="p-1.5 text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg transition-all"
                                  title="Desativar Recorrência"
                                >
                                  <AlertCircle className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                onClick={() => handleDeletePurchase(p.id)}
                                className="p-1.5 text-textMuted hover:text-danger hover:bg-danger/10 rounded-lg transition-all"
                                title="Remover Compra"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================= ABA: RELATÓRIOS ================= */}
            {activeTab === 'reports' && (
              <div className="space-y-6 animate-slide-up responsive">
                <div className="flex justify-between items-center">
                  <div>
                    <h2 className="text-2xl font-bold text-white tracking-tight">Relatório da fatura</h2>
                    <p className="text-textMuted text-xs">Pagamentos e reembolsos por cartão</p>
                  </div>
                </div>

                {/* COMPOSIÇÃO DE GASTOS DO MÊS */}
                <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border border-border p-5 rounded-2xl space-y-4">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">Fechamento do Mês</h3>

                  <div className="grid grid-cols-1 min-[390px]:grid-cols-3 gap-2 text-center">
                    <div className="bg-card/80 border border-border/80 p-3 rounded-xl">
                      <span className="text-[11px] text-textMuted uppercase block">Fatura Total</span>
                      <span className="text-xs font-bold text-white block mt-1">
                        R$ {totalFaturasMese.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="bg-card/80 border border-border/80 p-3 rounded-xl">
                      <span className="text-[11px] text-textMuted uppercase block">Sua Parte</span>
                      <span className="text-xs font-bold text-emerald-400 block mt-1">
                        R$ {ownerShareTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="bg-card/80 border border-border/80 p-3 rounded-xl">
                      <span className="text-[11px] text-textMuted uppercase block">Amigos</span>
                      <span className="text-xs font-bold text-accent block mt-1">
                        R$ {friendsShareTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  {selectedReportCardId !== 'all' && estimatedReportCardLimit !== null && (
                    <div className="bg-card/40 border border-border/60 rounded-xl p-3 flex justify-between items-center text-xs">
                      <span className="text-textMuted font-medium">
                        Limite Disponível Estimado (deste mês em diante):
                      </span>
                      <span className="font-bold text-emerald-400">
                        R$ {estimatedReportCardLimit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}
                </div>

                {/* RATEIO CONSOLIDADO POR PESSOA */}
                <div className="bg-card border border-border p-4 rounded-2xl space-y-3">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Rateio Consolidado (Você e Amigos)
                  </h3>
                  {reportsPersonShares.length === 0 ? (
                    <p className="text-xs text-textMuted text-center py-4">
                      Nenhum rateio consolidado para este período.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {reportsPersonShares.map((share) => {
                        const percentage = totalFaturasMese > 0 ? (share.amount / totalFaturasMese) * 100 : 0
                        return (
                          <div key={share.id} className="space-y-1">
                            <div className="flex justify-between items-center text-xs">
                              <span
                                className={`font-semibold ${share.isOwner ? 'text-emerald-400' : 'text-slate-200'}`}
                              >
                                {share.name}
                              </span>
                              <span className="text-white font-bold">
                                R$ {share.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              </span>
                            </div>
                            <div className="w-full bg-zinc-900 h-1.5 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  share.isOwner ? 'bg-emerald-500' : 'bg-accent'
                                }`}
                                style={{ width: `${percentage}%` }}
                              ></div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* DETALHAMENTO DE RATEIO POR AMIGO E PARCELA */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">Rateio por pessoa</h3>

                  {enrichedMonthInstallments.filter((inst) => inst.friendsAssigned.length > 0).length ===
                  0 ? (
                    <p className="text-xs text-textMuted text-center py-8 bg-card/30 border border-dashed border-border rounded-xl">
                      Nenhum amigo tem parcelas a pagar para este mês.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {enrichedMonthInstallments.map((inst) => {
                        if (inst.friendsAssigned.length === 0) return null

                        return (
                          <div
                            key={inst.id}
                            className="bg-card border border-border rounded-2xl p-4 space-y-3"
                          >
                            {/* Cabeçalho da Compra */}
                            <div className="flex justify-between items-start">
                              <div>
                                <span className="text-xs font-bold text-white block">
                                  {inst.purchaseDesc}
                                </span>
                                <span className="text-[11px] text-textMuted flex items-center gap-1.5 mt-0.5">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full bg-gradient-to-r ${inst.cardColor}`}
                                  ></span>
                                  {inst.cardName} •{' '}
                                  {inst.isRecurrent
                                    ? 'Recorrente'
                                    : `Parc. ${inst.installment_number}/${inst.totalInstallments}`}
                                </span>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="text-right">
                                  <span className="text-xs font-extrabold text-white block">
                                    R$ {inst.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                  </span>
                                  <span className="text-[11px] text-textMuted font-semibold">
                                    total da parcela
                                  </span>
                                </div>
                                {inst.isRecurrent && hasFutureInstallments(inst.purchase_id) && (
                                  <button
                                    onClick={() => handleDeactivateRecurrence(inst.purchase_id)}
                                    className="p-1.5 text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg transition-all"
                                    title="Desativar Recorrência"
                                  >
                                    <AlertCircle className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Lista de amigos vinculados a esta parcela */}
                            <div className="border-t border-border pt-3 space-y-2">
                              {inst.friendsAssigned.map((fAssigned) => {
                                const friend = friends.find((f) => f.id === fAssigned.friend_id)
                                const isPaid = fAssigned.status === 'paid'

                                return (
                                  <div
                                    key={fAssigned.id}
                                    className="flex justify-between items-center bg-background/50 border border-border/40 p-2.5 rounded-xl"
                                  >
                                    <div className="flex items-center gap-2">
                                      <div
                                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-bold ${
                                          isPaid
                                            ? 'bg-success/10 text-success border border-success/20'
                                            : 'bg-accent/10 text-accent border border-accent/20'
                                        }`}
                                      >
                                        {friend?.name.substring(0, 2).toUpperCase() || 'AM'}
                                      </div>
                                      <div>
                                        <span className="text-xs font-medium text-white block">
                                          {friend?.name || 'Amigo Excluído'}
                                        </span>
                                        <span className="text-[11px] text-textMuted">
                                          Pendente R${' '}
                                          {Math.max(0, fAssigned.amount - paid(fAssigned)).toLocaleString(
                                            'pt-BR',
                                            { minimumFractionDigits: 2 },
                                          )}
                                        </span>
                                      </div>
                                    </div>

                                    <button
                                      onClick={() =>
                                        toggleFriendPaidStatus(fAssigned.id, fAssigned.status, true)
                                      }
                                    >
                                      Parcial
                                    </button>
                                    <button
                                      onClick={() => toggleFriendPaidStatus(fAssigned.id, fAssigned.status)}
                                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 border ${
                                        isPaid
                                          ? 'bg-success/15 border-success/30 text-success hover:bg-success/20'
                                          : 'bg-zinc-800 border-border text-zinc-300 hover:bg-zinc-700'
                                      }`}
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      {isPaid ? 'Pago' : 'Marcar Pago'}
                                    </button>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* LISTA COMPLETA DE PARCELAS DO MÊS PARA O PROPRIETÁRIO */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Suas Parcelas e Faturas Individuais
                  </h3>

                  {enrichedMonthInstallments.length === 0 ? (
                    <p className="text-xs text-textMuted text-center py-6">
                      Nenhuma parcela cadastrada para vencer este mês.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {enrichedMonthInstallments.map((inst) => (
                        <div
                          key={inst.id}
                          className="bg-card border border-border p-3.5 rounded-xl flex items-center justify-between"
                        >
                          <div className="flex items-center gap-2.5">
                            <button
                              aria-label={'Pagamento da fatura · ' + inst.purchaseDesc}
                              aria-pressed={inst.status === 'paid'}
                              onClick={() => toggleInstallmentStatus(inst.id, inst.status)}
                              className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${
                                inst.status === 'paid'
                                  ? 'bg-success border-success text-white'
                                  : 'border-border bg-background text-transparent hover:border-accent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </button>
                            <div>
                              <span
                                className={`text-xs font-bold block ${inst.status === 'paid' ? 'line-through text-textMuted' : 'text-white'}`}
                              >
                                {inst.purchaseDesc}
                              </span>
                              <span className="text-[11px] text-textMuted flex items-center gap-1.5">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full bg-gradient-to-r ${inst.cardColor}`}
                                ></span>
                                {inst.cardName} •{' '}
                                {inst.isRecurrent
                                  ? 'Recorrente'
                                  : `Parc. ${inst.installment_number}/${inst.totalInstallments}`}
                              </span>
                            </div>
                          </div>
                          <div className="text-right flex items-center gap-3">
                            <div>
                              <span
                                className={`text-xs font-bold block ${inst.status === 'paid' ? 'text-textMuted' : 'text-white'}`}
                              >
                                R$ {inst.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              </span>
                              {inst.friendsAssigned.length > 0 && (
                                <span className="text-[11px] text-accent font-medium block">
                                  Sua fatia: R${' '}
                                  {inst.ownerShare.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                              )}
                            </div>
                            {inst.isRecurrent && hasFutureInstallments(inst.purchase_id) && (
                              <button
                                onClick={() => handleDeactivateRecurrence(inst.purchase_id)}
                                className="p-1.5 text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg transition-all"
                                title="Desativar Recorrência"
                              >
                                <AlertCircle className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'reports' && (
              <>
                <MatchBill key={period + selectedReportCardId} sum={totalFaturasMese} />
                <Forecast
                  ledger={{ ...ledger, installments, installment_friends: installmentFriends }}
                  card={selectedReportCardId}
                  month={selectedMonth}
                  year={selectedYear}
                />
              </>
            )}
            {activeTab === 'reports' && (
              <details className="mt-5">
                <summary>Histórico de recebimentos da conta</summary>
                {[...receipts]
                  .sort((a, b) => b.created_at.localeCompare(a.created_at))
                  .map((r) => (
                    <p key={r.id}>
                      {new Date(r.created_at).toLocaleDateString('pt-BR')} ·{' '}
                      {
                        friends.find(
                          (f) => f.id === installmentFriends.find((s) => s.id === r.share_id)?.friend_id,
                        )?.name
                      }{' '}
                      · {money(Math.round(r.delta * 100))}
                    </p>
                  ))}
              </details>
            )}
          </fieldset>
          {activeTab === 'reports' && session && !verified && (
            <SecondFactor
              done={() => {
                setVerified(true)
                triggerNotification('Autenticador ativado.')
              }}
            />
          )}
        </main>

        {/* BOTTOM NAVIGATION BAR (FIXA PARA MOBILE) */}
      </div>
    </div>
  )
}
