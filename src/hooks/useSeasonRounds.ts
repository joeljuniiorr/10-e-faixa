import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { toCount } from '../utils/statsRanking'
import {
  zonedMonthKey,
  type SeasonRound,
  type SeasonRoundPlayer,
} from '../utils/rankingSeason'

export type DatedSeasonRound = SeasonRound & {
  roundId: string
  scheduledAt: string
  monthKey: string
}

type RoundRow = { id: string; scheduled_at: string }
type ResultRow = { round_id: string; blue_score: unknown; black_score: unknown }
type AssignmentRow = { round_id: string; player_id: string; team: string }
type StatsRow = {
  round_id: string
  player_id: string
  goals: unknown
  assists: unknown
  goalkeeper_saves: unknown
}

/** Rodadas por pedido: ~20 jogadores cada, longe do limite de 1000 linhas. */
const chunkSize = 25

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}

async function selectByRounds<Row>(
  table: 'round_results' | 'round_assignments' | 'round_player_stats',
  columns: string,
  roundIds: string[],
): Promise<Row[]> {
  const responses = await Promise.all(
    chunks(roundIds, chunkSize).map((ids) =>
      supabase.from(table).select(columns).in('round_id', ids),
    ),
  )

  const rows: Row[] = []
  for (const response of responses) {
    if (response.error) {
      throw response.error
    }
    rows.push(...((response.data ?? []) as Row[]))
  }
  return rows
}

async function loadSeasonRounds(groupId: string): Promise<DatedSeasonRound[]> {
  const { data: roundRows, error: roundsError } = await supabase
    .from('rounds')
    .select('id, scheduled_at')
    .eq('group_id', groupId)
    .neq('status', 'cancelled')
    .order('scheduled_at', { ascending: true })

  if (roundsError) {
    throw roundsError
  }

  const rounds = (roundRows ?? []) as RoundRow[]
  const results = await selectByRounds<ResultRow>(
    'round_results',
    'round_id, blue_score, black_score',
    rounds.map((round) => round.id),
  )

  const resultByRound = new Map(results.map((row) => [row.round_id, row]))
  const playedRounds = rounds.filter((round) => resultByRound.has(round.id))
  const playedIds = playedRounds.map((round) => round.id)

  if (playedIds.length === 0) {
    return []
  }

  const [assignments, stats] = await Promise.all([
    selectByRounds<AssignmentRow>(
      'round_assignments',
      'round_id, player_id, team',
      playedIds,
    ),
    selectByRounds<StatsRow>(
      'round_player_stats',
      'round_id, player_id, goals, assists, goalkeeper_saves',
      playedIds,
    ),
  ])

  const statsByKey = new Map(
    stats.map((row) => [`${row.round_id}:${row.player_id}`, row]),
  )

  return playedRounds.map((round) => {
    const result = resultByRound.get(round.id)
    const players: SeasonRoundPlayer[] = assignments
      .filter(
        (row) =>
          row.round_id === round.id &&
          (row.team === 'blue' || row.team === 'black'),
      )
      .map((row) => {
        const playerStats = statsByKey.get(`${round.id}:${row.player_id}`)
        return {
          playerId: row.player_id,
          team: row.team as 'blue' | 'black',
          goals: toCount(playerStats?.goals),
          assists: toCount(playerStats?.assists),
          goalkeeperSaves: toCount(playerStats?.goalkeeper_saves),
        }
      })

    return {
      roundId: round.id,
      scheduledAt: round.scheduled_at,
      monthKey: zonedMonthKey(round.scheduled_at),
      blueScore: toCount(result?.blue_score),
      blackScore: toCount(result?.black_score),
      players,
    }
  })
}

/**
 * Todas as rodadas com placar do grupo, com escalação e números de cada
 * jogador. Carrega uma vez; trocar de período (geral, ano, mês) é só filtro.
 */
export function useSeasonRounds(groupId: string | null) {
  const [state, setState] = useState<{
    groupId: string | null
    rounds: DatedSeasonRound[] | null
    error: string
  }>({ groupId: null, rounds: null, error: '' })

  useEffect(() => {
    if (!groupId) {
      return
    }

    let ignoreResult = false

    loadSeasonRounds(groupId).then(
      (rounds) => {
        if (!ignoreResult) {
          setState({ groupId, rounds, error: '' })
        }
      },
      (error: unknown) => {
        console.error('Erro ao carregar rankings:', error)
        if (!ignoreResult) {
          setState({
            groupId,
            rounds: null,
            error: 'Não foi possível carregar os rankings agora.',
          })
        }
      },
    )

    return () => {
      ignoreResult = true
    }
  }, [groupId])

  const isCurrent = state.groupId === groupId
  return {
    rounds: isCurrent ? state.rounds : null,
    error: isCurrent ? state.error : '',
  }
}
