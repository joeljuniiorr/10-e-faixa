/**
 * Conquistas do jogador, calculadas só com o histórico real das rodadas.
 *
 * Dois tipos:
 * - por níveis (bronze, prata, ouro): somam ao longo do tempo
 *   (gols, assistências, defesas, vitórias, jogos, notas altas);
 * - feitos: acontecem num jogo ou numa sequência (hat-trick, muralha...).
 */

import type { PlayerRoundHistory } from './playerEvolution'

export type AchievementLevel = 'bronze' | 'silver' | 'gold'

export type Achievement = {
  id: string
  icon: string
  name: string
  description: string
  /** Nível conquistado (null = ainda bloqueada). */
  level: AchievementLevel | null
  /** Para as por níveis: valor atual e meta do próximo nível. */
  progress: { current: number; target: number | null } | null
  /** Rodada em que o feito aconteceu pela primeira vez. */
  firstAt: string | null
}

export const levelLabels: Record<AchievementLevel, string> = {
  bronze: 'Bronze',
  silver: 'Prata',
  gold: 'Ouro',
}

type TieredDefinition = {
  id: string
  icon: string
  name: string
  unit: (value: number) => string
  thresholds: [number, number, number]
  value: (history: PlayerRoundHistory[]) => number
}

const sum = (history: PlayerRoundHistory[], pick: (round: PlayerRoundHistory) => number) =>
  history.reduce((total, round) => total + pick(round), 0)

const plural = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`

const tiered: TieredDefinition[] = [
  {
    id: 'artilheiro',
    icon: '⚽',
    name: 'Faro de gol',
    unit: (value) => plural(value, 'gol', 'gols'),
    thresholds: [5, 25, 60],
    value: (history) => sum(history, (round) => round.goals),
  },
  {
    id: 'garcom',
    icon: '🎯',
    name: 'Garçom',
    unit: (value) => plural(value, 'assistência', 'assistências'),
    thresholds: [5, 20, 45],
    value: (history) => sum(history, (round) => round.assists),
  },
  {
    id: 'paredao',
    icon: '🧤',
    name: 'Paredão',
    unit: (value) => plural(value, 'defesa', 'defesas'),
    thresholds: [10, 40, 100],
    value: (history) => sum(history, (round) => round.saves),
  },
  {
    id: 'vencedor',
    icon: '🏆',
    name: 'Vencedor',
    unit: (value) => plural(value, 'vitória', 'vitórias'),
    thresholds: [5, 20, 50],
    value: (history) => history.filter((round) => round.outcome === 'win').length,
  },
  {
    id: 'fiel',
    icon: '👕',
    name: 'Fiel ao grupo',
    unit: (value) => plural(value, 'jogo', 'jogos'),
    thresholds: [5, 25, 60],
    value: (history) => history.length,
  },
  {
    id: 'craque-da-galera',
    icon: '⭐',
    name: 'Craque da galera',
    unit: (value) => plural(value, 'jogo com nota 8+', 'jogos com nota 8+'),
    thresholds: [1, 5, 15],
    value: (history) =>
      history.filter((round) => round.average !== null && round.average >= 8).length,
  },
]

type FeatDefinition = {
  id: string
  icon: string
  name: string
  description: string
  /** Índice da rodada (no histórico em ordem) em que aconteceu, ou -1. */
  find: (history: PlayerRoundHistory[]) => number
}

function streakIndex(
  history: PlayerRoundHistory[],
  length: number,
  matches: (round: PlayerRoundHistory) => boolean,
): number {
  let streak = 0

  for (let index = 0; index < history.length; index += 1) {
    streak = matches(history[index]) ? streak + 1 : 0

    if (streak >= length) {
      return index
    }
  }

  return -1
}

const feats: FeatDefinition[] = [
  {
    id: 'hat-trick',
    icon: '🎩',
    name: 'Hat-trick',
    description: '3 gols ou mais num jogo',
    find: (history) => history.findIndex((round) => round.goals >= 3),
  },
  {
    id: 'dobradinha',
    icon: '🤝',
    name: 'Dobradinha',
    description: 'Gol e assistência no mesmo jogo',
    find: (history) => history.findIndex((round) => round.goals > 0 && round.assists > 0),
  },
  {
    id: 'show',
    icon: '🔥',
    name: 'Show de bola',
    description: '4 participações em gol num jogo',
    find: (history) => history.findIndex((round) => round.goals + round.assists >= 4),
  },
  {
    id: 'muralha',
    icon: '🧱',
    name: 'Muralha',
    description: 'No gol sem sofrer gol',
    find: (history) =>
      history.findIndex((round) => round.position === 'goalkeeper' && round.goalsAgainst === 0),
  },
  {
    id: 'embalado',
    icon: '🚀',
    name: 'Embalado',
    description: '3 vitórias seguidas',
    find: (history) => streakIndex(history, 3, (round) => round.outcome === 'win'),
  },
  {
    id: 'invicto',
    icon: '🛡️',
    name: 'Invicto',
    description: '5 jogos seguidos sem perder',
    find: (history) => streakIndex(history, 5, (round) => round.outcome !== 'loss'),
  },
  {
    id: 'nota-maxima',
    icon: '💯',
    name: 'Nota máxima',
    description: 'Média 9 ou mais num jogo',
    find: (history) => history.findIndex((round) => round.average !== null && round.average >= 9),
  },
]

const levels: AchievementLevel[] = ['bronze', 'silver', 'gold']

/** Histórico em ordem cronológica, do jogo mais antigo para o mais novo. */
function chronological(history: PlayerRoundHistory[]): PlayerRoundHistory[] {
  return [...history].sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))
}

export function computeAchievements(history: PlayerRoundHistory[]): Achievement[] {
  const ordered = chronological(history)

  const tieredResults: Achievement[] = tiered.map((definition) => {
    const value = definition.value(ordered)
    const reached = definition.thresholds.filter((threshold) => value >= threshold).length
    const level = reached > 0 ? levels[reached - 1] : null
    const target = reached < 3 ? definition.thresholds[reached] : null

    return {
      id: definition.id,
      icon: definition.icon,
      name: definition.name,
      description:
        target === null
          ? `${definition.unit(value)}: nível máximo`
          : `${definition.unit(value)} de ${target} para ${levelLabels[levels[reached]]}`,
      level,
      progress: { current: value, target },
      firstAt: null,
    }
  })

  const featResults: Achievement[] = feats.map((definition) => {
    const index = definition.find(ordered)

    return {
      id: definition.id,
      icon: definition.icon,
      name: definition.name,
      description: definition.description,
      level: index >= 0 ? 'gold' : null,
      progress: null,
      firstAt: index >= 0 ? ordered[index].scheduledAt : null,
    }
  })

  return [...tieredResults, ...featResults]
}

export function countUnlocked(achievements: Achievement[]): number {
  return achievements.filter((achievement) => achievement.level !== null).length
}

/**
 * Conquistas novas no último jogo: compara o histórico com e sem a
 * rodada mais recente. Serve para comemorar no perfil.
 */
export function latestUnlocks(history: PlayerRoundHistory[]): Achievement[] {
  const ordered = chronological(history)

  if (ordered.length === 0) {
    return []
  }

  const before = new Map(
    computeAchievements(ordered.slice(0, -1)).map((achievement) => [achievement.id, achievement.level]),
  )
  const rank = (level: AchievementLevel | null | undefined) =>
    level ? levels.indexOf(level) + 1 : 0

  return computeAchievements(ordered).filter(
    (achievement) => rank(achievement.level) > rank(before.get(achievement.id)),
  )
}
