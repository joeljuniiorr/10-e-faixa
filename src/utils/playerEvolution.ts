/**
 * Evolução do jogador: transforma o histórico rodada a rodada em
 * números de resumo e pontos para os gráficos.
 */

export type HistoryOutcome = 'win' | 'draw' | 'loss'

export type PlayerRoundHistory = {
  roundId: string
  scheduledAt: string
  team: 'blue' | 'black'
  position: 'goalkeeper' | 'line' | 'reserve'
  goals: number
  assists: number
  saves: number
  goalsAgainst: number
  outcome: HistoryOutcome
  scoreLabel: string
  average: number | null
}

export type PlayerHistoryRow = {
  round_id: string
  scheduled_at: string
  team: 'blue' | 'black'
  position: string
  blue_score: number
  black_score: number
  goals: number
  assists: number
  goalkeeper_saves: number
  average_rating: number | string | null
  ratings_count: number | string | null
}

export function normalizeHistory(rows: PlayerHistoryRow[]): PlayerRoundHistory[] {
  return rows.map((row) => {
    const mine = row.team === 'blue' ? row.blue_score : row.black_score
    const theirs = row.team === 'blue' ? row.black_score : row.blue_score

    return {
      roundId: row.round_id,
      scheduledAt: row.scheduled_at,
      team: row.team,
      position:
        row.position === 'goalkeeper' || row.position === 'reserve'
          ? row.position
          : 'line',
      goals: Number(row.goals) || 0,
      assists: Number(row.assists) || 0,
      saves: Number(row.goalkeeper_saves) || 0,
      goalsAgainst: theirs,
      outcome: mine > theirs ? 'win' : mine === theirs ? 'draw' : 'loss',
      scoreLabel: `${row.blue_score} x ${row.black_score}`,
      average:
        row.average_rating === null || row.average_rating === undefined
          ? null
          : Number(row.average_rating),
    }
  })
}

export type EvolutionSummary = {
  matches: number
  /** Aproveitamento em pontos (vitória 3, empate 1), de 0 a 100. */
  pointsRate: number
  ratingAverage: number | null
  bestRating: number | null
  goalsPerMatch: number
  goalInvolvements: number
  /** Últimos 5 resultados, do mais antigo para o mais recente. */
  form: HistoryOutcome[]
  /** Média das 3 últimas notas menos a das 3 anteriores. */
  ratingTrend: number | null
}

function mean(values: number[]): number | null {
  if (values.length === 0) {
    return null
  }

  return values.reduce((total, value) => total + value, 0) / values.length
}

export function summarizeEvolution(history: PlayerRoundHistory[]): EvolutionSummary {
  const matches = history.length
  const points = history.reduce(
    (total, round) =>
      total + (round.outcome === 'win' ? 3 : round.outcome === 'draw' ? 1 : 0),
    0,
  )
  const ratings = history
    .map((round) => round.average)
    .filter((value): value is number => value !== null)
  const goals = history.reduce((total, round) => total + round.goals, 0)
  const assists = history.reduce((total, round) => total + round.assists, 0)

  const recent = mean(ratings.slice(-3))
  const previous = mean(ratings.slice(-6, -3))

  return {
    matches,
    pointsRate: matches > 0 ? Math.round((points / (matches * 3)) * 100) : 0,
    ratingAverage: mean(ratings),
    bestRating: ratings.length > 0 ? Math.max(...ratings) : null,
    goalsPerMatch: matches > 0 ? goals / matches : 0,
    goalInvolvements: goals + assists,
    form: history.slice(-5).map((round) => round.outcome),
    ratingTrend:
      recent !== null && previous !== null
        ? Math.round((recent - previous) * 10) / 10
        : null,
  }
}

/** "14/12" no fuso do aparelho. */
export function shortRoundDate(isoDate: string): string {
  const date = new Date(isoDate)
  return `${String(date.getDate()).padStart(2, '0')}/${String(
    date.getMonth() + 1,
  ).padStart(2, '0')}`
}

/** Teto "redondo" do eixo para barras (1, 2, 4, 6, 8, 10...). */
export function niceMax(value: number): number {
  if (value <= 1) {
    return 1
  }

  if (value <= 2) {
    return 2
  }

  return Math.ceil(value / 2) * 2
}
