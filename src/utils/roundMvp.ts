/**
 * Craque da rodada: quem teve a melhor nota da galera. Se ninguém juntou
 * notas suficientes (média só aparece com 3 avaliações), vale o destaque
 * pelas estatísticas do jogo.
 */

export type MvpTeam = 'blue' | 'black'
export type MvpOutcome = 'win' | 'draw' | 'loss' | null

export type MvpSummaryInput = {
  playerId: string
  average: number | null
  ratingsCount: number
}

export type MvpStatsInput = {
  playerId: string
  goals: number
  assists: number
  saves: number
}

export type MvpAssignmentInput = {
  playerId: string
  team: MvpTeam
}

export type MvpCandidate = {
  playerId: string
  team: MvpTeam
  average: number | null
  ratingsCount: number
  goals: number
  assists: number
  saves: number
  outcome: MvpOutcome
  statsScore: number
}

export type RoundMvp = {
  reason: 'rating' | 'stats'
  podium: MvpCandidate[]
}

function outcomeFor(
  team: MvpTeam,
  result: { blueScore: number; blackScore: number } | null,
): MvpOutcome {
  if (!result) {
    return null
  }

  const mine = team === 'blue' ? result.blueScore : result.blackScore
  const theirs = team === 'blue' ? result.blackScore : result.blueScore

  if (mine > theirs) {
    return 'win'
  }

  return mine === theirs ? 'draw' : 'loss'
}

/** Peso de cada lance para o destaque pelas estatísticas. */
export function statsScore(
  line: { goals: number; assists: number; saves: number },
  outcome: MvpOutcome,
): number {
  const bonus = outcome === 'win' ? 2 : outcome === 'draw' ? 1 : 0
  return line.goals * 3 + line.assists * 2 + line.saves * 0.5 + bonus
}

export function pickRoundMvp(
  summary: MvpSummaryInput[],
  stats: MvpStatsInput[],
  assignments: MvpAssignmentInput[],
  result: { blueScore: number; blackScore: number } | null,
): RoundMvp | null {
  const summaryById = new Map(summary.map((row) => [row.playerId, row]))
  const statsById = new Map(stats.map((row) => [row.playerId, row]))

  const candidates: MvpCandidate[] = assignments.map((assignment) => {
    const rating = summaryById.get(assignment.playerId)
    const line = statsById.get(assignment.playerId) ?? {
      goals: 0,
      assists: 0,
      saves: 0,
    }
    const outcome = outcomeFor(assignment.team, result)

    return {
      playerId: assignment.playerId,
      team: assignment.team,
      average: rating?.average ?? null,
      ratingsCount: rating?.ratingsCount ?? 0,
      goals: line.goals,
      assists: line.assists,
      saves: line.saves,
      outcome,
      statsScore: statsScore(line, outcome),
    }
  })

  const rated = candidates.filter((candidate) => candidate.average !== null)

  if (rated.length > 0) {
    rated.sort(
      (first, second) =>
        (second.average ?? 0) - (first.average ?? 0) ||
        second.statsScore - first.statsScore ||
        second.ratingsCount - first.ratingsCount,
    )

    return { reason: 'rating', podium: rated.slice(0, 3) }
  }

  const productive = candidates
    .filter((candidate) => candidate.goals + candidate.assists + candidate.saves > 0)
    .sort((first, second) => second.statsScore - first.statsScore)

  if (productive.length === 0) {
    return null
  }

  return { reason: 'stats', podium: productive.slice(0, 3) }
}

/** 8.666 -> "8,7" */
export function formatRating(value: number): string {
  return value.toFixed(1).replace('.', ',')
}

function plural(count: number, singular: string, pluralForm: string) {
  return `${count} ${count === 1 ? singular : pluralForm}`
}

/** "2 gols · 1 assistência · 3 defesas" (só o que teve). */
export function statsLine(candidate: {
  goals: number
  assists: number
  saves: number
}): string {
  const parts: string[] = []

  if (candidate.goals > 0) {
    parts.push(plural(candidate.goals, 'gol', 'gols'))
  }

  if (candidate.assists > 0) {
    parts.push(plural(candidate.assists, 'assistência', 'assistências'))
  }

  if (candidate.saves > 0) {
    parts.push(plural(candidate.saves, 'defesa', 'defesas'))
  }

  return parts.join(' · ')
}

export const outcomeLabels: Record<Exclude<MvpOutcome, null>, string> = {
  win: 'Vitória',
  draw: 'Empate',
  loss: 'Derrota',
}
