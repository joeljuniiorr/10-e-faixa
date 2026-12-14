import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AvatarContent } from '../components/AvatarContent'
import { ShareActions } from '../components/ShareActions'
import { useSeasonRounds } from '../hooks/useSeasonRounds'
import type { Player } from '../data/players'
import {
  aggregateSeasonStats,
  buildHighlightsShareText,
  rankingPeriods,
  seasonHighlights,
  type RankingPeriod,
  type RankingPeriodId,
} from '../utils/rankingSeason'
import {
  buildRanking,
  formatCount,
  rankingCategories,
  type RankingCategory,
} from '../utils/statsRanking'

type RankingsPageProps = {
  groupId: string | null
  groupName: string
  currentPlayerId: string | null
  /** Mensalistas ativos (avulsos ficam fora do ranking). */
  members: Player[]
}

const medals: Record<number, string> = {
  1: '🥇',
  2: '🥈',
  3: '🥉',
}

function periodSummary(roundsCount: number | null, period: RankingPeriod) {
  if (roundsCount === null) {
    return 'Somatório das rodadas com placar registrado.'
  }

  const suffix = period.id === 'all' ? 'registrado' : period.phrase

  if (roundsCount === 0) {
    return period.id === 'all'
      ? 'Nenhuma rodada com placar registrado ainda.'
      : `Nenhuma rodada com placar ${suffix}.`
  }

  return `${formatCount(roundsCount, ['rodada', 'rodadas'])} com placar ${suffix}.`
}

export function RankingsPage({
  groupId,
  groupName,
  currentPlayerId,
  members,
}: RankingsPageProps) {
  const [category, setCategory] =
    useState<RankingCategory>('goals')
  const [periodId, setPeriodId] = useState<RankingPeriodId>('all')
  const [periods] = useState(() => rankingPeriods())
  const { rounds, error } = useSeasonRounds(groupId)

  const period =
    periods.find((item) => item.id === periodId) ?? periods[0]

  const roster = useMemo(
    () => members.filter((member) => !member.isGuest),
    [members],
  )

  const avatarById = useMemo(
    () => new Map(roster.map((member) => [member.id, member.avatarUrl])),
    [roster],
  )

  const periodRounds = useMemo(
    () =>
      rounds
        ? rounds.filter((round) => period.includes(round.monthKey))
        : null,
    [rounds, period],
  )

  const stats = useMemo(
    () =>
      periodRounds ? aggregateSeasonStats(roster, periodRounds) : null,
    [roster, periodRounds],
  )

  const highlights = useMemo(
    () => (stats ? seasonHighlights(stats) : []),
    [stats],
  )

  const selectedCategory =
    rankingCategories.find((item) => item.id === category) ??
    rankingCategories[0]

  const ranking = stats ? buildRanking(stats, category) : []

  return (
    <section className="rankings-page">
      <div className="page-heading">
        <p className="eyebrow">{groupName}</p>
        <h1>Rankings</h1>
        <p data-testid="ranking-period-summary">
          {periodSummary(periodRounds?.length ?? null, period)}
        </p>
      </div>

      <div
        className="ranking-periods"
        role="group"
        aria-label="Período do ranking"
      >
        {periods.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === period.id}
            className={`ranking-period ${
              item.id === period.id ? 'ranking-period--active' : ''
            }`}
            onClick={() => setPeriodId(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {highlights.length > 0 && periodRounds && (
        <section
          className="season-highlights"
          aria-label={`Destaques ${period.phrase}`}
        >
          <div className="season-highlights__heading">
            <p className="eyebrow">Destaques</p>
            <h2>{period.title}</h2>
          </div>

          <ul className="season-highlights__grid">
            {highlights.map((highlight) => (
              <li
                key={highlight.category}
                className={`season-highlight season-highlight--${highlight.category}`}
              >
                <span className="season-highlight__title">
                  <span aria-hidden="true">{highlight.icon}</span>{' '}
                  {highlight.title}
                </span>
                <span className="player-avatar season-highlight__avatar">
                  <AvatarContent
                    name={highlight.playerName}
                    avatarPath={avatarById.get(highlight.playerId)}
                  />
                </span>
                <Link
                  className="season-highlight__name"
                  to={`/jogadores/${highlight.playerId}`}
                >
                  {highlight.playerName}
                </Link>
                <strong className="season-highlight__value">
                  {highlight.valueLabel}
                </strong>
                {highlight.tiedWith > 0 && (
                  <small className="season-highlight__tie">
                    +{highlight.tiedWith} empatado
                    {highlight.tiedWith > 1 ? 's' : ''}
                  </small>
                )}
              </li>
            ))}
          </ul>

          <ShareActions
            label="Mandar no WhatsApp"
            text={buildHighlightsShareText(
              groupName,
              period,
              highlights,
              periodRounds.length,
            )}
          />
        </section>
      )}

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
            <p className="eyebrow">{period.title}</p>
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
            {period.id === 'all'
              ? selectedCategory.emptyText
              : `Nada registrado ${period.phrase} nesta categoria.`}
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
                    <span
                      className="player-avatar ranking-avatar"
                      aria-hidden="true"
                    >
                      <AvatarContent
                        name={entry.playerName}
                        avatarPath={avatarById.get(entry.playerId)}
                      />
                    </span>
                    <span className="ranking-name__text">
                      {entry.playerName}
                    </span>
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
