import { CreditCard, Users, ReceiptText, ChevronRight, Check } from 'lucide-react'
type Props = {
  card: boolean
  people: number
  onCard: () => void
  onPerson: () => void
  onPurchase: (batch: boolean) => void
}
export function FirstInvoice({ card, people, onCard, onPerson, onPurchase }: Props) {
  return (
    <section aria-label="Primeiros passos" className="first-invoice animate-slide-up">
      <div>
        <small>PRIMEIROS PASSOS</small>
        <h2>{card ? 'Sua primeira fatura' : 'Cadastre seu cartão'}</h2>
        <p>
          {card
            ? 'Escolha uma compra avulsa ou lance o extrato em sequência.'
            : 'Tenha em mãos o limite, o fechamento e o vencimento. Não precisamos do número do cartão.'}
        </p>
      </div>
      <div>
        <button onClick={onCard} disabled={card}>
          <CreditCard />
          <span>{card ? 'Cartão cadastrado' : 'Adicionar cartão'}</span>
          {card ? <Check /> : <ChevronRight />}
        </button>
        <button onClick={onPerson}>
          <Users />
          <span>
            {people ? 'Adicionar outra pessoa' : 'Adicionar uma pessoa'}
            <small>{people ? people + ' no cadastro' : 'Opcional para compras pessoais'}</small>
          </span>
          <ChevronRight />
        </button>
        {card && (
          <>
            <button onClick={() => onPurchase(true)}>
              <ReceiptText />
              <span>
                Conferir minha fatura<small>Compras antigas, parcelas e CSV</small>
              </span>
              <ChevronRight />
            </button>
            <button onClick={() => onPurchase(false)}>Lançar só uma compra</button>
          </>
        )}
      </div>
    </section>
  )
}
