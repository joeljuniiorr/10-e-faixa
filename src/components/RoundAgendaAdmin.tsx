import { useState } from 'react'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import type { ScheduleActionResult } from '../hooks/useRoundSchedule'
import {
  cancelReasonPresets,
  durationOptions,
  formatDurationLabel,
  formatRoundMoment,
  formatWeeklySchedule,
  rescheduleBounds,
  toZonedInputValue,
  weekdayOptions,
  zonedInputToIso,
  type ScheduleRound,
  type WeeklySchedule,
} from '../utils/roundSchedule'

type RoundAgendaAdminProps = {
  schedule: WeeklySchedule | null
  /** Próximo jogo marcado (não cancelado). */
  nextRound: ScheduleRound | null
  cancelledRounds: ScheduleRound[]
  timeZone: string
  onSaveSchedule: (weekday: number, time: string, durationMinutes: number) => Promise<ScheduleActionResult>
  onReschedule: (roundId: string, newScheduledAt: string) => Promise<ScheduleActionResult>
  onCancel: (roundId: string, reason: string) => Promise<ScheduleActionResult>
  onRestore: (roundId: string) => Promise<ScheduleActionResult>
  onNotice: (kind: AppNoticeKind, message: string) => void
}

type Mode = 'idle' | 'reschedule' | 'cancel' | 'weekly'

/** Admin: remarcar ou cancelar o jogo da semana e mudar o dia fixo. */
export function RoundAgendaAdmin({
  schedule,
  nextRound,
  cancelledRounds,
  timeZone,
  onSaveSchedule,
  onReschedule,
  onCancel,
  onRestore,
  onNotice,
}: RoundAgendaAdminProps) {
  const [mode, setMode] = useState<Mode>('idle')
  const [busy, setBusy] = useState(false)
  const [newTime, setNewTime] = useState('')
  const [reason, setReason] = useState('')
  const [weekday, setWeekday] = useState(1)
  const [time, setTime] = useState('20:00')
  const [duration, setDuration] = useState(60)
  // Hora de quando a tela abriu: basta para liberar ou travar os botões.
  const [nowMs] = useState(() => Date.now())

  const canChangeNext =
    nextRound !== null && Date.parse(nextRound.scheduledAt) > nowMs

  async function finish(result: ScheduleActionResult, success: string) {
    setBusy(false)

    if (!result.ok) {
      onNotice('error', result.message)
      return
    }

    setMode('idle')
    onNotice('success', success)
  }

  function openReschedule() {
    if (!nextRound) {
      return
    }

    setNewTime(toZonedInputValue(nextRound.scheduledAt, timeZone))
    setMode('reschedule')
  }

  function openCancel() {
    setReason('')
    setMode('cancel')
  }

  function openWeekly() {
    setWeekday(schedule?.weekday ?? 1)
    setTime((schedule?.time ?? '20:00').slice(0, 5))
    setDuration(schedule?.durationMinutes ?? 60)
    setMode('weekly')
  }

  async function handleReschedule() {
    if (!nextRound) {
      return
    }

    const iso = zonedInputToIso(newTime, timeZone)

    if (!iso) {
      onNotice('error', 'Escolha o dia e o horário do jogo.')
      return
    }

    setBusy(true)
    const result = await onReschedule(nextRound.id, iso)
    await finish(result, `Jogo remarcado para ${formatRoundMoment(iso, timeZone)}.`)
  }

  async function handleCancel() {
    if (!nextRound) {
      return
    }

    setBusy(true)
    const result = await onCancel(nextRound.id, reason.trim())
    await finish(result, 'Jogo cancelado. Avise o grupo pelo Início.')
  }

  async function handleRestore(round: ScheduleRound) {
    setBusy(true)
    const result = await onRestore(round.id)
    await finish(result, 'Cancelamento desfeito. O jogo está de volta.')
  }

  async function handleWeekly() {
    setBusy(true)
    const result = await onSaveSchedule(weekday, time, duration)
    await finish(result, 'Dia e horário salvos. Valem a partir da próxima rodada criada.')
  }

  const bounds = nextRound ? rescheduleBounds(nextRound, new Date(nowMs), timeZone) : null

  return (
    <section className="agenda-card" aria-label="Agenda do jogo">
      <div>
        <p className="eyebrow">Agenda do jogo</p>
        {nextRound ? (
          <p className="agenda-card__next">
            Próximo jogo: <strong>{formatRoundMoment(nextRound.scheduledAt, timeZone)}</strong>
            {nextRound.originalScheduledAt && (
              <span className="agenda-card__moved">
                {' '}
                (remarcado, era {formatRoundMoment(nextRound.originalScheduledAt, timeZone)})
              </span>
            )}
          </p>
        ) : (
          <p className="agenda-card__next">Nenhum jogo marcado agora.</p>
        )}
      </div>

      {cancelledRounds.length > 0 && (
        <ul className="agenda-card__cancelled" aria-label="Jogos cancelados">
          {cancelledRounds.map((round) => (
            <li key={round.id}>
              <span>
                <strong>Cancelado:</strong> {formatRoundMoment(round.scheduledAt, timeZone)}
                {round.cancelReason ? ` · ${round.cancelReason}` : ''}
              </span>
              {Date.parse(round.scheduledAt) > nowMs && (
                <button
                  type="button"
                  className="agenda-card__link"
                  disabled={busy}
                  onClick={() => void handleRestore(round)}
                >
                  Desfazer cancelamento
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {mode === 'idle' && (
        <div className="agenda-card__actions">
          <button type="button" disabled={!canChangeNext || busy} onClick={openReschedule}>
            Remarcar
          </button>
          <button
            type="button"
            className="agenda-card__danger"
            disabled={!canChangeNext || busy}
            onClick={openCancel}
          >
            Cancelar jogo
          </button>
        </div>
      )}

      {mode === 'reschedule' && nextRound && bounds && (
        <form
          className="agenda-card__form"
          onSubmit={(event) => {
            event.preventDefault()
            void handleReschedule()
          }}
        >
          <label>
            Novo dia e horário
            <input
              type="datetime-local"
              value={newTime}
              min={bounds.min}
              max={bounds.max}
              required
              onChange={(event) => setNewTime(event.target.value)}
            />
          </label>
          <p className="agenda-card__hint">
            Dá para mudar até 3 dias antes ou depois da data original. Confirmações e times continuam valendo.
          </p>
          <div className="agenda-card__actions">
            <button type="submit" disabled={busy}>
              {busy ? 'Salvando...' : 'Salvar nova data'}
            </button>
            <button type="button" className="agenda-card__ghost" disabled={busy} onClick={() => setMode('idle')}>
              Voltar
            </button>
          </div>
        </form>
      )}

      {mode === 'cancel' && nextRound && (
        <form
          className="agenda-card__form"
          onSubmit={(event) => {
            event.preventDefault()
            void handleCancel()
          }}
        >
          <p className="agenda-card__question">
            Cancelar o jogo de {formatRoundMoment(nextRound.scheduledAt, timeZone)}?
          </p>
          <div className="agenda-card__chips" role="group" aria-label="Motivos comuns">
            {cancelReasonPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={reason === preset}
                className={reason === preset ? 'is-selected' : undefined}
                onClick={() => setReason(preset)}
              >
                {preset}
              </button>
            ))}
          </div>
          <label>
            Motivo
            <input
              type="text"
              value={reason}
              maxLength={120}
              placeholder="Ex.: feriado de Natal"
              required
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <div className="agenda-card__actions">
            <button type="submit" className="agenda-card__danger" disabled={busy || reason.trim().length < 2}>
              {busy ? 'Cancelando...' : 'Confirmar cancelamento'}
            </button>
            <button type="button" className="agenda-card__ghost" disabled={busy} onClick={() => setMode('idle')}>
              Manter jogo
            </button>
          </div>
        </form>
      )}

      <div className="agenda-card__weekly">
        <p>
          <strong>Jogo fixo:</strong>{' '}
          {schedule ? formatWeeklySchedule(schedule) : 'Toda segunda, das 20h às 21h'}
        </p>
        {mode !== 'weekly' && (
          <button type="button" className="agenda-card__link" disabled={busy} onClick={openWeekly}>
            Mudar dia e horário
          </button>
        )}
      </div>

      {mode === 'weekly' && (
        <form
          className="agenda-card__form"
          onSubmit={(event) => {
            event.preventDefault()
            void handleWeekly()
          }}
        >
          <div className="agenda-card__row">
            <label>
              Dia
              <select value={weekday} onChange={(event) => setWeekday(Number(event.target.value))}>
                {weekdayOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Começa
              <input type="time" value={time} step={300} required onChange={(event) => setTime(event.target.value)} />
            </label>
            <label>
              Duração
              <select value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
                {durationOptions.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {formatDurationLabel(minutes)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="agenda-card__hint">
            Vale para as próximas rodadas. Para mudar só o jogo desta semana, use Remarcar.
          </p>
          <div className="agenda-card__actions">
            <button type="submit" disabled={busy || !time}>
              {busy ? 'Salvando...' : 'Salvar dia e horário'}
            </button>
            <button type="button" className="agenda-card__ghost" disabled={busy} onClick={() => setMode('idle')}>
              Voltar
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
