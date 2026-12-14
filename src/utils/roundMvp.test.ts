import { describe, expect, it } from 'vitest'
import { formatRating, pickRoundMvp, statsLine } from './roundMvp'

const assignments = [
  { playerId: 'a', team: 'blue' as const },
  { playerId: 'b', team: 'blue' as const },
  { playerId: 'c', team: 'black' as const },
  { playerId: 'd', team: 'black' as const },
]
const result = { blueScore: 3, blackScore: 2 }

describe('craque da rodada', () => {
  it('maior nota vence', () => {
    const mvp = pickRoundMvp(
      [
        { playerId: 'a', average: 7.5, ratingsCount: 5 },
        { playerId: 'c', average: 8.67, ratingsCount: 4 },
        { playerId: 'b', average: null, ratingsCount: 2 },
      ],
      [{ playerId: 'a', goals: 3, assists: 0, saves: 0 }],
      assignments,
      result,
    )

    expect(mvp?.reason).toBe('rating')
    expect(mvp?.podium.map((p) => p.playerId)).toEqual(['c', 'a'])
    expect(mvp?.podium[0].outcome).toBe('loss')
  })

  it('empate na nota desempata pelas estatísticas', () => {
    const mvp = pickRoundMvp(
      [
        { playerId: 'a', average: 8, ratingsCount: 3 },
        { playerId: 'c', average: 8, ratingsCount: 3 },
      ],
      [{ playerId: 'c', goals: 1, assists: 0, saves: 0 }],
      assignments,
      result,
    )

    // a: vitória (2) x c: gol (3) + derrota (0)
    expect(mvp?.podium[0].playerId).toBe('c')
  })

  it('sem notas suficientes, vale o destaque nas estatísticas', () => {
    const mvp = pickRoundMvp(
      [{ playerId: 'a', average: null, ratingsCount: 1 }],
      [
        { playerId: 'b', goals: 1, assists: 2, saves: 0 },
        { playerId: 'd', goals: 0, assists: 0, saves: 6 },
      ],
      assignments,
      result,
    )

    expect(mvp?.reason).toBe('stats')
    // b: 3 + 4 + vitória 2 = 9; d: 3 + 0 = 3
    expect(mvp?.podium.map((p) => p.playerId)).toEqual(['b', 'd'])
  })

  it('sem nada lançado, não tem craque', () => {
    expect(pickRoundMvp([], [], assignments, null)).toBeNull()
  })

  it('textos', () => {
    expect(formatRating(8.666)).toBe('8,7')
    expect(statsLine({ goals: 2, assists: 1, saves: 0 })).toBe('2 gols · 1 assistência')
    expect(statsLine({ goals: 0, assists: 0, saves: 0 })).toBe('')
  })
})
