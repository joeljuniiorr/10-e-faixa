import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { AvatarContent } from '../components/AvatarContent'
import { ShareActions } from '../components/ShareActions'
import type { Player } from '../data/players'
import type { RoundPlayerAssignment, RoundResult } from '../data/round'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import { supabase } from '../lib/supabase'
import {
  buildLiveShareText,
  clockSeconds,
  describeEvent,
  emptyClock,
  eventMinute,
  formatClock,
  livePlayerLines,
  liveScore,
  otherTeam,
  sortTimeline,
  teamNames,
  type LiveClock,
  type LiveEvent,
  type LiveEventKind,
  type LiveTeam,
} from '../utils/liveMatch'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'

type LiveMatchPageProps = {
  roundId: string | null
  groupName: string
  isReady: boolean
  isAdmin: boolean
  players: Player[]
  assignments: RoundPlayerAssignment[]
  matchMinutes: number
  onFinished: (result: RoundResult) => void
  onNotice: (kind: AppNoticeKind, message: string) => void
}

type EventRow = {
  id: string
  kind: LiveEventKind
  team: LiveTeam
  player_id: string | null
  assist_player_id: string | null
  minute: number
  created_at: string
}

type ClockRow = {
  running_since: string | null
  elapsed_seconds: number
  finished_at: string | null
}

type GoalDraft = {
  team: LiveTeam
  minute: number
  step: 'scorer' | 'assist'
  isOwnGoal: boolean
  scorerId: string | null
}

const refreshMs = 5000

export function LiveMatchPage({
  roundId,
  groupName,
  isReady,
  isAdmin,
  players,
  assignments,
  matchMinutes,
  onFinished,
  onNotice,
}: LiveMatchPageProps) {
  const navigate = useNavigate()
  const [events, setEvents] = useState<LiveEvent[]>([])
  const [clock, setClock] = useState<LiveClock>(emptyClock)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [version, setVersion] = useState(0)
  const [goalDraft, setGoalDraft] = useState<GoalDraft | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [isConfirmingFinish, setIsConfirmingFinish] = useState(false)

  const playerById = useMemo(
    () => new Map(players.map((player) => [player.id, player])),
    [players],
  )

  const nameOf = useCallback(
    (playerId: string | null) =>
      playerId ? playerById.get(playerId)?.name ?? 'Jogador' : null,
    [playerById],
  )

  const teamPlayers = useMemo(() => {
    const byTeam: Record<LiveTeam, { player: Player; isKeeper: boolean }[]> = {
      blue: [],
      black: [],
    }

    for (const assignment of assignments) {
      const player = playerById.get(assignment.playerId)

      if (player) {
        byTeam[assignment.team].push({
          player,
          isKeeper: assignment.position === 'goalkeeper',
        })
      }
    }

    return byTeam
  }, [assignments, playerById])

  useEffect(() => {
    if (!roundId) {
      return
    }

    let ignoreResult = false

    async function loadLive() {
      const [eventsResult, clockResult] = await Promise.all([
        supabase
          .from('round_match_events')
          .select('id, kind, team, player_id, assist_player_id, minute, created_at')
          .eq('round_id', roundId)
          .order('created_at', { ascending: true }),
        supabase
          .from('round_live_clock')
          .select('running_since, elapsed_seconds, finished_at')
          .eq('round_id', roundId)
          .maybeSingle(),
      ])

      if (ignoreResult) {
        return
      }

      if (eventsResult.error || clockResult.error) {
        console.error(
          'Erro ao carregar o jogo ao vivo:',
          eventsResult.error ?? clockResult.error,
        )
        setHasLoaded(true)
        return
      }

      setEvents(
        ((eventsResult.data ?? []) as EventRow[]).map((row) => ({
          id: row.id,
          kind: row.kind,
          team: row.team,
          playerId: row.player_id,
          assistPlayerId: row.assist_player_id,
          minute: row.minute,
          createdAt: row.created_at,
        })),
      )

      const clockRow = clockResult.data as ClockRow | null
      setClock(
        clockRow
          ? {
              runningSince: clockRow.running_since,
              elapsedSeconds: clockRow.elapsed_seconds,
              finishedAt: clockRow.finished_at,
            }
          : emptyClock,
      )
      setHasLoaded(true)
    }

    void loadLive()
    const timer = window.setInterval(() => void loadLive(), refreshMs)

    return () => {
      ignoreResult = true
      window.clearInterval(timer)
    }
  }, [roundId, version])

  const isRunning = Boolean(clock.runningSince)

  useEffect(() => {
    if (!isRunning) {
      return
    }

    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [isRunning])

  if (!isReady || !roundId) {
    return (
      <section className="live-page">
        <p className="app-loading" role="status">
          Carregando rodada...
        </p>
      </section>
    )
  }

  if (assignments.length === 0) {
    return isAdmin ? (
      <Navigate to="/jogos/montar" replace />
    ) : (
      <section className="live-page">
        <Link className="back-link" to="/jogos">
          ← Voltar para Jogos
        </Link>
        <p className="empty-state">Os times ainda não foram montados.</p>
      </section>
    )
  }

  const seconds = clockSeconds(clock, now)
  const score = liveScore(events)
  const lines = livePlayerLines(events)
  const timeline = sortTimeline(events)
  const isFinished = Boolean(clock.finishedAt)
  const canCommand = isAdmin && !isFinished

  async function runRpc(
    name: string,
    args: Record<string, unknown>,
    action: string,
  ): Promise<boolean> {
    setIsBusy(true)
    const { error } = await supabase.rpc(name, args)
    setIsBusy(false)

    if (error) {
      console.error(`Erro em ${name}:`, error)
      onNotice('error', supabaseErrorMessage(action, error))
      return false
    }

    setVersion((current) => current + 1)
    return true
  }

  function handleClock(action: 'start' | 'pause' | 'reset') {
    // Mostra na hora; o banco confirma em seguida.
    setNow(new Date())
    setClock((current) => {
      if (action === 'start') {
        return {
          ...current,
          runningSince: current.runningSince ?? new Date().toISOString(),
          finishedAt: null,
        }
      }

      if (action === 'pause') {
        return {
          runningSince: null,
          elapsedSeconds: clockSeconds(current),
          finishedAt: current.finishedAt,
        }
      }

      return emptyClock
    })

    void runRpc(
      'admin_control_live_clock',
      { target_round_id: roundId, clock_action: action },
      'mexer no cronômetro',
    )
  }

  async function saveEvent(
    kind: LiveEventKind,
    team: LiveTeam,
    playerId: string | null,
    assistPlayerId: string | null,
    minute: number,
  ) {
    const saved = await runRpc(
      'admin_add_match_event',
      {
        target_round_id: roundId,
        event_kind: kind,
        event_team: team,
        event_player_id: playerId,
        event_assist_player_id: assistPlayerId,
        event_minute: minute,
      },
      'lançar o lance',
    )

    if (saved && kind !== 'save') {
      onNotice(
        'success',
        `GOOOL do ${teamNames[team]}! ${
          kind === 'own_goal' ? '(gol contra)' : nameOf(playerId) ?? ''
        }`.trim(),
      )
    }
  }

  function handlePickScorer(playerId: string | null) {
    if (!goalDraft) {
      return
    }

    if (goalDraft.isOwnGoal || !playerId) {
      void saveEvent(
        goalDraft.isOwnGoal ? 'own_goal' : 'goal',
        goalDraft.team,
        playerId,
        null,
        goalDraft.minute,
      )
      setGoalDraft(null)
      return
    }

    const teammates = teamPlayers[goalDraft.team].filter(
      (entry) => entry.player.id !== playerId,
    )

    if (teammates.length === 0) {
      void saveEvent('goal', goalDraft.team, playerId, null, goalDraft.minute)
      setGoalDraft(null)
      return
    }

    setGoalDraft({ ...goalDraft, step: 'assist', scorerId: playerId })
  }

  function handlePickAssist(assistId: string | null) {
    if (!goalDraft) {
      return
    }

    void saveEvent(
      'goal',
      goalDraft.team,
      goalDraft.scorerId,
      assistId,
      goalDraft.minute,
    )
    setGoalDraft(null)
  }

  async function handleFinish() {
    setIsBusy(true)
    const { data, error } = await supabase.rpc('admin_finish_live_match', {
      target_round_id: roundId,
    })
    setIsBusy(false)
    setIsConfirmingFinish(false)

    if (error) {
      console.error('Erro ao encerrar o jogo:', error)
      onNotice('error', supabaseErrorMessage('encerrar o jogo', error))
      return
    }

    const row = (Array.isArray(data) ? data[0] : data) as
      | { blue_score: number; black_score: number }
      | undefined
    const result = {
      blueScore: row?.blue_score ?? score.blue,
      blackScore: row?.black_score ?? score.black,
    }

    onFinished(result)
    onNotice(
      'success',
      `Fim de jogo: Azul ${result.blueScore} x ${result.blackScore} Preto. Placar e estatísticas salvos.`,
    )
    navigate('/jogos')
  }

  const draftList = goalDraft
    ? goalDraft.step === 'scorer'
      ? teamPlayers[
          goalDraft.isOwnGoal ? otherTeam(goalDraft.team) : goalDraft.team
        ]
      : teamPlayers[goalDraft.team].filter(
          (entry) => entry.player.id !== goalDraft.scorerId,
        )
    : []

  return (
    <section className="live-page">
      <Link className="back-link" to="/jogos">
        ← Voltar para Jogos
      </Link>

      <section
        className={`live-board ${isRunning ? 'live-board--running' : ''}`}
        aria-label="Placar ao vivo"
      >
        <div className="live-board__status">
          {isFinished ? (
            <span className="live-badge live-badge--finished">Encerrado</span>
          ) : isRunning ? (
            <span className="live-badge">
              <span className="live-badge__dot" aria-hidden="true" />
              Ao vivo
            </span>
          ) : (
            <span className="live-badge live-badge--paused">
              {seconds > 0 ? 'Pausado' : 'Antes do jogo'}
            </span>
          )}
          <span className="live-board__group">{groupName}</span>
        </div>

        <div className="live-score">
          <div className="live-score__team live-score__team--blue">
            <span>Azul</span>
            <strong data-testid="live-score-blue">{score.blue}</strong>
          </div>
          <span className="live-score__x" aria-hidden="true">
            ×
          </span>
          <div className="live-score__team live-score__team--black">
            <span>Preto</span>
            <strong data-testid="live-score-black">{score.black}</strong>
          </div>
        </div>

        <p className="live-clock" aria-label="Tempo de jogo">
          <strong>{formatClock(seconds)}</strong>
          <span> / {formatClock(matchMinutes * 60)}</span>
        </p>

        {canCommand && (
          <div className="live-clock-actions">
            {isRunning ? (
              <button
                type="button"
                className="live-clock-button"
                onClick={() => handleClock('pause')}
              >
                ❚❚ Pausar
              </button>
            ) : (
              <button
                type="button"
                className="live-clock-button live-clock-button--start"
                onClick={() => handleClock('start')}
              >
                ▶ {seconds > 0 ? 'Continuar' : 'Começar jogo'}
              </button>
            )}
            {seconds > 0 && !isRunning && (
              <button
                type="button"
                className="live-clock-button live-clock-button--ghost"
                onClick={() => handleClock('reset')}
              >
                Zerar
              </button>
            )}
          </div>
        )}
      </section>

      {!hasLoaded && (
        <p className="app-loading" role="status">
          Carregando lances...
        </p>
      )}

      {canCommand && !goalDraft && (
        <div className="live-goal-buttons">
          {(['blue', 'black'] as LiveTeam[]).map((team) => (
            <button
              key={team}
              type="button"
              className={`live-goal-button live-goal-button--${team}`}
              disabled={isBusy}
              onClick={() =>
                setGoalDraft({
                  team,
                  minute: eventMinute(clockSeconds(clock)),
                  step: 'scorer',
                  isOwnGoal: false,
                  scorerId: null,
                })
              }
            >
              <span aria-hidden="true">⚽</span> Gol do {teamNames[team]}
            </button>
          ))}
        </div>
      )}

      {goalDraft && (
        <section
          className={`players-card live-sheet live-sheet--${goalDraft.team}`}
          aria-label="Lançar gol"
        >
          <p className="eyebrow">
            Gol do {teamNames[goalDraft.team]} · {goalDraft.minute}'
          </p>
          <h2>
            {goalDraft.step === 'scorer'
              ? goalDraft.isOwnGoal
                ? 'Quem fez contra?'
                : 'Quem fez?'
              : `Quem deu o passe para ${nameOf(goalDraft.scorerId)}?`}
          </h2>

          <div className="live-pick-grid">
            {draftList.map(({ player }) => (
              <button
                key={player.id}
                type="button"
                className="live-pick"
                onClick={() =>
                  goalDraft.step === 'scorer'
                    ? handlePickScorer(player.id)
                    : handlePickAssist(player.id)
                }
              >
                <span className="player-avatar">
                  <AvatarContent
                    name={player.name}
                    avatarPath={player.avatarUrl}
                  />
                </span>
                <span>{player.name}</span>
              </button>
            ))}
          </div>

          <div className="live-sheet__actions">
            {goalDraft.step === 'scorer' ? (
              <>
                <button
                  type="button"
                  className="manage-button"
                  onClick={() =>
                    setGoalDraft({
                      ...goalDraft,
                      isOwnGoal: !goalDraft.isOwnGoal,
                    })
                  }
                >
                  {goalDraft.isOwnGoal ? 'Não foi contra' : 'Foi gol contra'}
                </button>
                <button
                  type="button"
                  className="manage-button"
                  onClick={() => handlePickScorer(null)}
                >
                  Não sei quem fez
                </button>
              </>
            ) : (
              <button
                type="button"
                className="manage-button"
                onClick={() => handlePickAssist(null)}
              >
                Sem assistência
              </button>
            )}
            <button
              type="button"
              className="danger-button"
              onClick={() => setGoalDraft(null)}
            >
              Cancelar
            </button>
          </div>
        </section>
      )}

      <div className="live-teams">
        {(['blue', 'black'] as LiveTeam[]).map((team) => (
          <section
            key={team}
            className={`players-card live-team live-team--${team}`}
            aria-label={`Time ${teamNames[team]}`}
          >
            <h2>{teamNames[team]}</h2>
            <ul>
              {teamPlayers[team].map(({ player, isKeeper }) => {
                const line = lines.get(player.id)

                return (
                  <li key={player.id}>
                    <span className="live-team__name">
                      {player.name}
                      {isKeeper && <small> · goleiro</small>}
                    </span>
                    <span className="live-team__marks">
                      {line?.goals ? <span title="Gols">⚽{line.goals}</span> : null}
                      {line?.assists ? (
                        <span title="Assistências">👟{line.assists}</span>
                      ) : null}
                      {line?.saves ? <span title="Defesas">🧤{line.saves}</span> : null}
                    </span>
                    {canCommand && isKeeper && (
                      <button
                        type="button"
                        className="live-save-button"
                        disabled={isBusy}
                        aria-label={`Defesa de ${player.name}`}
                        onClick={() =>
                          void saveEvent(
                            'save',
                            team,
                            player.id,
                            null,
                            eventMinute(clockSeconds(clock)),
                          )
                        }
                      >
                        🧤 +1
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      <section className="players-card live-timeline">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Lance a lance</p>
            <h2>Linha do tempo</h2>
          </div>
        </div>

        {timeline.length === 0 ? (
          <p className="empty-state">Nenhum lance ainda. Bola rolando!</p>
        ) : (
          <ol className="live-timeline__list">
            {timeline.map((event) => (
              <li
                key={event.id}
                className={`live-event live-event--${event.team} live-event--${event.kind}`}
              >
                <span className="live-event__minute">{event.minute}'</span>
                <span className="live-event__icon" aria-hidden="true">
                  {event.kind === 'save' ? '🧤' : '⚽'}
                </span>
                <span className="live-event__text">
                  {describeEvent(event, nameOf)}
                </span>
                {canCommand && (
                  <button
                    type="button"
                    className="finance-entry__delete"
                    aria-label={`Desfazer: ${describeEvent(event, nameOf)}`}
                    disabled={isBusy}
                    onClick={() =>
                      void runRpc(
                        'admin_remove_match_event',
                        { target_event_id: event.id },
                        'desfazer o lance',
                      )
                    }
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}

        <div className="finance-charge">
          <p className="eyebrow">Mandar o placar</p>
          <ShareActions
            label="Placar no WhatsApp"
            text={buildLiveShareText({
              groupName,
              events,
              seconds,
              isFinished,
              nameOf,
            })}
          />
        </div>
      </section>

      {isAdmin && isFinished && (
        <section className="players-card live-finish">
          <p>
            Jogo encerrado e placar salvo. Precisa corrigir algum lance?
          </p>
          <button
            type="button"
            className="secondary-action-button"
            onClick={() => handleClock('start')}
          >
            Reabrir o jogo
          </button>
        </section>
      )}

      {canCommand && (
        <section className="players-card live-finish">
          {isConfirmingFinish ? (
            <>
              <h2>
                Encerrar com Azul {score.blue} x {score.black} Preto?
              </h2>
              <p>
                O placar e os gols, assistências e defesas desta rodada
                passam a ser estes. O que foi lançado à mão será
                substituído.
              </p>
              <div className="add-player-form__actions">
                <button
                  type="button"
                  className="secondary-action-button"
                  onClick={() => setIsConfirmingFinish(false)}
                >
                  Voltar
                </button>
                <button
                  type="button"
                  className="primary-action-button"
                  disabled={isBusy}
                  onClick={() => void handleFinish()}
                >
                  {isBusy ? 'Salvando...' : 'Encerrar jogo'}
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="live-finish__button"
              onClick={() => setIsConfirmingFinish(true)}
            >
              🏁 Apito final
            </button>
          )}
        </section>
      )}
    </section>
  )
}
