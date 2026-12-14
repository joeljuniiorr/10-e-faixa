import { describe, expect, it } from 'vitest'
import {
  buildChargeShareText,
  cashBalance,
  centsToInput,
  formatCents,
  formatMonthLabel,
  memberSituation,
  monthKeyFromDate,
  parseBrlToCents,
  shiftMonth,
  summarizeMonth,
  type CashEntry,
  type MonthlyPayment,
} from './finance'

describe('valores em reais', () => {
  it('formata centavos em reais', () => {
    expect(formatCents(9000)).toBe('R$ 90,00')
    expect(formatCents(123456)).toBe('R$ 1.234,56')
  })

  it('entende o que a pessoa digita', () => {
    expect(parseBrlToCents('90')).toBe(9000)
    expect(parseBrlToCents('90,5')).toBe(9050)
    expect(parseBrlToCents('R$ 1.200,00')).toBe(120000)
    expect(parseBrlToCents('1.200')).toBe(120000)
    expect(parseBrlToCents('12.5')).toBe(1250)
    expect(parseBrlToCents('')).toBeNull()
    expect(parseBrlToCents('abc')).toBeNull()
    expect(parseBrlToCents('-5')).toBeNull()
  })

  it('volta centavos para o campo', () => {
    expect(centsToInput(9050)).toBe('90,50')
  })
})

describe('meses', () => {
  it('usa o primeiro dia do mês', () => {
    expect(monthKeyFromDate(new Date(2026, 11, 14))).toBe('2026-12-01')
  })

  it('anda entre meses e vira o ano', () => {
    expect(shiftMonth('2026-12-01', 1)).toBe('2027-01-01')
    expect(shiftMonth('2026-01-01', -1)).toBe('2025-12-01')
  })

  it('escreve o mês por extenso', () => {
    expect(formatMonthLabel('2026-03-01')).toBe('março de 2026')
  })
})

describe('situação do mensalista', () => {
  const paid: MonthlyPayment = {
    playerId: 'a',
    referenceMonth: '2026-12-01',
    status: 'paid',
    amountCents: 9000,
  }

  it('pago quando há registro', () => {
    expect(memberSituation(paid, '2026-12-01', 10)).toBe('paid')
  })

  it('em aberto antes do vencimento e atrasado depois', () => {
    expect(
      memberSituation(undefined, '2026-12-01', 10, new Date(2026, 11, 10, 20)),
    ).toBe('pending')
    expect(
      memberSituation(undefined, '2026-12-01', 10, new Date(2026, 11, 11, 8)),
    ).toBe('late')
  })
})

describe('resumo e caixa', () => {
  const payments: MonthlyPayment[] = [
    { playerId: 'a', referenceMonth: '2026-12-01', status: 'paid', amountCents: 9000 },
    { playerId: 'b', referenceMonth: '2026-12-01', status: 'exempt', amountCents: 0 },
    { playerId: 'a', referenceMonth: '2026-11-01', status: 'paid', amountCents: 8000 },
    // saiu do grupo, mas pagou: entra no caixa
    { playerId: 'z', referenceMonth: '2026-12-01', status: 'paid', amountCents: 9000 },
  ]
  const entries: CashEntry[] = [
    { id: '1', kind: 'out', amountCents: 30000, description: 'Quadra', occurredOn: '2026-12-07' },
    { id: '2', kind: 'in', amountCents: 2000, description: 'Avulso', occurredOn: '2026-12-07' },
    { id: '3', kind: 'out', amountCents: 5000, description: 'Bola', occurredOn: '2026-11-20' },
  ]

  it('resume o mês', () => {
    expect(
      summarizeMonth(['a', 'b', 'c', 'd'], payments, entries, '2026-12-01', 9000),
    ).toEqual({
      paidCount: 1,
      exemptCount: 1,
      openCount: 2,
      receivedCents: 18000,
      missingCents: 18000,
      cashInCents: 2000,
      cashOutCents: 30000,
    })
  })

  it('calcula o saldo de todos os meses', () => {
    // 9000 + 8000 + 9000 + 2000 - 30000 - 5000
    expect(cashBalance(payments, entries)).toBe(-7000)
  })
})

describe('cobrança no WhatsApp', () => {
  it('lista quem falta e a chave Pix', () => {
    const text = buildChargeShareText({
      groupName: 'Futebol da Raça',
      monthKey: '2026-12-01',
      monthlyFeeCents: 9000,
      dueDay: 10,
      pixKey: 'pix@raca.com',
      openPlayerNames: ['Caio', 'Davi'],
    })

    expect(text).toContain('mensalidade de dezembro de 2026')
    expect(text).toContain('R$ 90,00 · vence dia 10')
    expect(text).toContain('Ainda falta (2):\n• Caio\n• Davi')
    expect(text).toContain('Pix: pix@raca.com')
  })

  it('comemora quando todo mundo pagou', () => {
    const text = buildChargeShareText({
      groupName: 'Raça',
      monthKey: '2026-12-01',
      monthlyFeeCents: 0,
      dueDay: 10,
      pixKey: 'x',
      openPlayerNames: [],
    })

    expect(text).toContain('Todo mundo em dia!')
    expect(text).not.toContain('Pix')
  })
})
