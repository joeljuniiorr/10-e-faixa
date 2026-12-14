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
