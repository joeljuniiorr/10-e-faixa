import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  normalizeHistory,
  type PlayerHistoryRow,
  type PlayerRoundHistory,
} from '../utils/playerEvolution'

export type PlayerHistoryState = {
  history: PlayerRoundHistory[] | null
  hasError: boolean
}

/** Histórico rodada a rodada do jogador no grupo (para card e evolução). */
export function usePlayerHistory(
  groupId: string | null,
  playerId: string | null,
): PlayerHistoryState {
  const [state, setState] = useState<PlayerHistoryState & { key: string | null }>({
    history: null,
    hasError: false,
    key: null,
  })
  const key = groupId && playerId ? `${groupId}:${playerId}` : null

  useEffect(() => {
    if (!groupId || !playerId) {
      return
    }

    let ignoreResult = false
    const requestKey = `${groupId}:${playerId}`

    async function loadHistory() {
      const { data, error } = await supabase.rpc('get_player_round_history', {
        target_group_id: groupId,
        target_player_id: playerId,
      })

      if (ignoreResult) {
        return
      }

      if (error) {
        console.error('Erro ao carregar o histórico do jogador:', error)
        setState({ history: null, hasError: true, key: requestKey })
        return
      }

      setState({
        history: normalizeHistory((data ?? []) as PlayerHistoryRow[]),
        hasError: false,
        key: requestKey,
      })
    }

    void loadHistory()

    return () => {
      ignoreResult = true
    }
  }, [groupId, playerId])

  // Trocou de jogador: não mostra o histórico do anterior.
  if (state.key !== key) {
    return { history: null, hasError: false }
  }

  return { history: state.history, hasError: state.hasError }
}
