import { describe, expect, it } from 'vitest'
import type { Player } from '../data/players'
import type { RoundPlayerAssignment } from '../data/round'
import {
  buildInitialDraft,
  draftBlockingError,
  draftToLineup,
  drawBalancedTeams,
  drawTeams,
  lineupFromPreviousRound,
  removeOutsidePlayers,
  sortPlayersForLineup,
  summarizeDraft,
  teamStrength,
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

describe('sorteio equilibrado', () => {
  const ten = Array.from({ length: 10 }, (_, index) => player(`p${index}`))
  const ratings: Record<string, number> = {
    p0: 90, p1: 85, p2: 80, p3: 75, p4: 70, p5: 65, p6: 60, p7: 55, p8: 50, p9: 45,
  }
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }

  it('divide em times do mesmo tamanho com overall parelho', () => {
    const draft = drawBalancedTeams(ten, buildInitialDraft(ten, []), ratings, random)
    const blue = ten.filter((p) => draft[p.id].team === 'blue')
    const black = ten.filter((p) => draft[p.id].team === 'black')
    const sum = (list: Player[]) => list.reduce((total, p) => total + ratings[p.id], 0)
    expect(blue).toHaveLength(5)
    expect(black).toHaveLength(5)
    expect(Math.abs(sum(blue) - sum(black))).toBeLessThanOrEqual(5)
    const strength = teamStrength(ten, draft, ratings)
    expect(Math.abs((strength.blue ?? 0) - (strength.black ?? 0))).toBeLessThanOrEqual(1)
  })

  it('mantém um goleiro em cada time e deixa fora quem não confirmou', () => {
    const roster = [...ten, player('fora', 'outside'), player('talvez', 'pending')]
    const start = buildInitialDraft(roster, [])
    start.p0 = { team: 'blue', position: 'goalkeeper' }
    start.p1 = { team: 'blue', position: 'goalkeeper' }
    const draft = drawBalancedTeams(roster, start, ratings, random)
    expect(draft.p0).toEqual({ team: 'blue', position: 'goalkeeper' })
    expect(draft.p1).toEqual({ team: 'black', position: 'goalkeeper' })
    expect(draft.fora.team).toBeNull()
    expect(draft.talvez.team).toBeNull()
  })

  it('quem não tem nota entra com o overall de estreante', () => {
    const draft = drawBalancedTeams(ten.slice(0, 4), buildInitialDraft(ten.slice(0, 4), []), {}, random)
    const strength = teamStrength(ten.slice(0, 4), draft, {})
    expect(strength).toEqual({ blue: 58, black: 58 })
  })
})
