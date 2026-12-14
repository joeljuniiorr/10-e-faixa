import { describe, expect, it } from 'vitest'
import type { PlayerRoundHistory } from './playerEvolution'
import { ratePlayer, tierFor } from './playerRating'

function round(
  index: number,
  overrides: Partial<PlayerRoundHistory> = {},
): PlayerRoundHistory {
  return {
    roundId: `r${index}`,
    scheduledAt: `2026-11-0${index}T23:00:00Z`,
    team: 'blue',
    position: 'line',
    goals: 0,
    assists: 0,
    saves: 0,
    goalsAgainst: 3,
    outcome: 'draw',
    scoreLabel: '3 x 3',
    average: null,
    ...overrides,
  }
}

describe('overall do jogador', () => {
  it('sem jogos, carta de estreante', () => {
    const rating = ratePlayer([])
    expect(rating.overall).toBe(58)
    expect(rating.tier).toBe('bronze')
  })

  it('artilheiro que ganha e tem nota alta fica acima de quem não marca', () => {
    const star = ratePlayer(
      Array.from({ length: 8 }, (_, index) =>
        round(index, { goals: 2, assists: 1, outcome: 'win', average: 8.5, goalsAgainst: 2 }),
      ),
    )
    const quiet = ratePlayer(
      Array.from({ length: 8 }, (_, index) =>
        round(index, { outcome: 'loss', average: 5.5, goalsAgainst: 5 }),
      ),
    )

    expect(star.overall).toBeGreaterThan(quiet.overall + 15)
    expect(star.attributes.fin).toBeGreaterThan(quiet.attributes.fin)
    expect(star.position).toBe('line')
    expect(['gold', 'legend']).toContain(star.tier)
  })

  it('um jogo só não vira lenda', () => {
    const lucky = ratePlayer([
      round(1, { goals: 5, assists: 3, outcome: 'win', average: 10, goalsAgainst: 0 }),
    ])
    expect(lucky.overall).toBeLessThan(75)
  })

  it('quem joga mais vezes no gol vira goleiro, e defesas pesam', () => {
    const keeper = ratePlayer(
      Array.from({ length: 6 }, (_, index) =>
        round(index, { position: 'goalkeeper', saves: 7, goalsAgainst: 2, outcome: 'win', average: 8 }),
      ),
    )
    expect(keeper.position).toBe('goalkeeper')
    expect(keeper.attributes.def).toBeGreaterThan(80)
  })

  it('faixas da carta', () => {
    expect(tierFor(64)).toBe('bronze')
    expect(tierFor(65)).toBe('silver')
    expect(tierFor(75)).toBe('gold')
    expect(tierFor(85)).toBe('legend')
  })
})
