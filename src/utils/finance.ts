/**
 * Regras do financeiro do grupo: valores em centavos, meses no formato
 * "AAAA-MM-01" (igual ao banco) e a situação de cada mensalista.
 */

export type PaymentStatus = 'paid' | 'exempt'

export type MonthlyPayment = {
  playerId: string
  referenceMonth: string
  status: PaymentStatus
  amountCents: number
}

export type CashEntry = {
  id: string
  kind: 'in' | 'out'
  amountCents: number
  description: string
  occurredOn: string
}

export type FinanceSettings = {
  monthlyFeeCents: number
  dueDay: number
  pixKey: string | null
  /** Quanto o avulso paga por jogo (0 = não cobra). */
  guestFeeCents: number
}

export type MemberMonthSituation =
  | 'paid'
  | 'exempt'
  | 'pending'
  | 'late'

export const defaultFinanceSettings: FinanceSettings = {
  monthlyFeeCents: 0,
  dueDay: 10,
  pixKey: null,
  guestFeeCents: 0,
}

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

/** 1234 -> "R$ 12,34" (troca o espaço especial por espaço comum). */
export function formatCents(cents: number): string {
  return brlFormatter.format(cents / 100).replace(/\u00a0/g, ' ')
}

/**
 * Lê o que a pessoa digitou ("90", "90,50", "R$ 1.200,00", "12.5")
 * e devolve centavos. Retorna null se não for um valor válido.
 */
export function parseBrlToCents(input: string): number | null {
  const cleaned = input.replace(/R\$/gi, '').replace(/\s/g, '')

  if (!cleaned) {
    return null
  }

  let normalized: string

  if (cleaned.includes(',')) {
    // Formato brasileiro: ponto separa milhar, vírgula separa centavos.
    normalized = cleaned.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // "1.200" = mil e duzentos
    normalized = cleaned.replace(/\./g, '')
  } else {
    normalized = cleaned
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null
  }

  return Math.round(Number(normalized) * 100)
}

/** Centavos -> texto para o campo do formulário ("90,00"). */
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',')
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Mês da data (no fuso do aparelho) no formato do banco: "2026-12-01". */
export function monthKeyFromDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-01`
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(year, month - 1 + delta, 1)
  return monthKeyFromDate(date)
}

const monthNames = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

/** "2026-12-01" -> "dezembro de 2026" */
export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number)
  return `${monthNames[month - 1]} de ${year}`
}

/** "2026-12-07" -> "07/12" */
export function formatShortDate(isoDate: string): string {
  const [, month, day] = isoDate.split('-')
  return `${day}/${month}`
}

/** Hoje no formato "AAAA-MM-DD" (fuso do aparelho). */
export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * Situação de um mensalista no mês:
 * pago/isento quando há registro; senão "atrasado" se o vencimento
 * daquele mês já passou, ou "em aberto" se ainda não venceu.
 */
export function memberSituation(
  payment: MonthlyPayment | undefined,
  monthKey: string,
  dueDay: number,
  now: Date = new Date(),
): MemberMonthSituation {
  if (payment) {
    return payment.status
  }

  const [year, month] = monthKey.split('-').map(Number)
  const dueDate = new Date(year, month - 1, dueDay, 23, 59, 59)

  return now.getTime() > dueDate.getTime() ? 'late' : 'pending'
}

export const situationLabels: Record<MemberMonthSituation, string> = {
  paid: 'Pago',
  exempt: 'Isento',
  pending: 'Em aberto',
  late: 'Atrasado',
}

export type MonthSummary = {
  paidCount: number
  exemptCount: number
  openCount: number
  /** Quanto entrou de mensalidade no mês. */
  receivedCents: number
  /** Quanto ainda falta receber (em aberto x valor da mensalidade). */
  missingCents: number
  cashInCents: number
  cashOutCents: number
}

export function summarizeMonth(
  playerIds: string[],
  payments: MonthlyPayment[],
  entries: CashEntry[],
  monthKey: string,
  monthlyFeeCents: number,
): MonthSummary {
  const monthPayments = new Map(
    payments
      .filter((payment) => payment.referenceMonth === monthKey)
      .map((payment) => [payment.playerId, payment]),
  )

  let paidCount = 0
  let exemptCount = 0
  let openCount = 0

  for (const playerId of playerIds) {
    const payment = monthPayments.get(playerId)

    if (payment?.status === 'paid') {
      paidCount += 1
    } else if (payment?.status === 'exempt') {
      exemptCount += 1
    } else {
      openCount += 1
    }
  }

  // Conta o que entrou mesmo de quem saiu do grupo depois.
  const receivedCents = [...monthPayments.values()].reduce(
    (total, payment) =>
      payment.status === 'paid' ? total + payment.amountCents : total,
    0,
  )

  const monthPrefix = monthKey.slice(0, 7)
  const monthEntries = entries.filter((entry) =>
    entry.occurredOn.startsWith(monthPrefix),
  )

  return {
    paidCount,
    exemptCount,
    openCount,
    receivedCents,
    missingCents: openCount * monthlyFeeCents,
    cashInCents: sumEntries(monthEntries, 'in'),
    cashOutCents: sumEntries(monthEntries, 'out'),
  }
}

function sumEntries(entries: CashEntry[], kind: CashEntry['kind']): number {
  return entries
    .filter((entry) => entry.kind === kind)
    .reduce((total, entry) => total + entry.amountCents, 0)
}

/** Saldo do caixa desde sempre: mensalidades pagas + entradas - saídas. */
export function cashBalance(
  payments: MonthlyPayment[],
  entries: CashEntry[],
): number {
  const fromPayments = payments.reduce(
    (total, payment) =>
      payment.status === 'paid' ? total + payment.amountCents : total,
    0,
  )

  return fromPayments + sumEntries(entries, 'in') - sumEntries(entries, 'out')
}

/** Texto para cobrar no WhatsApp quem ainda não pagou o mês. */
export function buildChargeShareText(options: {
  groupName: string
  monthKey: string
  monthlyFeeCents: number
  dueDay: number
  pixKey: string | null
  openPlayerNames: string[]
}): string {
  const {
    groupName,
    monthKey,
    monthlyFeeCents,
    dueDay,
    pixKey,
    openPlayerNames,
  } = options

  const lines = [
    `💰 *${groupName}* · mensalidade de ${formatMonthLabel(monthKey)}`,
  ]

  if (monthlyFeeCents > 0) {
    lines.push(`Valor: ${formatCents(monthlyFeeCents)} · vence dia ${dueDay}`)
  }

  if (openPlayerNames.length === 0) {
    lines.push('', 'Todo mundo em dia! ✅')
  } else {
    lines.push('', `Ainda falta (${openPlayerNames.length}):`)
    openPlayerNames.forEach((name) => lines.push(`• ${name}`))
  }

  if (pixKey && openPlayerNames.length > 0) {
    lines.push('', `Pix: ${pixKey}`)
  }

  return lines.join('\n')
}
