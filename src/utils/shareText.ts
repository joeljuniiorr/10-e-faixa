import type { Player } from '../data/players'
import type {
  RoundPlayerAssignment,
  RoundResult,
  TeamColor,
} from '../data/round'

type ShareContext = {
  groupName: string
  roundDateLabel: string
  /** Ex.: "20h". Padrão: 20h. */
  roundTimeLabel?: string
  appUrl?: string
}

const teamTitle: Record<TeamColor, string> = {
  blue: '🔵 *Azul*',
  black: '⚫ *Preto*',
}

function byName(first: string, second: string) {
  return first.localeCompare(second, 'pt-BR')
}

function teamLines(
  team: TeamColor,
  players: Player[],
  assignments: RoundPlayerAssignment[],
) {
  const nameById = new Map(players.map((player) => [player.id, player.name]))
  const teamAssignments = assignments.filter(
    (assignment) =>
      assignment.team === team && nameById.has(assignment.playerId),
  )
  const namesFor = (position: RoundPlayerAssignment['position']) =>
    teamAssignments
      .filter((assignment) => assignment.position === position)
      .map((assignment) => nameById.get(assignment.playerId) as string)
      .sort(byName)

  const goalkeepers = namesFor('goalkeeper')
  const linePlayers = namesFor('line')
  const reserves = namesFor('reserve')

  const lines = [`${teamTitle[team]} (${teamAssignments.length})`]

  for (const name of goalkeepers) {
    lines.push(`🧤 ${name}`)
  }

  for (const name of linePlayers) {
    lines.push(`• ${name}`)
  }

  if (reserves.length > 0) {
    lines.push(`Reservas: ${reserves.join(', ')}`)
  }

  return lines
}

/** Texto dos times da rodada, no formato do WhatsApp (*negrito*). */
export function buildLineupShareText(
  context: ShareContext,
  players: Player[],
  assignments: RoundPlayerAssignment[],
  result: RoundResult | null = null,
) {
  const lines = [
    `*${context.groupName}*`,
    `${context.roundDateLabel} · ${context.roundTimeLabel ?? '20h'}`,
  ]

  if (result) {
    lines.push(
      '',
      `Placar: Azul ${result.blueScore} x ${result.blackScore} Preto`,
    )
  }

  lines.push(
    '',
    ...teamLines('blue', players, assignments),
    '',
    ...teamLines('black', players, assignments),
  )

  if (context.appUrl) {
    lines.push('', `Veja no app: ${context.appUrl}`)
  }

  return lines.join('\n')
}

/** Lista de presença da rodada: dentro, fora e quem ainda não respondeu. */
export type GuestShareInfo = {
  playing: string[]
  waitlist: string[]
  filled: number
  maxPlayers: number
  /** Ex.: "R$ 20,00" quando o avulso paga por jogo. */
  feeLabel?: string
}

export function buildAttendanceShareText(
  context: ShareContext,
  players: Player[],
  guests?: GuestShareInfo,
) {
  const namesWith = (status: Player['confirmation']) =>
    players
      .filter((player) => player.confirmation === status)
      .map((player) => player.name)
      .sort(byName)

  const inside = namesWith('inside')
  const outside = namesWith('outside')
  const pending = namesWith('pending')

  const group = (label: string, names: string[]) =>
    `${label} (${names.length}): ${names.length > 0 ? names.join(', ') : '-'}`

  const lines = [
    `*${context.groupName}*`,
    `${context.roundDateLabel} · ${context.roundTimeLabel ?? '20h'}`,
    '',
    group('✅ Dentro', inside),
    group('❌ Fora', outside),
    group('⏳ Sem resposta', pending),
  ]

  if (guests && guests.playing.length + guests.waitlist.length > 0) {
    lines.push(group('🎟️ Avulsos', guests.playing))

    if (guests.waitlist.length > 0) {
      lines.push(
        `🕒 Lista de espera (${guests.waitlist.length}): ${guests.waitlist
          .map((name, index) => `${index + 1}º ${name}`)
          .join(', ')}`,
      )
    }
  }

  if (guests) {
    lines.push(`Vagas: ${guests.filled}/${guests.maxPlayers}`)

    if (guests.feeLabel) {
      lines.push(`Avulso paga ${guests.feeLabel} por jogo`)
    }
  }

  if (context.appUrl) {
    lines.push('', `Confirme no app: ${context.appUrl}`)
  }

  return lines.join('\n')
}

/** Link que abre o WhatsApp com o texto pronto para escolher o grupo. */
export function whatsAppShareUrl(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}
