import { describe, expect, it } from 'vitest'
import {
  aggregateSeasonStats,
  buildHighlightsShareText,
  rankingPeriods,
  seasonHighlights,
  zonedMonthKey,
  type SeasonRound,
} from './rankingSeason'

const members = [
  { id: 'a', name: 'Ana' },
  { id: 'b', name: 'Bruno' },
  { id: 'c', name: 'Caio' },
]

function round(
  blueScore: number,
  blackScore: number,
  players: SeasonRound['players'],
): SeasonRound {
  return { blueScore, blackScore, players }
}

describe('zonedMonthKey', () => {
  it('usa o fuso do grupo: 31/12 às 23h em São Paulo ainda é dezembro', () => {
    expect(zonedMonthKey('2027-01-01T02:00:00Z')).toBe('2026-12')
    expect(zonedMonthKey('2027-01-01T03:00:00Z')).toBe('2027-01')
  })
})

describe('rankingPeriods', () => {
  it('monta geral, ano, mês atual e mês passado', () => {
    const periods = rankingPeriods(new Date('2026-12-14T15:00:00Z'))
    expect(periods.map((period) => period.label)).toEqual([
      'Geral',
      '2026',
      'Dezembro',
      'Novembro',
    ])
    const [all, year, month, lastMonth] = periods
    expect(all.includes('2019-03')).toBe(true)
    expect(year.includes('2026-01')).toBe(true)
    expect(year.includes('2025-12')).toBe(false)
    expect(month.includes('2026-12')).toBe(true)
    expect(month.includes('2026-11')).toBe(false)
    expect(lastMonth.includes('2026-11')).toBe(true)
    expect(month.phrase).toBe('de dezembro de 2026')
  })

  it('em janeiro, o mês passado é dezembro do ano anterior', () => {
    const lastMonth = rankingPeriods(new Date('2027-01-10T15:00:00Z'))[3]
    expect(lastMonth.label).toBe('Dezembro')
    expect(lastMonth.includes('2026-12')).toBe(true)
    expect(lastMonth.title).toBe('Dezembro de 2026')
  })
})

describe('aggregateSeasonStats', () => {
  it('soma jogos, resultado e números só dos mensalistas', () => {
    const stats = aggregateSeasonStats(members, [
      round(3, 1, [
        { playerId: 'a', team: 'blue', goals: 2, assists: 0, goalkeeperSaves: 0 },
        { playerId: 'b', team: 'black', goals: 1, assists: 0, goalkeeperSaves: 4 },
        { playerId: 'avulso', team: 'blue', goals: 1, assists: 0, goalkeeperSaves: 0 },
      ]),
      round(2, 2, [
        { playerId: 'a', team: 'black', goals: 0, assists: 1, goalkeeperSaves: 0 },
        { playerId: 'b', team: 'blue', goals: 2, assists: 0, goalkeeperSaves: 0 },
      ]),
    ])

    const byId = new Map(stats.map((item) => [item.playerId, item]))
    expect(stats).toHaveLength(3)
    expect(byId.get('a')).toMatchObject({
      matchesPlayed: 2,
      wins: 1,
      draws: 1,
      losses: 0,
      goals: 2,
      assists: 1,
    })
    expect(byId.get('b')).toMatchObject({
      matchesPlayed: 2,
      wins: 0,
      draws: 1,
      losses: 1,
      goals: 3,
      goalkeeperSaves: 4,
    })
    expect(byId.get('c')).toMatchObject({ matchesPlayed: 0, goals: 0 })
  })
})

describe('seasonHighlights', () => {
  it('traz o líder de cada categoria e conta empates', () => {
    const stats = aggregateSeasonStats(members, [
      round(1, 0, [
        { playerId: 'a', team: 'blue', goals: 1, assists: 0, goalkeeperSaves: 0 },
        { playerId: 'c', team: 'blue', goals: 0, assists: 0, goalkeeperSaves: 0 },
        { playerId: 'b', team: 'black', goals: 0, assists: 0, goalkeeperSaves: 3 },
      ]),
    ])

    const highlights = seasonHighlights(stats)
    expect(highlights.map((item) => item.category)).toEqual([
      'goals',
      'goalkeeperSaves',
      'wins',
    ])
    expect(highlights[0]).toMatchObject({
      playerName: 'Ana',
      valueLabel: '1 gol',
      tiedWith: 0,
    })
    expect(highlights[2]).toMatchObject({
      playerName: 'Ana',
      valueLabel: '1 vitória',
      tiedWith: 1,
    })
  })

  it('fica vazio quando ninguém jogou', () => {
    expect(seasonHighlights(aggregateSeasonStats(members, []))).toEqual([])
  })
})

describe('buildHighlightsShareText', () => {
  it('monta a mensagem do WhatsApp com período e empates', () => {
    const period = rankingPeriods(new Date('2026-12-14T15:00:00Z'))[2]
    const text = buildHighlightsShareText(
      'Futebol da Raça',
      period,
      [
        {
          category: 'goals',
          title: 'Artilheiro',
          icon: '⚽',
          playerId: 'a',
          playerName: 'Ana',
          value: 5,
          valueLabel: '5 gols',
          tiedWith: 2,
        },
      ],
      2,
    )
    expect(text).toContain('*Destaques de dezembro de 2026*')
    expect(text).toContain('Futebol da Raça · 2 rodadas')
    expect(text).toContain('⚽ Artilheiro: Ana, 5 gols (+2 empatados)')
  })
})
