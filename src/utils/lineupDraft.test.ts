import { describe, expect, it } from 'vitest'
import type { Player } from '../data/players'
import type { RoundPlayerAssignment } from '../data/round'
import {
  buildInitialDraft,
  draftBlockingError,
  draftToLineup,
  drawTeams,
  lineupFromPreviousRound,
  removeOutsidePlayers,
  sortPlayersForLineup,
  summarizeDraft,
} from './lineupDraft'

const player = (
  id: string,
  confirmation: Player['confirmation'] = 'inside',
): Player => ({
  id,
  name: id.toUpperCase(),
  role: 'member',
  confirmation,
  hasAccount: true,
})

describe('lineupDraft', () => {
  const players = [
    player('a'),
    player('b'),
    player('c', 'outside'),
    player('d', 'pending'),
    player('e'),
  ]

  it('ordena confirmados primeiro, depois pendentes e ausentes', () => {
    expect(sortPlayersForLineup(players).map((p) => p.id)).toEqual([
      'a',
      'b',
      'e',
      'd',
      'c',
    ])
  })

  it('monta o rascunho a partir da formação atual', () => {
    const draft = buildInitialDraft(players, [
      { playerId: 'a', team: 'blue', position: 'goalkeeper' },
      { playerId: 'c', team: 'black', position: 'line' },
    ])

    expect(draft.a).toEqual({ team: 'blue', position: 'goalkeeper' })
    expect(draft.b).toEqual({ team: null, position: 'line' })
  })

  it('resume e aponta escalado ausente e confirmado sem time', () => {
    const draft = buildInitialDraft(players, [
      { playerId: 'a', team: 'blue', position: 'goalkeeper' },
      { playerId: 'c', team: 'black', position: 'line' },
    ])
    const summary = summarizeDraft(players, draft)

    expect(summary.blue).toBe(1)
    expect(summary.black).toBe(1)
    expect(summary.out).toBe(3)
    expect(summary.scheduledButOut).toEqual(['C'])
    expect(summary.confirmedWithoutTeam).toEqual(['B', 'E'])
  })

  it('bloqueia dois goleiros no mesmo time', () => {
    const draft = buildInitialDraft(players, [
      { playerId: 'a', team: 'blue', position: 'goalkeeper' },
      { playerId: 'b', team: 'blue', position: 'goalkeeper' },
    ])

    expect(draftBlockingError(summarizeDraft(players, draft))).toMatch(
      /goleiro/,
    )
  })

  it('bloqueia formação vazia', () => {
    const draft = buildInitialDraft(players, [])
    expect(draftBlockingError(summarizeDraft(players, draft))).toMatch(
      /pelo menos/,
    )
  })

  it('remove quem avisou que está fora', () => {
    const draft = buildInitialDraft(players, [
      { playerId: 'c', team: 'black', position: 'line' },
    ])
    expect(removeOutsidePlayers(players, draft).c.team).toBeNull()
  })

  it('sorteia só confirmados, equilibra os times e mantém o goleiro', () => {
    const many = [
      player('g1'),
      ...Array.from({ length: 7 }, (_, index) => player(`p${index}`)),
      player('x', 'outside'),
      player('y', 'pending'),
    ]
    const draft = buildInitialDraft(many, [
      { playerId: 'g1', team: 'black', position: 'goalkeeper' },
    ])
    const drawn = drawTeams(many, draft, () => 0.5)
    const summary = summarizeDraft(many, drawn)

    expect(drawn.g1.position).toBe('goalkeeper')
    expect(drawn.x.team).toBeNull()
    expect(drawn.y.team).toBeNull()
    expect(summary.blue + summary.black).toBe(8)
    expect(Math.abs(summary.blue - summary.black)).toBeLessThanOrEqual(1)
  })

  it('converte o rascunho na formação para salvar', () => {
    const draft = buildInitialDraft(players, [
      { playerId: 'a', team: 'blue', position: 'line' },
    ])
    expect(draftToLineup(draft)).toEqual([
      { playerId: 'a', team: 'blue', position: 'line' },
    ])
  })
})

describe('lineupFromPreviousRound', () => {
  it('repete a última rodada só com quem ainda está no grupo', () => {
    const current = [player('a'), player('b')]
    const previous: RoundPlayerAssignment[] = [
      { playerId: 'a', team: 'blue', position: 'goalkeeper' },
      { playerId: 'x', team: 'black', position: 'line' },
      { playerId: 'b', team: 'black', position: 'reserve' },
    ]

    expect(lineupFromPreviousRound(previous, current)).toEqual([
      { playerId: 'a', team: 'blue', position: 'goalkeeper' },
      { playerId: 'b', team: 'black', position: 'reserve' },
    ])
  })

  it('sem rodada anterior devolve lista vazia', () => {
    expect(lineupFromPreviousRound([], [player('a')])).toEqual([])
  })
})
