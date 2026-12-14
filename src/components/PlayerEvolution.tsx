import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  niceMax,
  normalizeHistory,
  shortRoundDate,
  summarizeEvolution,
  type HistoryOutcome,
  type PlayerHistoryRow,
  type PlayerRoundHistory,
} from '../utils/playerEvolution'
import { formatRating } from '../utils/roundMvp'

type PlayerEvolutionProps = {
  groupId: string | null
  playerId: string
}

const outcomeShort: Record<HistoryOutcome, string> = {
  win: 'V',
  draw: 'E',
  loss: 'D',
}

const outcomeLong: Record<HistoryOutcome, string> = {
  win: 'Vitória',
  draw: 'Empate',
  loss: 'Derrota',
}

const maxRounds = 12

/**
 * Evolução do jogador: resumo, forma recente e dois gráficos simples
 * (nota da galera e participação em gols) das últimas rodadas.
 */
export function PlayerEvolution({ groupId, playerId }: PlayerEvolutionProps) {
  const [history, setHistory] = useState<PlayerRoundHistory[] | null>(null)
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    if (!groupId) {
      return
    }

    let ignoreResult = false

    async function loadHistory() {
      const { data, error } = await supabase.rpc('get_player_round_history', {
        target_group_id: groupId,
        target_player_id: playerId,
      })

      if (ignoreResult) {
        return
      }

      if (error) {
        console.error('Erro ao carregar a evolução:', error)
        setHasError(true)
        return
      }

      setHasError(false)
      setHistory(normalizeHistory((data ?? []) as PlayerHistoryRow[]))
    }

    void loadHistory()

    return () => {
      ignoreResult = true
    }
  }, [groupId, playerId])

  if (hasError) {
    return (
      <section className="profile-card evolution">
        <p className="eyebrow">Evolução</p>
        <p className="profile-placeholder">
          Não foi possível carregar a evolução agora.
        </p>
      </section>
    )
  }

  if (!history) {
    return (
      <section className="profile-card evolution">
        <p className="eyebrow">Evolução</p>
        <p className="profile-placeholder">Carregando evolução...</p>
      </section>
    )
  }

  if (history.length === 0) {
    return (
      <section className="profile-card evolution">
        <p className="eyebrow">Evolução</p>
        <h2>Rodada a rodada</h2>
        <p className="profile-placeholder">
          A evolução aparece depois do primeiro jogo com placar.
        </p>
      </section>
    )
  }

  const summary = summarizeEvolution(history)
  const recent = history.slice(-maxRounds)
  const rated = recent.filter((round) => round.average !== null)

  return (
    <section className="profile-card evolution" aria-label="Evolução">
      <p className="eyebrow">Evolução</p>
      <h2>Rodada a rodada</h2>

      <div className="evolution-tiles">
        <div className="evolution-tile">
          <strong>{summary.pointsRate}%</strong>
          <span>Aproveitamento</span>
        </div>
        <div className="evolution-tile">
          <strong>
            {summary.ratingAverage !== null
              ? formatRating(summary.ratingAverage)
              : '–'}
          </strong>
          <span>
            Nota média
            {summary.ratingTrend !== null && summary.ratingTrend !== 0 && (
              <em
                className={
                  summary.ratingTrend > 0 ? 'trend trend--up' : 'trend trend--down'
                }
              >
                {summary.ratingTrend > 0 ? ' ▲ ' : ' ▼ '}
                {formatRating(Math.abs(summary.ratingTrend))}
              </em>
            )}
          </span>
        </div>
        <div className="evolution-tile">
          <strong>{formatRating(summary.goalsPerMatch)}</strong>
          <span>Gols por jogo</span>
        </div>
      </div>

      <div className="evolution-form" aria-label="Últimos resultados">
        <span>Últimos jogos</span>
        <ol>
          {summary.form.map((outcome, index) => (
            <li
              key={`${outcome}-${index}`}
              className={`form-chip form-chip--${outcome}`}
              title={outcomeLong[outcome]}
            >
              <span aria-hidden="true">{outcomeShort[outcome]}</span>
              <span className="visually-hidden">{outcomeLong[outcome]}</span>
            </li>
          ))}
        </ol>
      </div>

      <RatingChart rounds={rated} />
      <InvolvementChart rounds={recent} />

      <details className="evolution-table">
        <summary>Ver tabela</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Placar</th>
              <th scope="col">Res.</th>
              <th scope="col">G</th>
              <th scope="col">A</th>
              <th scope="col">Nota</th>
            </tr>
          </thead>
          <tbody>
            {[...recent].reverse().map((round) => (
              <tr key={round.roundId}>
                <td>{shortRoundDate(round.scheduledAt)}</td>
                <td>{round.scoreLabel}</td>
                <td>{outcomeShort[round.outcome]}</td>
                <td>{round.goals}</td>
                <td>{round.assists}</td>
                <td>{round.average !== null ? formatRating(round.average) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}

const chartWidth = 320
const chartHeight = 150
const padLeft = 26
const padRight = 12
const padTop = 14
const padBottom = 24

function xFor(index: number, count: number) {
  const inner = chartWidth - padLeft - padRight

  if (count <= 1) {
    return padLeft + inner / 2
  }

  return padLeft + (inner * index) / (count - 1)
}

function RatingChart({ rounds }: { rounds: PlayerRoundHistory[] }) {
  const [active, setActive] = useState<number | null>(null)

  if (rounds.length === 0) {
    return (
      <div className="evolution-chart">
        <h3>Nota da galera</h3>
        <p className="profile-placeholder">
          As notas aparecem quando a rodada fecha com pelo menos 3 avaliações.
        </p>
      </div>
    )
  }

  const values = rounds.map((round) => round.average ?? 0)
  const low = Math.max(0, Math.floor(Math.min(...values)) - 1)
  const high = Math.min(10, Math.ceil(Math.max(...values)) + 1)
  const span = Math.max(1, high - low)
  const innerHeight = chartHeight - padTop - padBottom
  const yFor = (value: number) => padTop + innerHeight * (1 - (value - low) / span)
  const ticks = [low, low + span / 2, high]
  const points = rounds.map((round, index) => ({
    x: xFor(index, rounds.length),
    y: yFor(round.average ?? 0),
    round,
  }))
  const path = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`)
    .join(' ')
  const shown = active ?? points.length - 1
  const activePoint = points[shown]

  return (
    <div className="evolution-chart">
      <div className="evolution-chart__head">
        <h3>Nota da galera</h3>
        <p className="evolution-readout" aria-live="polite">
          <strong>{formatRating(activePoint.round.average ?? 0)}</strong>
          <span>
            {shortRoundDate(activePoint.round.scheduledAt)} ·{' '}
            {outcomeLong[activePoint.round.outcome]}
          </span>
        </p>
      </div>
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        role="img"
        aria-label={`Notas por rodada: ${rounds
          .map((round) => `${shortRoundDate(round.scheduledAt)} ${formatRating(round.average ?? 0)}`)
          .join(', ')}`}
        onPointerLeave={() => setActive(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              className="evolution-grid"
              x1={padLeft}
              x2={chartWidth - padRight}
              y1={yFor(tick)}
              y2={yFor(tick)}
            />
            <text className="evolution-axis" x={padLeft - 6} y={yFor(tick) + 4} textAnchor="end">
              {Number.isInteger(tick) ? tick : tick.toFixed(1).replace('.', ',')}
            </text>
          </g>
        ))}
        <line
          className="evolution-crosshair"
          x1={activePoint.x}
          x2={activePoint.x}
          y1={padTop}
          y2={chartHeight - padBottom}
        />
        <path className="evolution-line" d={path} />
        {points.map((point, index) => (
          <g key={point.round.roundId}>
            <circle
              className={`evolution-dot ${index === shown ? 'is-active' : ''}`}
              cx={point.x}
              cy={point.y}
              r={index === shown ? 6 : 4.5}
            />
            <rect
              className="evolution-hit"
              x={point.x - 14}
              y={padTop}
              width={28}
              height={innerHeight}
              tabIndex={0}
              aria-label={`${shortRoundDate(point.round.scheduledAt)}: nota ${formatRating(point.round.average ?? 0)}`}
              onPointerEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onClick={() => setActive(index)}
            />
          </g>
        ))}
        <text className="evolution-axis" x={points[0].x} y={chartHeight - 6} textAnchor="middle">
          {shortRoundDate(points[0].round.scheduledAt)}
        </text>
        {points.length > 1 && (
          <text
            className="evolution-axis"
            x={points[points.length - 1].x}
            y={chartHeight - 6}
            textAnchor="middle"
          >
            {shortRoundDate(points[points.length - 1].round.scheduledAt)}
          </text>
        )}
      </svg>
    </div>
  )
}

function InvolvementChart({ rounds }: { rounds: PlayerRoundHistory[] }) {
  const [active, setActive] = useState<number | null>(null)
  const totals = rounds.map((round) => round.goals + round.assists)
  const top = niceMax(Math.max(0, ...totals))
  const innerHeight = chartHeight - padTop - padBottom
  const inner = chartWidth - padLeft - padRight
  const slot = inner / rounds.length
  const barWidth = Math.min(22, slot - 4)
  const baseline = chartHeight - padBottom
  const shown = active ?? rounds.length - 1
  const activeRound = rounds[shown]

  return (
    <div className="evolution-chart">
      <div className="evolution-chart__head">
        <h3>Participação em gols</h3>
        <p className="evolution-readout" aria-live="polite">
          <strong>{activeRound.goals + activeRound.assists}</strong>
          <span>
            {activeRound.goals} G · {activeRound.assists} A ·{' '}
            {shortRoundDate(activeRound.scheduledAt)}
          </span>
        </p>
      </div>
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        role="img"
        aria-label={`Gols mais assistências por rodada: ${rounds
          .map((round) => `${shortRoundDate(round.scheduledAt)} ${round.goals + round.assists}`)
          .join(', ')}`}
        onPointerLeave={() => setActive(null)}
      >
        {[0, top / 2, top].map((tick) => (
          <g key={tick}>
            <line
              className="evolution-grid"
              x1={padLeft}
              x2={chartWidth - padRight}
              y1={baseline - (innerHeight * tick) / top}
              y2={baseline - (innerHeight * tick) / top}
            />
            <text
              className="evolution-axis"
              x={padLeft - 6}
              y={baseline - (innerHeight * tick) / top + 4}
              textAnchor="end"
            >
              {Number.isInteger(tick) ? tick : ''}
            </text>
          </g>
        ))}
        {rounds.map((round, index) => {
          const total = round.goals + round.assists
          const barHeight = (innerHeight * total) / top
          const x = padLeft + slot * index + (slot - barWidth) / 2
          const radius = Math.min(4, barHeight / 2)

          return (
            <g key={round.roundId}>
              {total > 0 && (
                <path
                  className={`evolution-bar ${index === shown ? 'is-active' : ''}`}
                  d={`M${x},${baseline} V${baseline - barHeight + radius} Q${x},${baseline - barHeight} ${x + radius},${baseline - barHeight} H${x + barWidth - radius} Q${x + barWidth},${baseline - barHeight} ${x + barWidth},${baseline - barHeight + radius} V${baseline} Z`}
                />
              )}
              <rect
                className="evolution-hit"
                x={padLeft + slot * index}
                y={padTop}
                width={slot}
                height={innerHeight}
                tabIndex={0}
                aria-label={`${shortRoundDate(round.scheduledAt)}: ${round.goals} gols e ${round.assists} assistências`}
                onPointerEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onClick={() => setActive(index)}
              />
            </g>
          )
        })}
        <text
          className="evolution-axis"
          x={padLeft + slot / 2}
          y={chartHeight - 6}
          textAnchor="middle"
        >
          {shortRoundDate(rounds[0].scheduledAt)}
        </text>
        {rounds.length > 1 && (
          <text
            className="evolution-axis"
            x={padLeft + slot * (rounds.length - 0.5)}
            y={chartHeight - 6}
            textAnchor="middle"
          >
            {shortRoundDate(rounds[rounds.length - 1].scheduledAt)}
          </text>
        )}
      </svg>
    </div>
  )
}
