import { useCallback, useEffect, useRef, useState } from 'react'
import type { ConfirmationStatus } from '../data/players'
import { supabase } from '../lib/supabase'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
import type { AppNoticeKind } from './useAppNotice'

type RoundConfirmationRow = {
  player_id: string
  status: 'inside' | 'outside'
}

export type AnsweredStatus = Exclude<ConfirmationStatus, 'pending'>

type ConfirmationState = {
  roundId: string | null
  byPlayerId: Map<string, AnsweredStatus>
}

const empty = new Map<string, AnsweredStatus>()

/**
 * Quem disse "dentro" ou "fora" na rodada. `version` busca de novo
 * (por exemplo, quando a lista de mensalistas muda).
 */
export function useRoundConfirmations(
  roundId: string | null,
  version: number,
  onNotice: (kind: AppNoticeKind, message: string) => void,
) {
  const [state, setState] = useState<ConfirmationState>({ roundId: null, byPlayerId: empty })
  const isSavingRef = useRef(false)

  useEffect(() => {
    let ignoreResult = false

    async function loadConfirmations() {
      if (!roundId) {
        return
      }

      const { data, error } = await supabase
        .from('round_confirmations')
        .select('player_id, status')
        .eq('round_id', roundId)
        .overrideTypes<RoundConfirmationRow[], { merge: false }>()

      if (ignoreResult) {
        return
      }

      if (error) {
        console.error('Erro ao carregar confirmações da rodada:', error)
        onNotice('error', supabaseErrorMessage('carregar as confirmações', error))
        return
      }

      setState({
        roundId,
        byPlayerId: new Map(data.map((row) => [row.player_id, row.status])),
      })
    }

    void loadConfirmations()

    return () => {
      ignoreResult = true
    }
  }, [roundId, version, onNotice])

  const confirm = useCallback(
    async (playerId: string, status: AnsweredStatus) => {
      if (!roundId || isSavingRef.current) {
        return
      }

      isSavingRef.current = true

      const { error } = await supabase.from('round_confirmations').upsert(
        {
          round_id: roundId,
          player_id: playerId,
          status,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'round_id,player_id' },
      )

      isSavingRef.current = false

      if (error) {
        console.error('Erro ao salvar confirmação da rodada:', error)
        onNotice('error', supabaseErrorMessage('salvar sua presença', error))
        return
      }

      setState((current) => {
        const next = new Map(current.roundId === roundId ? current.byPlayerId : empty)
        next.set(playerId, status)
        return { roundId, byPlayerId: next }
      })
    },
    [roundId, onNotice],
  )

  // Presença de outra rodada não vale para a atual.
  const byPlayerId = state.roundId === roundId ? state.byPlayerId : empty

  return { byPlayerId, confirm }
}
