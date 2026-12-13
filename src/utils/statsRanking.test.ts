import { describe, expect, it } from 'vitest'
import {
  buildRanking,
  formatCount,
  toCount,
  type PlayerSeasonStats,
} from './statsRanking'

function player(
  playerName: string,
  overrides: Partial<PlayerSeasonStats> = {},
): PlayerSeasonStats {
  return {
    playerId: playerName.toLowerCase(),
    playerName,
    matchesPlayed: 1,
    wins: 0,
    draws: 0,
    losses: 0,
    goals: 0,
    assists: 0,
    goalkeeperSaves: 0,
    ...overrides,
  }
}

describe('buildRanking', () => {
  it('ordena do maior para o menor e ignora quem tem zero', () => {
    const ranking = buildRanking(
      [
        player('Ana', { goals: 2 }),
        player('Beto', { goals: 0 }),
        player('Caio', { goals: 5 }),
      ],
      'goals',
    )

    expect(ranking.map((entry) => entry.playerName)).toEqual([
      'Caio',
      'Ana',
    ])
    expect(ranking.map((entry) => entry.position)).toEqual([1, 2])
  })

  it('no empate, quem jogou menos fica na frente', () => {
    const ranking = buildRanking(
      [
        player('Ana', { goals: 3, matchesPlayed: 4 }),
        player('Beto', { goals: 3, matchesPlayed: 2 }),
      ],
      'goals',
    )

    expect(ranking.map((entry) => entry.playerName)).toEqual([
      'Beto',
      'Ana',
    ])
    expect(ranking.map((entry) => entry.position)).toEqual([1, 2])
  })

  it('empate total repete a posição e pula a seguinte', () => {
    const ranking = buildRanking(
      [
        player('Caio', { assists: 1 }),
        player('Ana', { assists: 2 }),
        player('Beto', { assists: 2 }),
      ],
      'assists',
    )

    expect(
      ranking.map((entry) => [entry.playerName, entry.position]),
    ).toEqual([
      ['Ana', 1],
      ['Beto', 1],
      ['Caio', 3],
    ])
  })

  it('em presença, só o número de jogos decide a posição', () => {
    const ranking = buildRanking(
      [
        player('Ana', { matchesPlayed: 3 }),
        player('Beto', { matchesPlayed: 3 }),
        player('Caio', { matchesPlayed: 0 }),
      ],
      'matchesPlayed',
    )

    expect(
      ranking.map((entry) => [entry.playerName, entry.position]),
    ).toEqual([
      ['Ana', 1],
      ['Beto', 1],
    ])
  })
})

describe('toCount', () => {
  it('aceita número e texto numérico (bigint vem como texto)', () => {
    expect(toCount(3)).toBe(3)
    expect(toCount('12')).toBe(12)
  })

  it('transforma valores inválidos em zero', () => {
    expect(toCount(null)).toBe(0)
    expect(toCount('')).toBe(0)
    expect(toCount(-1)).toBe(0)
    expect(toCount(1.5)).toBe(0)
  })
})

describe('formatCount', () => {
  it('usa singular e plural', () => {
    expect(formatCount(1, ['gol', 'gols'])).toBe('1 gol')
    expect(formatCount(0, ['gol', 'gols'])).toBe('0 gols')
    expect(formatCount(4, ['gol', 'gols'])).toBe('4 gols')
  })
})
