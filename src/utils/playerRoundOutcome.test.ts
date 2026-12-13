import { describe, expect, it } from 'vitest'
import type { RoundPlayerAssignment } from '../data/round'
import {
  getPlayerRoundOutcome,
  getRoundWinningTeam,
} from './playerRoundOutcome'

const assignments: RoundPlayerAssignment[] = [
  { playerId: 'joel', team: 'blue', position: 'line' },
  { playerId: 'ebone', team: 'black', position: 'line' },
]

describe('getRoundWinningTeam', () => {
  it('sem placar ainda não tem vencedor', () => {
    expect(getRoundWinningTeam(null)).toBeNull()
  })

  it('identifica vitória e empate', () => {
    expect(getRoundWinningTeam({ blueScore: 5, blackScore: 3 })).toBe('blue')
    expect(getRoundWinningTeam({ blueScore: 1, blackScore: 2 })).toBe('black')
    expect(getRoundWinningTeam({ blueScore: 4, blackScore: 4 })).toBe('draw')
  })
})

describe('getPlayerRoundOutcome', () => {
  it('Azul 5 x 3 Preto: vitória para o Azul, derrota para o Preto', () => {
    const result = { blueScore: 5, blackScore: 3 }

    expect(getPlayerRoundOutcome('joel', assignments, result)).toBe('win')
    expect(getPlayerRoundOutcome('ebone', assignments, result)).toBe('loss')
  })

  it('empate vale para os dois times', () => {
    const result = { blueScore: 4, blackScore: 4 }

    expect(getPlayerRoundOutcome('joel', assignments, result)).toBe('draw')
    expect(getPlayerRoundOutcome('ebone', assignments, result)).toBe('draw')
  })

  it('sem placar fica aguardando; fora da formação é identificado', () => {
    expect(getPlayerRoundOutcome('joel', assignments, null)).toBe('pending')
    expect(
      getPlayerRoundOutcome('samuel', assignments, {
        blueScore: 1,
        blackScore: 0,
      }),
    ).toBe('not-assigned')
  })
})
