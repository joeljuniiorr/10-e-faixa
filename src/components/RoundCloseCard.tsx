import { useState } from 'react'
import type { GuestActionResult } from '../hooks/useRoundGuests'
import type { ClosedRound } from '../hooks/useRoundClosing'
import { formatRoundMoment } from '../utils/roundSchedule'

type RoundCloseCardProps = {
  /** Rodada ativa que já pode ser encerrada (jogo passou e tem placar). */
  closableRoundId: string | null
  /** Jogo passou mas falta o placar. */
  isMissingResult: boolean
  lastClosed: ClosedRound | null
  timeZone: string
  onFinalize: (roundId: string) => Promise<GuestActionResult>
  onReopen: (roundId: string) => Promise<GuestActionResult>
  onDone: (message: string) => void
}

/**
 * Cartão do admin em Jogos: encerra a rodada (trava placar, gols e notas
 * e já abre a próxima) ou reabre a última encerrada para corrigir.
 */
export function RoundCloseCard({
  closableRoundId,
  isMissingResult,
  lastClosed,
  timeZone,
  onFinalize,
  onReopen,
  onDone,
}: RoundCloseCardProps) {
  const [isConfirming, setIsConfirming] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<GuestActionResult>, successMessage: string) {
    setIsSaving(true)
    setError('')
    const result = await action()
    setIsSaving(false)

    if (!result.ok) {
      setError(result.message)
      return
    }

    setIsConfirming(false)
    onDone(successMessage)
  }

  if (closableRoundId) {
    return (
      <section className="round-close-card" aria-label="Encerrar rodada">
        <p className="eyebrow">Fim de jogo</p>
        <h2>Encerrar a rodada</h2>
        <p>
          Trava o placar, os gols e as notas, mostra o craque da rodada e já
          abre a próxima para a galera confirmar presença.
        </p>

        {error && (
          <p className="login-message login-message--error" role="alert">
            {error}
          </p>
        )}

        {!isConfirming ? (
          <button
            className="primary-action-button"
            type="button"
            onClick={() => setIsConfirming(true)}
          >
            Encerrar rodada
          </button>
        ) : (
          <div className="round-close-card__confirm">
            <p>
              <strong>Tudo certo com o placar e os gols?</strong> Depois de
              encerrar, a votação das notas também fecha.
            </p>
            <div className="round-close-card__actions">
              <button
                className="primary-action-button"
                type="button"
                disabled={isSaving}
                onClick={() =>
                  run(
                    () => onFinalize(closableRoundId),
                    'Rodada encerrada. A próxima já está aberta para confirmar.',
                  )
                }
              >
                {isSaving ? 'Encerrando...' : 'Sim, encerrar'}
              </button>
              <button
                className="secondary-action-button"
                type="button"
                disabled={isSaving}
                onClick={() => setIsConfirming(false)}
              >
                Voltar
              </button>
            </div>
          </div>
        )}
      </section>
    )
  }

  if (isMissingResult) {
    return (
      <section className="round-close-card round-close-card--muted" aria-label="Encerrar rodada">
        <p className="eyebrow">Fim de jogo</p>
        <h2>Encerrar a rodada</h2>
        <p>Registre o placar para poder encerrar a rodada.</p>
      </section>
    )
  }

  if (lastClosed) {
    return (
      <section className="round-close-card round-close-card--closed" aria-label="Rodada encerrada">
        <p className="eyebrow">Rodada encerrada</p>
        <p>
          O jogo de {formatRoundMoment(lastClosed.scheduledAt, timeZone)} está
          encerrado. Dá para reabrir para corrigir até{' '}
          {formatRoundMoment(lastClosed.evaluationClosesAt, timeZone)}.
        </p>

        {error && (
          <p className="login-message login-message--error" role="alert">
            {error}
          </p>
        )}

        <button
          className="secondary-action-button"
          type="button"
          disabled={isSaving}
          onClick={() =>
            run(
              () => onReopen(lastClosed.id),
              'Rodada reaberta. Corrija e encerre de novo quando terminar.',
            )
          }
        >
          {isSaving ? 'Reabrindo...' : 'Reabrir para corrigir'}
        </button>
      </section>
    )
  }

  return null
}
