import { ShareActions } from './ShareActions'
import {
  buildCancelShareText,
  buildRescheduleShareText,
  formatRoundMoment,
  type ScheduleRound,
} from '../utils/roundSchedule'

type RoundScheduleNoticeProps = {
  groupName: string
  /** Jogos cancelados que ainda viriam. */
  cancelledRounds: ScheduleRound[]
  /** Rodada ativa (para mostrar se foi remarcada). */
  activeRound: ScheduleRound | null
  timeZone: string
  /** Admin ganha o atalho para avisar o grupo no WhatsApp. */
  canShare: boolean
}

/** Avisos de jogo cancelado ou remarcado no topo do Início. */
export function RoundScheduleNotice({
  groupName,
  cancelledRounds,
  activeRound,
  timeZone,
  canShare,
}: RoundScheduleNoticeProps) {
  const nextRound =
    activeRound && activeRound.status !== 'cancelled' ? activeRound : null
  const moved =
    nextRound && nextRound.originalScheduledAt ? nextRound : null

  if (cancelledRounds.length === 0 && !moved) {
    return null
  }

  return (
    <div className="schedule-notices">
      {cancelledRounds.map((round) => (
        <section
          key={round.id}
          className="schedule-notice schedule-notice--cancelled"
          aria-label="Jogo cancelado"
        >
          <span className="schedule-notice__icon" aria-hidden="true">
            🚫
          </span>
          <div className="schedule-notice__body">
            <p className="schedule-notice__title">
              Sem jogo {formatRoundMoment(round.scheduledAt, timeZone)}
            </p>
            {round.cancelReason && (
              <p className="schedule-notice__reason">Motivo: {round.cancelReason}</p>
            )}
            {nextRound && Date.parse(nextRound.scheduledAt) > Date.parse(round.scheduledAt) && (
              <p className="schedule-notice__next">
                Próximo jogo: {formatRoundMoment(nextRound.scheduledAt, timeZone)}
              </p>
            )}
            {canShare && (
              <ShareActions
                label="Avisar no WhatsApp"
                text={buildCancelShareText({
                  groupName,
                  roundAt: round.scheduledAt,
                  reason: round.cancelReason,
                  nextRoundAt:
                    nextRound && Date.parse(nextRound.scheduledAt) > Date.parse(round.scheduledAt)
                      ? nextRound.scheduledAt
                      : null,
                  timeZone,
                })}
              />
            )}
          </div>
        </section>
      ))}

      {moved && moved.originalScheduledAt && (
        <section
          className="schedule-notice schedule-notice--moved"
          aria-label="Jogo remarcado"
        >
          <span className="schedule-notice__icon" aria-hidden="true">
            📅
          </span>
          <div className="schedule-notice__body">
            <p className="schedule-notice__title">
              Jogo remarcado para {formatRoundMoment(moved.scheduledAt, timeZone)}
            </p>
            <p className="schedule-notice__reason">
              Era {formatRoundMoment(moved.originalScheduledAt, timeZone)}.
            </p>
            {canShare && (
              <ShareActions
                label="Avisar no WhatsApp"
                text={buildRescheduleShareText({
                  groupName,
                  originalAt: moved.originalScheduledAt,
                  newAt: moved.scheduledAt,
                  timeZone,
                })}
              />
            )}
          </div>
        </section>
      )}
    </div>
  )
}
