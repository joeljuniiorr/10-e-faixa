import {
  buildRanking,
  formatCount,
  rankingCategories,
  type PlayerSeasonStats,
  type RankingCategory,
} from './statsRanking'
import { defaultTimeZone } from './roundSchedule'

export type RankingPeriodId = 'all' | 'year' | 'month' | 'last-month'

export type RankingPeriod = {
  id: RankingPeriodId
  /** Texto do botão: "Geral", "2026", "Dezembro". */
  label: string
  /** Para frases: "de dezembro de 2026", "de 2026", "de todos os tempos". */
  phrase: string
  /** Para títulos: "Dezembro de 2026", "Temporada 2026", "Todos os tempos". */
  title: string
  /** Chave "AAAA-MM" da rodada pertence ao período? */
  includes: (monthKey: string) => boolean
}

const monthNames = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "AAAA-MM" do momento no fuso do grupo (a rodada de 31/12 23h fica em dezembro). */
export function zonedMonthKey(
  iso: string | Date,
  timeZone: string = defaultTimeZone,
): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date)
  const year = parts.find((part) => part.type === 'year')?.value ?? '0000'
  const month = parts.find((part) => part.type === 'month')?.value ?? '01'
  return `${year}-${month}`
}

function monthKeyParts(monthKey: string) {
  const [year, month] = monthKey.split('-').map(Number)
  return { year, month }
}

function previousMonthKey(monthKey: string) {
  const { year, month } = monthKeyParts(monthKey)
  const previousYear = month === 1 ? year - 1 : year
  const previousMonth = month === 1 ? 12 : month - 1
  return `${previousYear}-${String(previousMonth).padStart(2, '0')}`
}

function monthPeriod(id: RankingPeriodId, monthKey: string): RankingPeriod {
  const { year, month } = monthKeyParts(monthKey)
  const name = monthNames[month - 1]

  return {
    id,
    label: capitalize(name),
    phrase: `de ${name} de ${year}`,
    title: `${capitalize(name)} de ${year}`,
    includes: (key) => key === monthKey,
  }
}

/** Os períodos do ranking: geral, ano atual, mês atual e mês passado. */
export function rankingPeriods(
  now: Date = new Date(),
  timeZone: string = defaultTimeZone,
): RankingPeriod[] {
  const currentMonth = zonedMonthKey(now, timeZone)
  const { year } = monthKeyParts(currentMonth)

  return [
    {
      id: 'all',
      label: 'Geral',
      phrase: 'de todos os tempos',
      title: 'Todos os tempos',
      includes: () => true,
    },
    {
      id: 'year',
      label: String(year),
      phrase: `de ${year}`,
      title: `Temporada ${year}`,
      includes: (key) => key.startsWith(`${year}-`),
    },
    monthPeriod('month', currentMonth),
    monthPeriod('last-month', previousMonthKey(currentMonth)),
  ]
}

export type SeasonRoundPlayer = {
  playerId: string
  team: 'blue' | 'black'
  goals: number
  assists: number
  goalkeeperSaves: number
}

export type SeasonRound = {
  blueScore: number
  blackScore: number
  players: SeasonRoundPlayer[]
}

export type SeasonMember = {
  id: string
  name: string
}

/**
 * Soma as rodadas com placar para os mensalistas informados, com a mesma
 * regra do ranking geral do banco (get_group_stats_ranking): quem não
 * jogou no período aparece com tudo zerado.
 */
export function aggregateSeasonStats(
  members: SeasonMember[],
  rounds: SeasonRound[],
): PlayerSeasonStats[] {
  const totals = new Map<string, PlayerSeasonStats>(
    members.map((member) => [
      member.id,
      {
        playerId: member.id,
        playerName: member.name,
        matchesPlayed: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goals: 0,
        assists: 0,
        goalkeeperSaves: 0,
      },
    ]),
  )

  for (const round of rounds) {
    for (const player of round.players) {
      const total = totals.get(player.playerId)

      if (!total) {
        continue
      }

      const own =
        player.team === 'blue' ? round.blueScore : round.blackScore
      const rival =
        player.team === 'blue' ? round.blackScore : round.blueScore

      total.matchesPlayed += 1
      total.wins += own > rival ? 1 : 0
      total.draws += own === rival ? 1 : 0
      total.losses += own < rival ? 1 : 0
      total.goals += player.goals
      total.assists += player.assists
      total.goalkeeperSaves += player.goalkeeperSaves
    }
  }

  return [...totals.values()]
}

export type SeasonHighlight = {
  category: RankingCategory
  title: string
  icon: string
  playerId: string
  playerName: string
  value: number
  valueLabel: string
  /** Quantos outros dividem o primeiro lugar. */
  tiedWith: number
}

const highlightCategories: {
  category: RankingCategory
  title: string
  icon: string
}[] = [
  { category: 'goals', title: 'Artilheiro', icon: '⚽' },
  { category: 'assists', title: 'Garçom', icon: '🎯' },
  { category: 'goalkeeperSaves', title: 'Paredão', icon: '🧤' },
  { category: 'wins', title: 'Mais vitórias', icon: '🏆' },
]

/** O líder de cada categoria no período (só quem tem valor acima de zero). */
export function seasonHighlights(
  stats: PlayerSeasonStats[],
): SeasonHighlight[] {
  return highlightCategories.flatMap(({ category, title, icon }) => {
    const ranking = buildRanking(stats, category)
    const leader = ranking[0]

    if (!leader) {
      return []
    }

    const unit =
      rankingCategories.find((item) => item.id === category)?.unit ??
      (['', ''] as [string, string])

    return [
      {
        category,
        title,
        icon,
        playerId: leader.playerId,
        playerName: leader.playerName,
        value: leader.value,
        valueLabel: formatCount(leader.value, unit),
        tiedWith: ranking.filter(
          (entry) => entry !== leader && entry.position === 1,
        ).length,
      },
    ]
  })
}

/** Texto para o WhatsApp com os destaques do período. */
export function buildHighlightsShareText(
  groupName: string,
  period: RankingPeriod,
  highlights: SeasonHighlight[],
  roundsCount: number,
): string {
  const lines = [
    `🏆 *Destaques ${period.phrase}*`,
    `${groupName} · ${formatCount(roundsCount, ['rodada', 'rodadas'])}`,
    '',
    ...highlights.map((highlight) => {
      const tie =
        highlight.tiedWith > 0
          ? ` (+${highlight.tiedWith} empatado${highlight.tiedWith > 1 ? 's' : ''})`
          : ''
      return `${highlight.icon} ${highlight.title}: ${highlight.playerName}, ${highlight.valueLabel}${tie}`
    }),
    '',
    'Ranking completo no app 10 e Faixa.',
  ]

  return lines.join('\n')
}
