import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { Player } from '../data/players'
import { avatarPublicUrl } from '../lib/avatar'
import { renderMvpCard, shareOrDownloadImage } from '../lib/mvpCard'
import { supabase } from '../lib/supabase'
import { formatRoundDate } from '../utils/roundDate'
import {
  formatRating,
  outcomeLabels,
  pickRoundMvp,
  statsLine,
  type MvpCandidate,
  type RoundMvp,
} from '../utils/roundMvp'
import { AvatarContent } from './AvatarContent'

type RoundMvpSpotlightProps = {
  groupId: string | null
  groupName: string
  players: Player[]
}

type LoadedMvp = {
  mvp: RoundMvp
  scheduledAt: string
  result: { blueScore: number; blackScore: number } | null
}

const teamLabel = { blue: 'Azul', black: 'Preto' }

/**
 * Destaque da última rodada encerrada: o craque (melhor nota da galera,
 * ou melhores números) com o card pronto para compartilhar.
 */
export function RoundMvpSpotlight({
  groupId,
  groupName,
  players,
}: RoundMvpSpotlightProps) {
  const [loaded, setLoaded] = useState<LoadedMvp | null>(null)
  const [shareState, setShareState] = useState<
    'idle' | 'working' | 'done' | 'failed'
  >('idle')

  useEffect(() => {
    if (!groupId) {
      return
    }

    let ignoreResult = false

    async function loadMvp() {
      const { data: rounds, error: roundError } = await supabase
        .from('rounds')
        .select('id, scheduled_at')
        .eq('group_id', groupId)
        .neq('status', 'cancelled')
        .or(
          `evaluation_closed_at.not.is.null,evaluation_closes_at.lt.${new Date().toISOString()}`,
        )
        .order('scheduled_at', { ascending: false })
        .limit(1)

      const round = (rounds ?? [])[0] as
        | { id: string; scheduled_at: string }
        | undefined

      if (ignoreResult || roundError || !round) {
        if (roundError) {
          console.error('Erro ao buscar a última rodada:', roundError)
        }
        return
      }

      const [summary, stats, assignments, result] = await Promise.all([
        supabase.rpc('get_round_evaluation_summary', {
          target_round_id: round.id,
        }),
        supabase
          .from('round_player_stats')
          .select('player_id, goals, assists, goalkeeper_saves')
          .eq('round_id', round.id),
        supabase
          .from('round_assignments')
          .select('player_id, team')
          .eq('round_id', round.id),
        supabase
          .from('round_results')
          .select('blue_score, black_score')
          .eq('round_id', round.id)
          .maybeSingle(),
      ])

      if (ignoreResult) {
        return
      }

      const failure =
        summary.error ?? stats.error ?? assignments.error ?? result.error

      if (failure) {
        console.error('Erro ao montar o craque da rodada:', failure)
        return
      }

      const resultRow = result.data as {
        blue_score: number
        black_score: number
      } | null
      const roundResult = resultRow
        ? { blueScore: resultRow.blue_score, blackScore: resultRow.black_score }
        : null

      const mvp = pickRoundMvp(
        (
          (summary.data ?? []) as {
            evaluated_player_id: string
            average_rating: number | string | null
            ratings_count: number | string
          }[]
        ).map((row) => ({
          playerId: row.evaluated_player_id,
          average:
            row.average_rating === null ? null : Number(row.average_rating),
          ratingsCount: Number(row.ratings_count),
        })),
        (
          (stats.data ?? []) as {
            player_id: string
            goals: number
            assists: number
            goalkeeper_saves: number
          }[]
        ).map((row) => ({
          playerId: row.player_id,
          goals: row.goals,
          assists: row.assists,
          saves: row.goalkeeper_saves,
        })),
        ((assignments.data ?? []) as { player_id: string; team: 'blue' | 'black' }[]).map(
          (row) => ({ playerId: row.player_id, team: row.team }),
        ),
        roundResult,
      )

      if (mvp) {
        setLoaded({ mvp, scheduledAt: round.scheduled_at, result: roundResult })
      }
    }

    void loadMvp()

    return () => {
      ignoreResult = true
    }
  }, [groupId])

  if (!loaded) {
    return null
  }

  const { mvp, result } = loaded
  const playerById = new Map(players.map((player) => [player.id, player]))
  const nameOf = (candidate: MvpCandidate) =>
    playerById.get(candidate.playerId)?.name ?? 'Jogador'
  const [winner, ...others] = mvp.podium
  const winnerPlayer = playerById.get(winner.playerId)
  const dateLabel = formatRoundDate(new Date(loaded.scheduledAt))
  const highlight =
    mvp.reason === 'rating' && winner.average !== null
      ? formatRating(winner.average)
      : String(winner.goals + winner.assists || winner.saves)
  const highlightCaption =
    mvp.reason === 'rating'
      ? 'nota'
      : winner.goals + winner.assists > 0
        ? 'gols + assist.'
        : 'defesas'
  const resultText = result
    ? `Azul ${result.blueScore} x ${result.blackScore} Preto${
        winner.outcome ? ` · ${outcomeLabels[winner.outcome]} do ${teamLabel[winner.team]}` : ''
      }`
    : ''

  async function handleShare() {
    setShareState('working')

    try {
      const blob = await renderMvpCard({
        title: 'Craque da rodada',
        playerName: nameOf(winner),
        photoUrl: avatarPublicUrl(winnerPlayer?.avatarUrl),
        dateLabel,
        highlight,
        highlightCaption,
        statsText: statsLine(winner),
        resultText,
        groupName,
        footer: window.location.host,
      })
      const outcome = await shareOrDownloadImage(
        blob,
        'craque-da-rodada.png',
        `⭐ Craque da rodada no ${groupName}: ${nameOf(winner)}!`,
      )
      setShareState(outcome === 'cancelled' ? 'idle' : 'done')
    } catch (error) {
      console.error('Erro ao gerar o card:', error)
      setShareState('failed')
    }
  }

  return (
    <section className="mvp-spotlight" aria-label="Craque da rodada">
      <div className="mvp-spotlight__top">
        <p className="mvp-spotlight__eyebrow">⭐ Craque da rodada</p>
        <span>{dateLabel}</span>
      </div>

      <Link
        className="mvp-spotlight__hero"
        to={`/jogadores/${winner.playerId}`}
      >
        <span className="mvp-spotlight__photo player-avatar">
          <AvatarContent
            name={nameOf(winner)}
            avatarPath={winnerPlayer?.avatarUrl}
          />
        </span>
        <span className="mvp-spotlight__info">
          <strong>{nameOf(winner)}</strong>
          {statsLine(winner) && <small>{statsLine(winner)}</small>}
          {resultText && <small>{resultText}</small>}
        </span>
        <span className="mvp-spotlight__badge">
          <strong>{highlight}</strong>
          <small>{highlightCaption}</small>
        </span>
      </Link>

      {mvp.reason === 'stats' && (
        <p className="mvp-spotlight__note">
          Pelas estatísticas: ainda faltaram notas da galera para a média.
        </p>
      )}

      {others.length > 0 && (
        <ol className="mvp-spotlight__podium" start={2}>
          {others.map((candidate, index) => (
            <li key={candidate.playerId}>
              <span className="mvp-spotlight__place">{index + 2}º</span>
              <span className="mvp-spotlight__name">{nameOf(candidate)}</span>
              <span className="mvp-spotlight__value">
                {mvp.reason === 'rating' && candidate.average !== null
                  ? formatRating(candidate.average)
                  : statsLine(candidate)}
              </span>
            </li>
          ))}
        </ol>
      )}

      <button
        type="button"
        className="mvp-spotlight__share"
        disabled={shareState === 'working'}
        onClick={() => void handleShare()}
      >
        {shareState === 'working'
          ? 'Gerando o card...'
          : shareState === 'done'
            ? 'Card pronto! Compartilhar de novo'
            : 'Compartilhar card do craque'}
      </button>

      {shareState === 'failed' && (
        <p className="mvp-spotlight__note" role="alert">
          Não deu para gerar o card neste aparelho.
        </p>
      )}
    </section>
  )
}
