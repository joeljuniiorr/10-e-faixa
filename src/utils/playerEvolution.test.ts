import { describe, expect, it } from 'vitest'
import {
  niceMax,
  normalizeHistory,
  summarizeEvolution,
  type PlayerHistoryRow,
} from './playerEvolution'

function row(
  index: number,
  team: 'blue' | 'black',
  blue: number,
  black: number,
  goals: number,
  assists: number,
  rating: string | null,
): PlayerHistoryRow {
  return {
    round_id: `r${index}`,
    scheduled_at: `2026-11-0${index}T23:00:00Z`,
    team,
    position: 'line',
    blue_score: blue,
    black_score: black,
    goals,
    assists,
    goalkeeper_saves: 0,
    average_rating: rating,
    ratings_count: rating ? 4 : 1,
  }
}

describe('evolução do jogador', () => {
  const history = normalizeHistory([
    row(1, 'blue', 3, 1, 1, 0, '6.00'),
    row(2, 'black', 2, 2, 0, 1, '6.50'),
    row(3, 'blue', 0, 1, 0, 0, '6.00'),
    row(4, 'black', 1, 4, 2, 1, '8.00'),
    row(5, 'blue', 5, 2, 1, 1, null),
    row(6, 'blue', 4, 3, 0, 0, '8.50'),
    row(7, 'black', 3, 3, 1, 0, '8.20'),
  ])

  it('calcula o resultado do ponto de vista do jogador', () => {
    expect(history.map((round) => round.outcome)).toEqual([
      'win', 'draw', 'loss', 'win', 'win', 'win', 'draw',
    ])
    expect(history[3].average).toBe(8)
  })

  it('resume aproveitamento, notas, gols e forma', () => {
    const summary = summarizeEvolution(history)
    expect(summary.matches).toBe(7)
    // 4 vitórias (12 pontos) + 2 empates (2) = 14 de 21
    expect(summary.pointsRate).toBe(67)
    expect(summary.bestRating).toBe(8.5)
    expect(summary.ratingAverage).toBeCloseTo(7.2, 1)
    expect(summary.goalsPerMatch).toBeCloseTo(5 / 7)
    expect(summary.goalInvolvements).toBe(8)
    expect(summary.form).toEqual(['loss', 'win', 'win', 'win', 'draw'])
    // últimas 3 notas (8, 8.5, 8.2) x 3 anteriores (6, 6.5, 6)
    expect(summary.ratingTrend).toBe(2.1)
  })

  it('sem jogos, tudo zerado', () => {
    const summary = summarizeEvolution([])
    expect(summary.pointsRate).toBe(0)
    expect(summary.ratingAverage).toBeNull()
    expect(summary.ratingTrend).toBeNull()
  })

  it('teto do eixo', () => {
    expect(niceMax(0)).toBe(1)
    expect(niceMax(2)).toBe(2)
    expect(niceMax(3)).toBe(4)
    expect(niceMax(7)).toBe(8)
  })
})
