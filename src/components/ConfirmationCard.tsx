import type { ConfirmationStatus, Player } from '../data/players'
import { AvatarContent } from './AvatarContent'

type ConfirmationChoice = Exclude<
  ConfirmationStatus,
  'pending'
>

type ConfirmationCardProps = {
  currentConfirmation: ConfirmationStatus | undefined
  isOpen: boolean
  statusText: string
  deadlineText: string
  /** Ex.: "20h". */
  startLabel?: string
  /** Ex.: "Segunda-feira, 15 de dezembro · 20h às 21h". */
  dateLabel?: string
  /** Quem já está dentro (mensalistas e avulsos que cabem). */
  filled?: number
  /** Vagas da rodada. */
  capacity?: number
  /** Mensalistas que confirmaram, para a fileira de fotos. */
  insidePlayers?: Player[]
  onConfirm: (confirmation: ConfirmationChoice) => void
}

const visibleFaces = 4

function firstName(name: string) {
  return name.split(' ')[0]
}

function insideSummary(players: Player[]) {
  if (players.length === 0) return 'Ninguém confirmou ainda. Seja o primeiro!'
  const names = players.slice(0, 2).map((player) => firstName(player.name))
  const rest = players.length - names.length
  if (rest <= 0) return names.join(' e ')
  return `${names.join(', ')} e mais ${rest}`
}

/** Cartão principal do Início: a rodada, quem já está dentro e a sua resposta. */
export function ConfirmationCard({
  currentConfirmation,
  isOpen,
  statusText,
  deadlineText,
  startLabel = '20h',
  dateLabel,
  filled,
  capacity,
  insidePlayers = [],
  onConfirm,
}: ConfirmationCardProps) {
  const showCounter = typeof filled === 'number' && typeof capacity === 'number' && capacity > 0
  const progress = showCounter ? Math.min(100, Math.round((filled / capacity) * 100)) : 0
  const faces = insidePlayers.slice(0, visibleFaces)
  const extraFaces = insidePlayers.length - faces.length

  return (
    <section className="match-card game-card" aria-labelledby="game-card-title">
      <div className="match-card__header">
        <div>
          <span className="status">{statusText}</span>
          <h2 id="game-card-title">Você vai jogar?</h2>
        </div>

        <span className="match-time">{startLabel}</span>
      </div>

      {dateLabel && <p className="game-card__date">{dateLabel}</p>}

      <p className="deadline">{deadlineText}</p>

      {showCounter && (
        <div className="game-card__crowd">
          <p className="game-card__count" aria-label={`${filled} de ${capacity} vagas preenchidas`}>
            <strong>{filled}</strong>
            <span className="game-card__capacity">/{capacity}</span>
            <span className="game-card__count-label">dentro</span>
          </p>

          <div className="game-card__faces">
            {faces.length > 0 && (
              <ul className="avatar-stack" aria-hidden="true">
                {faces.map((player) => (
                  <li className="avatar-stack__item" key={player.id}>
                    <AvatarContent name={player.name} avatarPath={player.avatarUrl ?? null} />
                  </li>
                ))}
                {extraFaces > 0 && (
                  <li className="avatar-stack__item avatar-stack__more">+{extraFaces}</li>
                )}
              </ul>
            )}
            <span className="game-card__names">{insideSummary(insidePlayers)}</span>
          </div>

          <div
            className="game-card__bar"
            role="progressbar"
            aria-label="Vagas preenchidas"
            aria-valuemin={0}
            aria-valuemax={capacity}
            aria-valuenow={filled}
          >
            <span style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      <div className="confirmation-actions">
        <button
          className={`confirmation-button confirmation-button--inside ${
            currentConfirmation === 'inside'
              ? 'confirmation-button--selected'
              : ''
          }`}
          type="button"
          disabled={!isOpen}
          aria-pressed={currentConfirmation === 'inside'}
          data-haptic="success"
          onClick={() => onConfirm('inside')}
        >
          Dentro
        </button>

        <button
          className={`confirmation-button confirmation-button--outside ${
            currentConfirmation === 'outside'
              ? 'confirmation-button--selected'
              : ''
          }`}
          type="button"
          disabled={!isOpen}
          aria-pressed={currentConfirmation === 'outside'}
          data-haptic="light"
          onClick={() => onConfirm('outside')}
        >
          Fora
        </button>
      </div>

      <p
        className="confirmation-feedback"
        aria-live="polite"
      >
        {currentConfirmation === 'pending' &&
          'Você ainda não respondeu.'}

        {currentConfirmation === 'inside' &&
          'Sua resposta atual: Dentro.'}

        {currentConfirmation === 'outside' &&
          'Sua resposta atual: Fora.'}
      </p>
    </section>
  )
}
