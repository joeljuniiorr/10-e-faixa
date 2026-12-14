import { describe, expect, it } from 'vitest'
import { computeAchievements, countUnlocked, latestUnlocks } from './achievements'
import type { PlayerRoundHistory } from './playerEvolution'

const round = (index: number, over: Partial<PlayerRoundHistory> = {}): PlayerRoundHistory => ({
  roundId: `r${index}`,
  scheduledAt: new Date(Date.UTC(2026, 9, 1 + index * 7, 23)).toISOString(),
  team: 'blue',
  position: 'line',
  goals: 0,
  assists: 0,
  saves: 0,
  goalsAgainst: 2,
  outcome: 'loss',
  scoreLabel: '1 x 2',
  average: 6,
  ...over,
})

const byId = (history: PlayerRoundHistory[]) =>
  Object.fromEntries(computeAchievements(history).map((achievement) => [achievement.id, achievement]))

describe('conquistas', () => {
  it('sem jogos, tudo bloqueado e com a primeira meta', () => {
    const all = computeAchievements([])
    expect(countUnlocked(all)).toBe(0)
    expect(byId([]).artilheiro.description).toBe('0 gols de 5 para Bronze')
  })

  it('sobe de nível pelos totais', () => {
    const history = Array.from({ length: 6 }, (_, index) => round(index, { goals: 1, outcome: 'win' }))
    const achievements = byId(history)
    expect(achievements.artilheiro.level).toBe('bronze')
    expect(achievements.artilheiro.progress).toEqual({ current: 6, target: 25 })
    expect(achievements.vencedor.level).toBe('bronze')
    expect(achievements.fiel.level).toBe('bronze')
    expect(achievements.garcom.level).toBeNull()
    expect(achievements.embalado.level).not.toBeNull()
    expect(achievements.invicto.level).not.toBeNull()
  })

  it('reconhece feitos de um jogo e a data em que aconteceram', () => {
    const history = [
      round(0),
      round(1, { goals: 3, assists: 1, average: 9.2, outcome: 'win' }),
      round(2, { position: 'goalkeeper', goalsAgainst: 0, saves: 12, outcome: 'win' }),
    ]
    const achievements = byId(history)
    expect(achievements['hat-trick'].firstAt).toBe(history[1].scheduledAt)
    expect(achievements.dobradinha.level).toBe('gold')
    expect(achievements.show.level).toBe('gold')
    expect(achievements.muralha.firstAt).toBe(history[2].scheduledAt)
    expect(achievements['nota-maxima'].level).toBe('gold')
    expect(achievements.paredao.level).toBe('bronze')
    expect(achievements.embalado.level).toBeNull()
  })

  it('sequências precisam ser seguidas', () => {
    const history = [
      round(0, { outcome: 'win' }),
      round(1, { outcome: 'win' }),
      round(2, { outcome: 'loss' }),
      round(3, { outcome: 'win' }),
    ]
    expect(byId(history).embalado.level).toBeNull()
  })

  it('aponta o que foi conquistado no último jogo', () => {
    const history = [
      ...Array.from({ length: 4 }, (_, index) => round(index, { goals: 1 })),
      round(4, { goals: 3 }),
    ]
    expect(latestUnlocks(history).map((achievement) => achievement.id).sort()).toEqual(
      ['artilheiro', 'fiel', 'hat-trick'],
    )
    expect(latestUnlocks([])).toEqual([])
  })
})
