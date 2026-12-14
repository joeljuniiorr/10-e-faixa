import type { Round } from '../data/round'
import { defaultTimeZone, formatRoundMoment } from './roundSchedule'

export type ConfirmationWindowStatus = 'not-started' | 'open' | 'closed'

export type RoundWindow = {
  confirmationWindowStatus: ConfirmationWindowStatus
  isConfirmationOpen: boolean
  /** Admin ainda pode montar os times (antes de liberar o placar). */
  canBuildLineup: boolean
  isResultsOpen: boolean
  isEvaluationClosed: boolean
  isEvaluationOpen: boolean
  evaluationStatusText: string
  confirmationStatusText: string
  confirmationDeadlineText: string
}

/**
 * Em que fase a rodada ativa está (confirmação, jogo, placar, notas) e os
 * textos que o app mostra, sempre com os horários reais da rodada.
 */
export function computeRoundWindow(
  round: Round | null,
  now: Date = new Date(),
  timeZone: string = defaultTimeZone,
): RoundWindow {
  const at = (iso: string) => new Date(iso).getTime()
  const nowMs = now.getTime()
  const isScheduled = round?.status === 'scheduled'

  const confirmationWindowStatus: ConfirmationWindowStatus =
    !round || !isScheduled
      ? 'closed'
      : nowMs < at(round.confirmationOpensAt)
        ? 'not-started'
        : nowMs <= at(round.confirmationClosesAt)
          ? 'open'
          : 'closed'

  const afterResultsOpen = Boolean(round && nowMs >= at(round.resultsOpenAt))
  const canBuildLineup = Boolean(round && isScheduled && !afterResultsOpen)
  const isResultsOpen = Boolean(round && round.status !== 'cancelled' && afterResultsOpen)
  const isEvaluationClosed = Boolean(
    round && (round.evaluationClosedAt !== null || nowMs >= at(round.evaluationClosesAt)),
  )
  const isEvaluationOpen = Boolean(round && isScheduled && afterResultsOpen && !isEvaluationClosed)

  let evaluationStatusText = 'Não há uma rodada ativa para avaliação.'
  if (round) {
    if (isEvaluationOpen) {
      evaluationStatusText = 'Avalie os demais participantes antes do encerramento da janela.'
    } else if (isScheduled && !isEvaluationClosed && !afterResultsOpen) {
      evaluationStatusText = 'As avaliações estarão disponíveis após o jogo.'
    } else {
      evaluationStatusText = 'A janela de avaliação está encerrada.'
    }
  }

  let confirmationStatusText = 'Confirmações abertas'
  let confirmationDeadlineText = 'Ainda não há uma rodada aberta para confirmar.'

  if (round) {
    const opens = formatRoundMoment(round.confirmationOpensAt, timeZone)
    const closes = formatRoundMoment(round.confirmationClosesAt, timeZone)

    if (confirmationWindowStatus === 'open') {
      confirmationDeadlineText = `Você pode responder ou alterar sua escolha até ${closes}.`
    } else if (confirmationWindowStatus === 'not-started') {
      confirmationStatusText = 'Confirmações ainda não abertas'
      confirmationDeadlineText = `As confirmações abrem ${opens}.`
    } else {
      confirmationStatusText = 'Confirmações encerradas'
      confirmationDeadlineText = isScheduled
        ? `O prazo de confirmação encerrou ${closes}.`
        : 'Esta rodada não recebe mais confirmações.'
    }
  } else {
    confirmationStatusText = 'Confirmações encerradas'
  }

  return {
    confirmationWindowStatus,
    isConfirmationOpen: confirmationWindowStatus === 'open',
    canBuildLineup,
    isResultsOpen,
    isEvaluationClosed,
    isEvaluationOpen,
    evaluationStatusText,
    confirmationStatusText,
    confirmationDeadlineText,
  }
}
