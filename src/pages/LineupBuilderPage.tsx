import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import type { Player } from '../data/players'
import type {
  RoundPlayerAssignment,
  RoundPosition,
  TeamColor,
} from '../data/round'
import { supabase } from '../lib/supabase'
import {
  buildInitialDraft,
  draftBlockingError,
  draftToLineup,
  drawBalancedTeams,
  drawTeams,
  removeOutsidePlayers,
  sortPlayersForLineup,
  summarizeDraft,
  teamStrength,
  type LineupDraft,
} from '../utils/lineupDraft'
import { normalizeHistory, type PlayerHistoryRow } from '../utils/playerEvolution'
import { ratePlayer } from '../utils/playerRating'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
import { AvatarContent } from '../components/AvatarContent'

type LineupBuilderPageProps = {
  roundId: string | null
  /** Para buscar o overall de cada um no sorteio equilibrado. */
  groupId?: string | null
  /** Já sabemos quem é o jogador logado (e o papel dele). */
  isReady: boolean
  isAdmin: boolean
  canBuildLineup: boolean
  formattedRoundDate: string
  players: Player[]
  assignments: RoundPlayerAssignment[]
  onSaved: (assignments: RoundPlayerAssignment[]) => void
}

const confirmationLabel: Record<Player['confirmation'], string> = {
  inside: 'Dentro',
  outside: 'Fora',
  pending: 'Sem resposta',
}

const positionLabel: Record<RoundPosition, string> = {
  line: 'Linha',
  goalkeeper: 'Goleiro',
  reserve: 'Reserva',
}

export function LineupBuilderPage({
  roundId,
  groupId = null,
  isReady,
  isAdmin,
  canBuildLineup,
  formattedRoundDate,
  players,
  assignments,
  onSaved,
}: LineupBuilderPageProps) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState<LineupDraft>(() =>
    buildInitialDraft(players, assignments),
  )
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [ratings, setRatings] = useState<Record<string, number> | null>(null)
  const [isBalancing, setIsBalancing] = useState(false)

  const sortedPlayers = useMemo(
    () => sortPlayersForLineup(players),
    [players],
  )
  const summary = summarizeDraft(players, draft)
  const blockingError = draftBlockingError(summary)
  const strength = ratings ? teamStrength(players, draft, ratings) : null

  if (!isReady || !roundId) {
    return (
      <section className="lineup-builder">
        <p className="lineup-builder__loading">Carregando rodada...</p>
      </section>
    )
  }

  if (!isAdmin) {
    return <Navigate to="/jogos" replace />
  }

  function setTeam(playerId: string, team: TeamColor | null) {
    setDraft((current) => ({
      ...current,
      [playerId]: {
        team,
        position:
          team === null ? 'line' : (current[playerId]?.position ?? 'line'),
      },
    }))
    setError('')
  }

  function setPosition(playerId: string, position: RoundPosition) {
    setDraft((current) => ({
      ...current,
      [playerId]: {
        team: current[playerId]?.team ?? null,
        position,
      },
    }))
    setError('')
  }

  async function loadRatings(): Promise<Record<string, number>> {
    if (ratings) {
      return ratings
    }

    const withHistory = players.filter((player) => !player.isGuest)
    const results = await Promise.all(
      withHistory.map(async (player) => {
        if (!groupId) {
          return [player.id, null] as const
        }

        const { data, error: rpcError } = await supabase.rpc('get_player_round_history', {
          target_group_id: groupId,
          target_player_id: player.id,
        })

        if (rpcError) {
          console.error('Erro ao buscar overall para o sorteio:', rpcError)
          return [player.id, null] as const
        }

        const history = normalizeHistory((data ?? []) as PlayerHistoryRow[])
        return [player.id, ratePlayer(history).overall] as const
      }),
    )

    const loaded: Record<string, number> = {}

    for (const [playerId, overall] of results) {
      if (overall !== null) {
        loaded[playerId] = overall
      }
    }

    setRatings(loaded)
    return loaded
  }

  async function handleBalancedDraw() {
    setIsBalancing(true)
    const loaded = await loadRatings()
    setIsBalancing(false)
    setDraft((current) => drawBalancedTeams(players, current, loaded))
    setError('')
  }

  async function handleSave() {
    if (!roundId || blockingError || isSaving) {
      return
    }

    const lineup = draftToLineup(draft)

    setIsSaving(true)
    setError('')

    const { error: rpcError } = await supabase.rpc(
      'admin_save_round_lineup',
      {
        target_round_id: roundId,
        lineup: lineup.map((assignment) => ({
          player_id: assignment.playerId,
          team: assignment.team,
          position: assignment.position,
        })),
      },
    )

    setIsSaving(false)

    if (rpcError) {
      console.error('Erro ao salvar times:', rpcError)
      setError(
        rpcError.code === '22023'
          ? rpcError.message
          : supabaseErrorMessage('salvar os times', rpcError),
      )
      return
    }

    onSaved(lineup)
    navigate('/jogos')
  }

  if (!canBuildLineup) {
    return (
      <section className="lineup-builder">
        <Link className="back-link" to="/jogos">
          ← Voltar para Jogos
        </Link>
        <div className="page-heading">
          <p className="eyebrow">Montar times</p>
          <h1>Times fechados</h1>
          <p>
            Os resultados desta rodada já foram liberados. Para trocar
            alguém de lugar, use o botão Editar na tela de Jogos.
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="lineup-builder">
      <Link className="back-link" to="/jogos">
        ← Voltar para Jogos
      </Link>

      <div className="page-heading">
        <p className="eyebrow">{formattedRoundDate}</p>
        <h1>Montar times</h1>
        <p>
          Escolha o time e a posição de cada mensalista. Quem fica em
          "Fora" não joga esta rodada.
        </p>
      </div>

      <div className="lineup-builder__summary" aria-live="polite">
        <div className="lineup-count lineup-count--blue">
          <span>Azul</span>
          <strong>{summary.blue}</strong>
        </div>
        <div className="lineup-count lineup-count--black">
          <span>Preto</span>
          <strong>{summary.black}</strong>
        </div>
        <div className="lineup-count">
          <span>Fora</span>
          <strong>{summary.out}</strong>
        </div>
      </div>

      {strength && (strength.blue !== null || strength.black !== null) && (
        <p className="lineup-builder__strength" data-testid="team-strength">
          Força média: <strong className="is-blue">Azul {strength.blue ?? '-'}</strong>
          {' × '}
          <strong className="is-black">{strength.black ?? '-'} Preto</strong>
        </p>
      )}

      <div className="lineup-builder__tools">
        <button
          className="primary-action-button lineup-builder__balance"
          type="button"
          disabled={isBalancing || !players.some((player) => player.confirmation === 'inside')}
          onClick={() => void handleBalancedDraw()}
        >
          {isBalancing ? 'Calculando...' : 'Sortear equilibrado'}
        </button>
        <button
          className="secondary-action-button"
          type="button"
          onClick={() => setDraft(drawTeams(players, draft))}
        >
          Sortear confirmados
        </button>
        <button
          className="secondary-action-button"
          type="button"
          onClick={() => setDraft(removeOutsidePlayers(players, draft))}
          disabled={summary.scheduledButOut.length === 0}
        >
          Tirar quem está fora
        </button>
      </div>

      {(summary.scheduledButOut.length > 0 ||
        summary.confirmedWithoutTeam.length > 0) && (
        <div className="lineup-builder__alerts">
          {summary.scheduledButOut.length > 0 && (
            <p>
              <strong>Escalados que avisaram que estão fora:</strong>{' '}
              {summary.scheduledButOut.join(', ')}
            </p>
          )}
          {summary.confirmedWithoutTeam.length > 0 && (
            <p>
              <strong>Confirmaram e estão sem time:</strong>{' '}
              {summary.confirmedWithoutTeam.join(', ')}
            </p>
          )}
        </div>
      )}

      <ul className="lineup-builder__list">
        {sortedPlayers.map((player) => {
          const slot = draft[player.id] ?? { team: null, position: 'line' }

          return (
            <li
              className={`lineup-row ${
                slot.team ? `lineup-row--${slot.team}` : 'lineup-row--out'
              }`}
              key={player.id}
            >
              <div className="lineup-row__head">
                <span className="player-avatar"><AvatarContent name={player.name} avatarPath={player.avatarUrl} /></span>
                <strong>{player.name}</strong>
                {ratings && player.confirmation === 'inside' && (
                  <span className="lineup-row__overall" aria-label={`Overall ${ratings[player.id] ?? 58}`}>
                    {ratings[player.id] ?? 58}
                  </span>
                )}
                {player.isGuest ? (
                  <span
                    className={`guest-tag ${player.confirmation === 'inside' ? '' : 'guest-tag--waiting'}`}
                  >
                    {player.confirmation === 'inside' ? 'Avulso' : 'Avulso na espera'}
                  </span>
                ) : (
                  <span
                    className={`confirmation-tag confirmation-tag--${player.confirmation}`}
                  >
                    {confirmationLabel[player.confirmation]}
                  </span>
                )}
              </div>

              <div
                className="segmented"
                role="radiogroup"
                aria-label={`Time de ${player.name}`}
              >
                {(
                  [
                    ['blue', 'Azul'],
                    ['black', 'Preto'],
                    [null, 'Fora'],
                  ] as const
                ).map(([team, label]) => (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={slot.team === team}
                    className={`segmented__option segmented__option--${
                      team ?? 'out'
                    }`}
                    onClick={() => setTeam(player.id, team)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {slot.team && (
                <div
                  className="position-picker"
                  role="radiogroup"
                  aria-label={`Posição de ${player.name}`}
                >
                  {(['line', 'goalkeeper', 'reserve'] as const).map(
                    (position) => (
                      <button
                        key={position}
                        type="button"
                        role="radio"
                        aria-checked={slot.position === position}
                        className="position-picker__option"
                        onClick={() => setPosition(player.id, position)}
                      >
                        {positionLabel[position]}
                      </button>
                    ),
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <div className="lineup-builder__footer">
        {(error || blockingError) && (
          <p className="login-message login-message--error" role="alert">
            {error || blockingError}
          </p>
        )}
        <button
          className="primary-action-button"
          type="button"
          disabled={Boolean(blockingError) || isSaving}
          onClick={handleSave}
        >
          {isSaving ? 'Salvando...' : 'Salvar times'}
        </button>
      </div>
    </section>
  )
}
