export type ConfirmationStatus =
  | 'inside'
  | 'outside'
  | 'pending'

export type PlayerRole = 'admin' | 'member'

export type Player = {
  id: string
  name: string
  role: PlayerRole
  confirmation: ConfirmationStatus
  hasAccount: boolean
  /** Caminho da foto no bucket avatars (ou null). */
  avatarUrl?: string | null
  /** Avulso: joga só esta rodada, não é mensalista. */
  isGuest?: boolean
}