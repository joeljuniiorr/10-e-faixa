import { useState, type FormEvent } from 'react'
import type { Player } from '../data/players'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import type { GuestActionResult } from '../hooks/useRoundGuests'
import {
  guestsAddedBy,
  maxGuestsPerMember,
  type GuestSplit,
  type RoundGuest,
} from '../utils/roundGuests'

type RoundGuestsCardProps = {
  split: GuestSplit
  maxPlayers: number
  insideCount: number
  guests: RoundGuest[]
  players: Player[]
  currentPlayerId: string | null
  isAdmin: boolean
  isOpen: boolean
  onAdd: (name: string) => Promise<GuestActionResult>
  onRemove: (playerId: string) => Promise<GuestActionResult>
  onNotice: (kind: AppNoticeKind, message: string) => void
}

/** Vagas da rodada, avulsos que vão jogar e a lista de espera. */
export function RoundGuestsCard({
  split,
  maxPlayers,
  insideCount,
  guests,
  players,
  currentPlayerId,
  isAdmin,
  isOpen,
  onAdd,
  onRemove,
  onNotice,
}: RoundGuestsCardProps) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)

  const myCount = guestsAddedBy(guests, currentPlayerId)
  const canAddMore = myCount < maxGuestsPerMember
  const fillPercent = Math.min(100, Math.round((split.filled / maxPlayers) * 100))
  const nameOf = (playerId: string | null) =>
    players.find((player) => player.id === playerId)?.name ?? null

  async function handleAdd(event: FormEvent) {
    event.preventDefault()
    const cleaned = name.trim().replace(/\s+/g, ' ')

    if (cleaned.length < 2) {
      onNotice('error', 'Escreva o nome do avulso (pelo menos 2 letras).')
      return
    }

    setBusy(true)
    const result = await onAdd(cleaned)
    setBusy(false)

    if (!result.ok) {
      onNotice('error', result.message)
      return
    }

    setName('')
    const willPlay = insideCount + split.playing.length < maxPlayers
    onNotice(
      'success',
      willPlay
        ? `${cleaned} está dentro como avulso.`
        : `${cleaned} entrou na lista de espera.`,
    )
  }

  async function handleRemove(guest: RoundGuest) {
    setRemoving(guest.playerId)
    const result = await onRemove(guest.playerId)
    setRemoving(null)

    if (!result.ok) {
      onNotice('error', result.message)
      return
    }

    onNotice('success', `${guest.name} saiu da rodada.`)
  }

  const renderGuest = (guest: RoundGuest, position?: number) => {
    const broughtBy = nameOf(guest.addedBy)
    const canRemove = isOpen && (isAdmin || guest.addedBy === currentPlayerId)

    return (
      <li key={guest.playerId} className="guest-row">
        {position !== undefined && (
          <span className="guest-row__position" aria-label={`${position}º da fila`}>
            {position}º
          </span>
        )}
        <span className="guest-row__name">
          <strong>{guest.name}</strong>
          {broughtBy && <small>levado por {broughtBy}</small>}
        </span>
        {canRemove && (
          <button
            type="button"
            className="guest-row__remove"
            disabled={removing === guest.playerId}
            onClick={() => void handleRemove(guest)}
            aria-label={`Tirar ${guest.name}`}
          >
            {removing === guest.playerId ? 'Tirando...' : 'Tirar'}
          </button>
        )}
      </li>
    )
  }

  return (
    <section className="guests-card" aria-label="Vagas e avulsos">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Vagas</p>
          <h2>Avulsos</h2>
        </div>
        <span className="guests-card__count" data-testid="guest-spots">
          {split.filled}/{maxPlayers}
        </span>
      </div>

      <div
        className="guests-card__meter"
        role="meter"
        aria-label="Vagas preenchidas"
        aria-valuemin={0}
        aria-valuemax={maxPlayers}
        aria-valuenow={split.filled}
      >
        <span style={{ width: `${fillPercent}%` }} />
      </div>
      <p className="guests-card__summary">
        {insideCount} {insideCount === 1 ? 'mensalista' : 'mensalistas'} dentro
        {' · '}
        {split.openSpots === 0
          ? 'sem vagas livres'
          : `${split.openSpots} ${split.openSpots === 1 ? 'vaga livre' : 'vagas livres'}`}
      </p>

      {split.playing.length > 0 && (
        <div className="guests-card__group">
          <h3>Vão jogar</h3>
          <ul>{split.playing.map((guest) => renderGuest(guest))}</ul>
        </div>
      )}

      {split.waitlist.length > 0 && (
        <div className="guests-card__group guests-card__group--waitlist">
          <h3>Lista de espera</h3>
          <ul>{split.waitlist.map((guest, index) => renderGuest(guest, index + 1))}</ul>
        </div>
      )}

      {guests.length === 0 && (
        <p className="guests-card__empty">
          Faltou gente? Leve um amigo para completar o time.
        </p>
      )}

      {isOpen && currentPlayerId && (
        <form className="guests-card__form" onSubmit={(event) => void handleAdd(event)}>
          <label className="visually-hidden" htmlFor="guest-name">
            Nome do avulso
          </label>
          <input
            id="guest-name"
            type="text"
            placeholder="Nome do avulso"
            maxLength={40}
            autoComplete="off"
            value={name}
            disabled={!canAddMore || busy}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" disabled={!canAddMore || busy}>
            {busy ? 'Colocando...' : 'Levar avulso'}
          </button>
        </form>
      )}

      <p className="guests-card__hint">
        {canAddMore
          ? 'Mensalista confirmado tem prioridade. Se alguém sair, o primeiro da espera entra.'
          : `Você já levou ${maxGuestsPerMember} avulsos nesta rodada.`}
      </p>
    </section>
  )
}
