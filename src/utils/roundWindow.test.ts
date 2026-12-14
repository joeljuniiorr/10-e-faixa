import { describe, expect, it } from 'vitest'
import type { Round } from '../data/round'
import { computeRoundWindow } from './roundWindow'

// Jogo segunda 21/12/2026 20h em São Paulo (23h UTC).
const round: Round = {
  id: 'r1',
  groupId: 'g1',
  scheduledAt: '2026-12-21T23:00:00Z',
  endsAt: '2026-12-22T00:00:00Z',
  confirmationOpensAt: '2026-12-16T00:00:00Z',
  confirmationClosesAt: '2026-12-21T19:00:00Z',
  resultsOpenAt: '2026-12-22T00:00:00Z',
  evaluationClosesAt: '2026-12-23T00:00:00Z',
  evaluationClosedAt: null,
  status: 'scheduled',
}

describe('computeRoundWindow', () => {
  it('antes de abrir: mostra quando as confirmações abrem, com horário real', () => {
    const window = computeRoundWindow(round, new Date('2026-12-15T12:00:00Z'))
    expect(window.confirmationWindowStatus).toBe('not-started')
    expect(window.confirmationStatusText).toBe('Confirmações ainda não abertas')
    expect(window.confirmationDeadlineText).toBe('As confirmações abrem terça-feira, 15/12 às 21h.')
    expect(window.canBuildLineup).toBe(true)
    expect(window.evaluationStatusText).toBe('As avaliações estarão disponíveis após o jogo.')
  })

  it('confirmação aberta: prazo com dia e hora', () => {
    const window = computeRoundWindow(round, new Date('2026-12-18T12:00:00Z'))
    expect(window.isConfirmationOpen).toBe(true)
    expect(window.confirmationDeadlineText).toBe(
      'Você pode responder ou alterar sua escolha até segunda-feira, 21/12 às 16h.',
    )
  })

  it('depois do jogo: placar e notas abertos, times travados', () => {
    const window = computeRoundWindow(round, new Date('2026-12-22T01:00:00Z'))
    expect(window.confirmationStatusText).toBe('Confirmações encerradas')
    expect(window.confirmationDeadlineText).toBe('O prazo de confirmação encerrou segunda-feira, 21/12 às 16h.')
    expect(window.canBuildLineup).toBe(false)
    expect(window.isResultsOpen).toBe(true)
    expect(window.isEvaluationOpen).toBe(true)
  })

  it('votação encerrada pelo admin fecha as notas', () => {
    const window = computeRoundWindow(
      { ...round, evaluationClosedAt: '2026-12-22T02:00:00Z' },
      new Date('2026-12-22T03:00:00Z'),
    )
    expect(window.isEvaluationOpen).toBe(false)
    expect(window.evaluationStatusText).toBe('A janela de avaliação está encerrada.')
  })

  it('rodada cancelada não recebe confirmação nem placar', () => {
    const window = computeRoundWindow({ ...round, status: 'cancelled' }, new Date('2026-12-22T01:00:00Z'))
    expect(window.isConfirmationOpen).toBe(false)
    expect(window.isResultsOpen).toBe(false)
    expect(window.confirmationDeadlineText).toBe('Esta rodada não recebe mais confirmações.')
  })

  it('sem rodada: tudo fechado', () => {
    const window = computeRoundWindow(null)
    expect(window.isConfirmationOpen).toBe(false)
    expect(window.canBuildLineup).toBe(false)
    expect(window.evaluationStatusText).toBe('Não há uma rodada ativa para avaliação.')
  })
})
