import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { supabase } from '../lib/supabase'
import {
  buildRanking,
  formatCount,
  rankingCategories,
  toCount,
  type PlayerSeasonStats,
  type RankingCategory,
} from '../utils/statsRanking'

type GroupStatsRankingRow = {
  player_id: string
  player_name: string
  matches_played: unknown
  wins: unknown
  draws: unknown
  losses: unknown
  goals: unknown
  assists: unknown
  goalkeeper_saves: unknown
}

type RankingsPageProps = {
  groupId: string | null
  groupName: string
  currentPlayerId: string | null
}

function toSeasonStats(row: GroupStatsRankingRow): PlayerSeasonStats {
  return {
    playerId: row.player_id,
    playerName: row.player_name,
    matchesPlayed: toCount(row.matches_played),
    wins: toCount(row.wins),
    draws: toCount(row.draws),
    losses: toCount(row.losses),
    goals: toCount(row.goals),
    assists: toCount(row.assists),
    goalkeeperSaves: toCount(row.goalkeeper_saves),
  }
}

const medals: Record<number, string> = {
  1: '🥇',
  2: '🥈',
  3: '🥉',
}

export function RankingsPage({
  groupId,
  groupName,
  currentPlayerId,
}: RankingsPageProps) {
  const [category, setCategory] =
    useState<RankingCategory>('goals')
  const [stats, setStats] = useState<PlayerSeasonStats[] | null>(
    null,
  )
  const [error, setError] = useState('')

  useEffect(() => {
    if (!groupId) {
      return
    }

    let ignoreResult = false

    void supabase
      .rpc('get_group_stats_ranking', {
        target_group_id: groupId,
      })
      .then(({ data, error: rpcError }) => {
        if (ignoreResult) {
          return
        }

        if (rpcError || !Array.isArray(data)) {
          console.error('Erro ao carregar rankings:', rpcError)
          setError('Não foi possível carregar os rankings agora.')
          return
        }

        setError('')
        setStats(
          (data as GroupStatsRankingRow[]).map(toSeasonStats),
        )
      })

    return () => {
      ignoreResult = true
    }
  }, [groupId])

  const selectedCategory =
    rankingCategories.find((item) => item.id === category) ??
    rankingCategories[0]

  const ranking = stats ? buildRanking(stats, category) : []

  return (
    <section className="rankings-page">
      <div className="page-heading">
        <p className="eyebrow">{groupName}</p>
        <h1>Rankings</h1>
        <p>
          Somatório de todas as rodadas com placar registrado.
        </p>
      </div>

      <div
        className="ranking-tabs"
        role="tablist"
        aria-label="Categoria do ranking"
      >
        {rankingCategories.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === category}
            className={`ranking-tab ${
              item.id === category ? 'ranking-tab--active' : ''
            }`}
            onClick={() => setCategory(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="players-card ranking-card" role="tabpanel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Temporada</p>
            <h2>{selectedCategory.label}</h2>
          </div>
        </div>

        {error && (
          <p className="login-message login-message--error" role="alert">
            {error}
          </p>
        )}

        {!error && stats === null && groupId && (
          <p className="profile-placeholder" role="status">
            Carregando rankings...
          </p>
        )}

        {!error && stats !== null && ranking.length === 0 && (
          <p className="profile-placeholder">
            {selectedCategory.emptyText}
          </p>
        )}

        {ranking.length > 0 && (
          <ol className="ranking-list">
            {ranking.map((entry) => {
              const isCurrentPlayer =
                entry.playerId === currentPlayerId

              return (
                <li
                  key={entry.playerId}
                  className={`ranking-item ${
                    isCurrentPlayer ? 'ranking-item--me' : ''
                  }`}
                >
                  <span
                    className="ranking-position"
                    aria-label={`${entry.position}º lugar`}
                  >
                    {medals[entry.position] ?? `${entry.position}º`}
                  </span>

                  <Link
                    className="ranking-name"
                    to={`/jogadores/${entry.playerId}`}
                  >
                    {entry.playerName}
                    {isCurrentPlayer && (
                      <span className="ranking-me-tag">você</span>
                    )}
                  </Link>

                  <span className="ranking-value">
                    <strong>{entry.value}</strong>
                    {category !== 'matchesPlayed' && (
                      <small>
                        {formatCount(entry.matchesPlayed, [
                          'jogo',
                          'jogos',
                        ])}
                      </small>
                    )}
                  </span>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      <Link className="history-cta-link" to="/historico">
        Ver histórico e ranking de notas
      </Link>
    </section>
  )
}
