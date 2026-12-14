import { describe, expect, it } from 'vitest'
import {
  dueReminders,
  formatMoment,
  recipientsFor,
  reminderMessage,
  type ReminderRound,
} from './logic'

// Jogo segunda 21/12/2026 20h (SP). Lista abre terça 15/12 21h, fecha segunda 16h.
const round: ReminderRound = {
  id: 'r1',
  group_id: 'g1',
  scheduled_at: '2026-12-21T23:00:00Z',
  confirmation_opens_at: '2026-12-16T00:00:00Z',
  confirmation_closes_at: '2026-12-21T19:00:00Z',
  status: 'scheduled',
  cancelled_at: null,
  cancel_reason: null,
}

const kinds = (now: string, rounds = [round]) =>
  dueReminders(rounds, new Date(now)).map((item) => item.kind)

describe('dueReminders', () => {
  it('avisa que a lista abriu nas primeiras horas', () => {
    expect(kinds('2026-12-16T00:10:00Z')).toEqual(['lista-aberta'])
    expect(kinds('2026-12-16T04:00:00Z')).toEqual([])
  })

  it('última chamada nas 6 horas antes de fechar', () => {
    expect(kinds('2026-12-21T13:30:00Z')).toEqual(['ultima-chamada'])
    expect(kinds('2026-12-21T19:00:00Z')).toEqual([])
    expect(kinds('2026-12-21T12:00:00Z')).toEqual([])
  })

  it('avisa cancelamento recente de jogo futuro', () => {
    const cancelled = { ...round, status: 'cancelled', cancelled_at: '2026-12-20T12:00:00Z', cancel_reason: 'Chuva' }
    expect(kinds('2026-12-20T13:00:00Z', [cancelled])).toEqual(['cancelado'])
    expect(kinds('2026-12-20T20:00:00Z', [cancelled])).toEqual([])
  })

  it('rodada encerrada não gera aviso', () => {
    expect(kinds('2026-12-21T13:30:00Z', [{ ...round, status: 'finalized' }])).toEqual([])
  })
})

describe('recipientsFor', () => {
  it('última chamada só para quem não respondeu', () => {
    expect(recipientsFor('ultima-chamada', ['a', 'b', 'c'], new Set(['b']))).toEqual(['a', 'c'])
    expect(recipientsFor('lista-aberta', ['a', 'b'], new Set(['b']))).toEqual(['a', 'b'])
  })
})

describe('mensagens', () => {
  it('formata o horário do jogo no fuso do grupo', () => {
    expect(formatMoment('2026-12-21T23:00:00Z', 'America/Sao_Paulo')).toBe('segunda, 21/12 às 20h')
    expect(formatMoment('2026-12-21T22:30:00Z', 'America/Sao_Paulo')).toBe('segunda, 21/12 às 19h30')
  })

  it('monta os textos de cada aviso', () => {
    const now = new Date('2026-12-21T16:00:00Z')
    expect(reminderMessage({ round, kind: 'lista-aberta' }, 'Futebol da Raça', 'America/Sao_Paulo', now)).toMatchObject({
      title: 'Lista aberta: Futebol da Raça',
      body: 'Jogo segunda, 21/12 às 20h. Toque para dizer se vai.',
    })
    expect(reminderMessage({ round, kind: 'ultima-chamada' }, 'Futebol da Raça', 'America/Sao_Paulo', now).body).toBe(
      'A lista do jogo de segunda, 21/12 às 20h fecha em 3 horas.',
    )
    const cancelled = { ...round, status: 'cancelled', cancel_reason: 'Feriado' }
    expect(reminderMessage({ round: cancelled, kind: 'cancelado' }, 'Futebol da Raça', 'America/Sao_Paulo', now)).toMatchObject({
      title: 'Sem jogo: Futebol da Raça',
      body: 'O jogo de segunda, 21/12 às 20h foi cancelado. Motivo: Feriado.',
    })
  })
})
