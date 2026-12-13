export type PlayerSeasonStats = {
  playerId: string
  playerName: string
  matchesPlayed: number
  wins: number
  draws: number
  losses: number
  goals: number
  assists: number
  goalkeeperSaves: number
}

export type RankingCategory =
  | 'goals'
  | 'assists'
  | 'goalkeeperSaves'
  | 'wins'
  | 'matchesPlayed'

export type RankingEntry = {
  position: number
  playerId: string
  playerName: string
  value: number
  matchesPlayed: number
}

export const rankingCategories: {
  id: RankingCategory
  label: string
  unit: [singular: string, plural: string]
  emptyText: string
}[] = [
  {
    id: 'goals',
    label: 'Artilharia',
    unit: ['gol', 'gols'],
    emptyText: 'Ninguém marcou gol ainda.',
  },
  {
    id: 'assists',
    label: 'Assistências',
    unit: ['assistência', 'assistências'],
    emptyText: 'Nenhuma assistência registrada ainda.',
  },
  {
    id: 'goalkeeperSaves',
    label: 'Defesas',
    unit: ['defesa', 'defesas'],
    emptyText: 'Nenhuma defesa registrada ainda.',
  },
  {
    id: 'wins',
    label: 'Vitórias',
    unit: ['vitória', 'vitórias'],
    emptyText: 'Nenhuma vitória registrada ainda.',
  },
  {
    id: 'matchesPlayed',
    label: 'Presença',
    unit: ['jogo', 'jogos'],
    emptyText: 'Nenhuma partida com placar registrado ainda.',
  },
]

export function toCount(value: unknown) {
  const numberValue =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN

  return Number.isSafeInteger(numberValue) && numberValue >= 0
    ? numberValue
    : 0
}

/**
 * Ordena por valor (maior primeiro). Empate no valor: quem jogou menos
 * fica na frente (fez mais com menos jogos); depois, ordem alfabética.
 * Jogadores com valor zero ficam de fora. Posições empatadas se repetem
 * (1, 1, 3) quando valor e jogos são iguais.
 */
export function buildRanking(
  stats: PlayerSeasonStats[],
  category: RankingCategory,
): RankingEntry[] {
  const sorted = stats
    .filter((player) => player[category] > 0)
    .sort((first, second) => {
      const valueDifference = second[category] - first[category]

      if (valueDifference !== 0) {
        return valueDifference
      }

      if (category !== 'matchesPlayed') {
        const matchesDifference =
          first.matchesPlayed - second.matchesPlayed

        if (matchesDifference !== 0) {
          return matchesDifference
        }
      }

      return first.playerName.localeCompare(
        second.playerName,
        'pt-BR',
        { sensitivity: 'base' },
      )
    })

  return sorted.map((player, index) => {
    let position = index + 1

    for (let previous = index - 1; previous >= 0; previous -= 1) {
      const other = sorted[previous]
      const isTied =
        other[category] === player[category] &&
        (category === 'matchesPlayed' ||
          other.matchesPlayed === player.matchesPlayed)

      if (!isTied) {
        break
      }

      position = previous + 1
    }

    return {
      position,
      playerId: player.playerId,
      playerName: player.playerName,
      value: player[category],
      matchesPlayed: player.matchesPlayed,
    }
  })
}

export function formatCount(
  value: number,
  [singular, plural]: [string, string],
) {
  return `${value} ${value === 1 ? singular : plural}`
}
