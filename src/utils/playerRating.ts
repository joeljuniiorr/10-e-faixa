/**
 * Overall e atributos do jogador (estilo carta de jogador), calculados
 * só com o que aconteceu de verdade nas rodadas: gols, assistências,
 * defesas, gols sofridos pelo time, resultados e notas da galera.
 *
 * Com poucas partidas o número puxa para a média (60), para ninguém virar
 * "lenda" com um jogo só.
 */

import type { PlayerRoundHistory } from './playerEvolution'

export type CardPosition = 'goalkeeper' | 'line'

export type AttributeKey = 'fin' | 'pas' | 'def' | 'vit' | 'nota' | 'exp'

export type PlayerAttributes = Record<AttributeKey, number>

export type CardTier = 'bronze' | 'silver' | 'gold' | 'legend'

export type PlayerCardRating = {
  overall: number
  position: CardPosition
  attributes: PlayerAttributes
  tier: CardTier
  matches: number
}

export const attributeLabels: Record<AttributeKey, string> = {
  fin: 'FIN',
  pas: 'PAS',
  def: 'DEF',
  vit: 'VIT',
  nota: 'NOT',
  exp: 'EXP',
}

export const attributeNames: Record<AttributeKey, string> = {
  fin: 'Finalização',
  pas: 'Passe',
  def: 'Defesa',
  vit: 'Vitórias',
  nota: 'Nota da galera',
  exp: 'Experiência',
}

export const tierLabels: Record<CardTier, string> = {
  bronze: 'Bronze',
  silver: 'Prata',
  gold: 'Ouro',
  legend: 'Lenda',
}

const baseline = 60

function clamp(value: number): number {
  return Math.round(Math.min(99, Math.max(40, value)))
}

/** Puxa para 60 quando há poucos jogos. */
function settle(value: number, matches: number): number {
  const weight = matches / (matches + 3)
  return clamp(baseline + (value - baseline) * weight)
}

const weights: Record<CardPosition, PlayerAttributes> = {
  line: { fin: 0.2, pas: 0.15, def: 0.1, vit: 0.2, nota: 0.25, exp: 0.1 },
  goalkeeper: { fin: 0, pas: 0.05, def: 0.35, vit: 0.2, nota: 0.3, exp: 0.1 },
}

export function tierFor(overall: number): CardTier {
  if (overall >= 85) {
    return 'legend'
  }

  if (overall >= 75) {
    return 'gold'
  }

  return overall >= 65 ? 'silver' : 'bronze'
}

export function ratePlayer(history: PlayerRoundHistory[]): PlayerCardRating {
  const matches = history.length
  const keeperGames = history.filter(
    (round) => round.position === 'goalkeeper',
  ).length
  const position: CardPosition =
    keeperGames > 0 && keeperGames >= matches / 2 ? 'goalkeeper' : 'line'

  if (matches === 0) {
    const attributes = { fin: 60, pas: 60, def: 60, vit: 60, nota: 60, exp: 40 }
    return { overall: 58, position, attributes, tier: 'bronze', matches }
  }

  const per = (total: number) => total / matches
  const goals = per(history.reduce((sum, round) => sum + round.goals, 0))
  const assists = per(history.reduce((sum, round) => sum + round.assists, 0))
  const saves = per(history.reduce((sum, round) => sum + round.saves, 0))
  const conceded = per(
    history.reduce((sum, round) => sum + round.goalsAgainst, 0),
  )
  const points = history.reduce(
    (sum, round) =>
      sum + (round.outcome === 'win' ? 3 : round.outcome === 'draw' ? 1 : 0),
    0,
  )
  const pointsRate = points / (matches * 3)
  const ratings = history
    .map((round) => round.average)
    .filter((value): value is number => value !== null)
  const ratingAverage =
    ratings.length > 0
      ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length
      : null

  const defenseRaw =
    position === 'goalkeeper'
      ? 55 + saves * 6 - conceded * 3
      : 82 - conceded * 4

  const attributes: PlayerAttributes = {
    fin: settle(45 + goals * 30, matches),
    pas: settle(45 + assists * 40, matches),
    def: settle(defenseRaw, matches),
    vit: settle(40 + pointsRate * 59, matches),
    nota:
      ratingAverage === null
        ? baseline
        : settle(ratingAverage * 10 + 5, ratings.length),
    exp: clamp(40 + Math.min(matches, 30) * 2),
  }

  const weight = weights[position]
  const overall = clamp(
    (Object.keys(attributes) as AttributeKey[]).reduce(
      (sum, key) => sum + attributes[key] * weight[key],
      0,
    ),
  )

  return { overall, position, attributes, tier: tierFor(overall), matches }
}
