import type { Player } from '../data/players'

export type RoundGuest = {
  playerId: string
  name: string
  addedBy: string | null
  createdAt: string
  /** O admin marcou que recebeu o pagamento do jogo. */
  paid?: boolean
}

export type GuestRow = {
  player_id: string
  added_by: string | null
  created_at: string
  paid_entry_id?: string | null
  players: { name: string } | { name: string }[] | null
}

export const defaultMaxPlayers = 18

export function normalizeGuests(rows: GuestRow[]): RoundGuest[] {
  return rows
    .map((row) => {
      const player = Array.isArray(row.players) ? row.players[0] : row.players
      return {
        playerId: row.player_id,
        name: player?.name ?? 'Avulso',
        addedBy: row.added_by,
        createdAt: row.created_at,
        paid: Boolean(row.paid_entry_id),
      }
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.playerId.localeCompare(b.playerId))
}

export type GuestSplit = {
  /** Avulsos que cabem nas vagas, por ordem de chegada. */
  playing: RoundGuest[]
  /** Os que sobraram: entram se algum mensalista sair. */
  waitlist: RoundGuest[]
  /** Vagas livres depois de mensalistas confirmados e avulsos. */
  openSpots: number
  /** Total de gente confirmada (mensalistas dentro + avulsos que cabem). */
  filled: number
}

/**
 * Lista de espera: mensalista confirmado sempre tem prioridade. Os avulsos
 * ocupam as vagas que sobram, na ordem em que foram colocados.
 */
export function splitGuests(
  guests: RoundGuest[],
  insideCount: number,
  maxPlayers: number,
): GuestSplit {
  const spotsForGuests = Math.max(0, maxPlayers - insideCount)
  const ordered = [...guests].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.playerId.localeCompare(b.playerId),
  )
  const playing = ordered.slice(0, spotsForGuests)
  const waitlist = ordered.slice(spotsForGuests)
  const filled = Math.min(maxPlayers, insideCount) + playing.length

  return {
    playing,
    waitlist,
    openSpots: Math.max(0, maxPlayers - filled),
    filled,
  }
}

/** Avulso como jogador, para entrar nos times, no ao vivo e nas estatísticas. */
export function guestAsPlayer(guest: RoundGuest, playing: boolean): Player {
  return {
    id: guest.playerId,
    name: guest.name,
    role: 'member',
    confirmation: playing ? 'inside' : 'outside',
    hasAccount: false,
    avatarUrl: null,
    isGuest: true,
  }
}

/** Quantos avulsos esta pessoa já levou (limite de 3 por rodada). */
export function guestsAddedBy(guests: RoundGuest[], playerId: string | null): number {
  return playerId ? guests.filter((guest) => guest.addedBy === playerId).length : 0
}

export const maxGuestsPerMember = 3
