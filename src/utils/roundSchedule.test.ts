import { describe, expect, it } from 'vitest'
import {
  buildCancelShareText,
  buildRescheduleShareText,
  formatDurationLabel,
  formatHourLabel,
  formatRoundMoment,
  formatRoundTimeRange,
  formatWeeklySchedule,
  normalizeScheduleRounds,
  rescheduleBounds,
  toZonedInputValue,
  upcomingCancelledRounds,
  zonedInputToIso,
} from './roundSchedule'

describe('roundSchedule', () => {
  it('formata horas e a agenda semanal', () => {
    expect(formatHourLabel('20:00:00')).toBe('20h')
    expect(formatHourLabel('19:30')).toBe('19h30')
    expect(
      formatWeeklySchedule({ weekday: 1, time: '20:00:00', durationMinutes: 60, timeZone: 'America/Sao_Paulo' }),
    ).toBe('Toda segunda, das 20h às 21h')
    expect(
      formatWeeklySchedule({ weekday: 6, time: '23:30', durationMinutes: 90, timeZone: 'America/Sao_Paulo' }),
    ).toBe('Todo sábado, das 23h30 às 1h')
    expect(formatDurationLabel(45)).toBe('45 min')
    expect(formatDurationLabel(90)).toBe('1h30')
    expect(formatDurationLabel(120)).toBe('2h')
  })

  it('mostra data e hora no fuso do grupo', () => {
    // 21/12/2026 23:00 UTC = segunda 20h em São Paulo
    expect(formatRoundMoment('2026-12-21T23:00:00Z')).toBe('segunda-feira, 21/12 às 20h')
    expect(formatRoundTimeRange('2026-12-21T23:00:00Z', '2026-12-22T00:30:00Z')).toBe('20h às 21h30')
  })

  it('converte o campo de data e hora de ida e volta', () => {
    expect(toZonedInputValue('2026-12-21T23:00:00Z')).toBe('2026-12-21T20:00')
    expect(zonedInputToIso('2026-12-22T19:30')).toBe('2026-12-22T22:30:00.000Z')
    expect(zonedInputToIso('2026-12-22')).toBeNull()
  })

  it('limita a remarcação a 3 dias da data original e ao futuro', () => {
    const bounds = rescheduleBounds(
      { scheduledAt: '2026-12-22T23:00:00Z', originalScheduledAt: '2026-12-21T23:00:00Z' },
      new Date('2026-12-20T12:00:00Z'),
    )
    expect(bounds.min).toBe('2026-12-20T09:15')
    expect(bounds.max).toBe('2026-12-24T20:00')
  })

  it('separa os jogos cancelados que ainda viriam', () => {
    const rounds = normalizeScheduleRounds([
      { id: 'b', scheduled_at: '2026-12-28T23:00:00Z', ends_at: '2026-12-29T00:00:00Z', status: 'scheduled', cancel_reason: null, original_scheduled_at: null },
      { id: 'a', scheduled_at: '2026-12-21T23:00:00Z', ends_at: '2026-12-22T00:00:00Z', status: 'cancelled', cancel_reason: 'Feriado', original_scheduled_at: null },
      { id: 'old', scheduled_at: '2026-12-14T23:00:00Z', ends_at: '2026-12-15T00:00:00Z', status: 'cancelled', cancel_reason: 'Chuva', original_scheduled_at: null },
    ])
    expect(rounds.map((round) => round.id)).toEqual(['old', 'a', 'b'])
    expect(upcomingCancelledRounds(rounds, new Date('2026-12-20T12:00:00Z')).map((round) => round.id)).toEqual(['a'])
  })

  it('monta os avisos para o WhatsApp', () => {
    expect(
      buildCancelShareText({
        groupName: 'Futebol da Raça',
        roundAt: '2026-12-21T23:00:00Z',
        reason: 'Feriado',
        nextRoundAt: '2026-12-28T23:00:00Z',
      }),
    ).toBe(
      '*Futebol da Raça*\n🚫 Sem jogo segunda-feira, 21/12 às 20h.\nMotivo: Feriado\n\n⚽ Próximo jogo: segunda-feira, 28/12 às 20h.',
    )
    expect(
      buildRescheduleShareText({
        groupName: 'Futebol da Raça',
        originalAt: '2026-12-21T23:00:00Z',
        newAt: '2026-12-22T23:00:00Z',
      }),
    ).toContain('Agora é terça-feira, 22/12 às 20h.')
  })
})
