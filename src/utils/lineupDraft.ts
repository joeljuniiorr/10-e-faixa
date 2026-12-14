import type { ConfirmationStatus, Player } from '../data/players'
import type {
  RoundPlayerAssignment,
  RoundPosition,
  TeamColor,
} from '../data/round'

export type DraftSlot = {
  team: TeamColor | null
  position: RoundPosition
}

export type LineupDraft = Record<string, DraftSlot>

export type DraftSummary = {
  blue: number
  black: number
  out: number
  blueGoalkeepers: number
  blackGoalkeepers: number
  /** Escalados que avisaram que estão fora. */
  scheduledButOut: string[]
  /** Confirmaram presença e estão sem time. */
  confirmedWithoutTeam: string[]
}

const confirmationOrder: Record<ConfirmationStatus, number> = {
  inside: 0,
  pending: 1,
  outside: 2,
}

export function sortPlayersForLineup(players: Player[]): Player[] {
  return [...players].sort(
    (first, second) =>
      confirmationOrder[first.confirmation] -
        confirmationOrder[second.confirmation] ||
      first.name.localeCompare(second.name, 'pt-BR'),
  )
}

export function buildInitialDraft(
  players: Player[],
  assignments: RoundPlayerAssignment[],
): LineupDraft {
  const draft: LineupDraft = {}

  for (const player of players) {
    const assignment = assignments.find(
      (current) => current.playerId === player.id,
    )

    draft[player.id] = assignment
      ? { team: assignment.team, position: assignment.position }
      : { team: null, position: 'line' }
  }

  return draft
}

export function summarizeDraft(
  players: Player[],
  draft: LineupDraft,
): DraftSummary {
  const summary: DraftSummary = {
    blue: 0,
    black: 0,
    out: 0,
    blueGoalkeepers: 0,
    blackGoalkeepers: 0,
    scheduledButOut: [],
    confirmedWithoutTeam: [],
  }

  for (const player of players) {
    const slot = draft[player.id]

    if (!slot || slot.team === null) {
      summary.out += 1

      if (player.confirmation === 'inside') {
        summary.confirmedWithoutTeam.push(player.name)
      }

      continue
    }

    summary[slot.team] += 1

    if (slot.position === 'goalkeeper') {
      if (slot.team === 'blue') {
        summary.blueGoalkeepers += 1
      } else {
        summary.blackGoalkeepers += 1
      }
    }

    if (player.confirmation === 'outside') {
      summary.scheduledButOut.push(player.name)
    }
  }

  return summary
}

/** Erro que impede salvar, ou null quando a formação pode ser salva. */
export function draftBlockingError(summary: DraftSummary): string | null {
  if (summary.blueGoalkeepers > 1 || summary.blackGoalkeepers > 1) {
    return 'Cada time pode ter no máximo um goleiro.'
  }

  if (summary.blue === 0 && summary.black === 0) {
    return 'Coloque pelo menos um jogador em um time.'
  }

  return null
}

export function draftToLineup(
  draft: LineupDraft,
): RoundPlayerAssignment[] {
  return Object.entries(draft).flatMap(([playerId, slot]) =>
    slot.team === null
      ? []
      : [{ playerId, team: slot.team, position: slot.position }],
  )
}

/** Tira dos times quem avisou que está fora. */
export function removeOutsidePlayers(
  players: Player[],
  draft: LineupDraft,
): LineupDraft {
  const next = { ...draft }

  for (const player of players) {
    if (player.confirmation === 'outside') {
      next[player.id] = { team: null, position: 'line' }
    }
  }

  return next
}

/**
 * Sorteia os confirmados em dois times do mesmo tamanho. Quem já está como
 * goleiro continua goleiro (um por time); o resto entra na linha.
 */
export function drawTeams(
  players: Player[],
  draft: LineupDraft,
  random: () => number = Math.random,
): LineupDraft {
  const confirmed = players.filter(
    (player) => player.confirmation === 'inside',
  )

  const next: LineupDraft = {}

  for (const player of players) {
    next[player.id] = { team: null, position: 'line' }
  }

  const goalkeepers = confirmed
    .filter((player) => draft[player.id]?.position === 'goalkeeper')
    .slice(0, 2)

  const fieldPlayers = confirmed.filter(
    (player) => !goalkeepers.includes(player),
  )

  for (let index = fieldPlayers.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[fieldPlayers[index], fieldPlayers[swapIndex]] = [
      fieldPlayers[swapIndex],
      fieldPlayers[index],
    ]
  }

  const teams: TeamColor[] = ['blue', 'black']

  goalkeepers.forEach((player, index) => {
    next[player.id] = { team: teams[index], position: 'goalkeeper' }
  })

  const counts = { blue: goalkeepers.length > 0 ? 1 : 0, black: goalkeepers.length > 1 ? 1 : 0 }

  for (const player of fieldPlayers) {
    const team: TeamColor = counts.blue <= counts.black ? 'blue' : 'black'
    counts[team] += 1
    next[player.id] = { team, position: 'line' }
  }

  return next
}

/** Overall de quem ainda não tem jogos (mesmo valor da carta de estreante). */
export const defaultOverall = 58

/**
 * Sorteio equilibrado: os goleiros ficam um em cada time e a linha é
 * dividida para que a média de overall dos dois times fique o mais perto
 * possível. Tenta várias ordens aleatórias e fica com a melhor, então cada
 * clique pode dar times diferentes, sempre parelhos.
 */
export function drawBalancedTeams(
  players: Player[],
  draft: LineupDraft,
  ratings: Record<string, number>,
  random: () => number = Math.random,
  attempts = 120,
): LineupDraft {
  const confirmed = players.filter((player) => player.confirmation === 'inside')
  const ratingOf = (player: Player) => ratings[player.id] ?? defaultOverall

  const goalkeepers = confirmed
    .filter((player) => draft[player.id]?.position === 'goalkeeper')
    .slice(0, 2)
  const fieldPlayers = confirmed.filter((player) => !goalkeepers.includes(player))
  const teams: TeamColor[] = ['blue', 'black']

  let best: { assignment: Map<string, TeamColor>; diff: number } | null = null

  for (let attempt = 0; attempt < Math.max(1, attempts); attempt += 1) {
    // Ordem do mais forte para o mais fraco, com um pouco de sorte no meio.
    const order = fieldPlayers
      .map((player) => ({ player, key: ratingOf(player) + random() * 6 }))
      .sort((a, b) => b.key - a.key)
      .map((entry) => entry.player)

    const totals = { blue: 0, black: 0 }
    const sizes = { blue: 0, black: 0 }

    goalkeepers.forEach((player, index) => {
      totals[teams[index]] += ratingOf(player)
      sizes[teams[index]] += 1
    })

    const assignment = new Map<string, TeamColor>()
    const total = goalkeepers.length + order.length
    const maxSize = Math.ceil(total / 2)

    for (const player of order) {
      let team: TeamColor =
        totals.blue < totals.black ||
        (totals.blue === totals.black && random() < 0.5)
          ? 'blue'
          : 'black'

      if (sizes[team] >= maxSize) {
        team = team === 'blue' ? 'black' : 'blue'
      }

      assignment.set(player.id, team)
      totals[team] += ratingOf(player)
      sizes[team] += 1
    }

    // Ajuste fino: troca pares de times opostos enquanto a média melhorar.
    const gap = () =>
      Math.abs(
        totals.blue / Math.max(1, sizes.blue) - totals.black / Math.max(1, sizes.black),
      )
    let improved = true
    while (improved) {
      improved = false
      const currentGap = gap()

      for (const first of order) {
        if (assignment.get(first.id) !== 'blue') continue

        for (const second of order) {
          if (assignment.get(second.id) !== 'black') continue

          const delta = ratingOf(first) - ratingOf(second)
          totals.blue -= delta
          totals.black += delta

          if (gap() < currentGap - 1e-9) {
            assignment.set(first.id, 'black')
            assignment.set(second.id, 'blue')
            improved = true
            break
          }

          totals.blue += delta
          totals.black -= delta
        }

        if (improved) break
      }
    }

    const diff = gap()

    if (!best || diff < best.diff || (diff === best.diff && random() < 0.5)) {
      best = { assignment, diff }
    }
  }

  const next: LineupDraft = {}

  for (const player of players) {
    next[player.id] = { team: null, position: 'line' }
  }

  goalkeepers.forEach((player, index) => {
    next[player.id] = { team: teams[index], position: 'goalkeeper' }
  })

  for (const player of fieldPlayers) {
    next[player.id] = { team: best?.assignment.get(player.id) ?? 'blue', position: 'line' }
  }

  return next
}

/** Média de overall de cada time (quem está como reserva não conta). */
export function teamStrength(
  players: Player[],
  draft: LineupDraft,
  ratings: Record<string, number>,
): { blue: number | null; black: number | null } {
  const average = (team: TeamColor) => {
    const values = players
      .filter((player) => {
        const slot = draft[player.id]
        return slot?.team === team && slot.position !== 'reserve'
      })
      .map((player) => ratings[player.id] ?? defaultOverall)

    return values.length > 0
      ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
      : null
  }

  return { blue: average('blue'), black: average('black') }
}

/**
 * Formação de partida para uma rodada nova: repete a última rodada,
 * mantendo só quem ainda está no grupo.
 */
export function lineupFromPreviousRound(
  previousAssignments: RoundPlayerAssignment[],
  players: Player[],
): RoundPlayerAssignment[] {
  const activePlayerIds = new Set(players.map((player) => player.id))

  return previousAssignments.filter((assignment) =>
    activePlayerIds.has(assignment.playerId),
  )
}
