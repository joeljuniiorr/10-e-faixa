import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
import type { GuestActionResult } from './useRoundGuests'

export type ClosedRound = {
  id: string
  scheduledAt: string
  evaluationClosesAt: string
}

function friendlyError(
  action: string,
  error: { code?: string | null; message?: string | null },
): string {
  if (error.code && ['22023', 'P0002', '42501'].includes(error.code) && error.message) {
    return error.message
  }

  return supabaseErrorMessage(action, error)
}

/**
 * Encerrar e reabrir a rodada (só admin). `lastClosed` é a rodada
 * encerrada mais recente que ainda pode ser reaberta (prazo das notas
 * não passou). `onChanged` recarrega a rodada ativa.
 */
export function useRoundClosing(
  groupId: string | null,
  isAdmin: boolean,
  version: number,
  onChanged: () => void,
) {
  const key = groupId && isAdmin ? `${groupId}:${version}` : null
  const [state, setState] = useState<{ key: string | null; lastClosed: ClosedRound | null }>({
    key: null,
    lastClosed: null,
  })

  useEffect(() => {
    if (!groupId || !isAdmin) {
      return
    }

    let ignoreResult = false
    const requestKey = `${groupId}:${version}`

    supabase
      .from('rounds')
      .select('id, scheduled_at, evaluation_closes_at')
      .eq('group_id', groupId)
      .eq('status', 'finalized')
      .gte('evaluation_closes_at', new Date().toISOString())
      .order('scheduled_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (ignoreResult) {
          return
        }

        if (error) {
          console.error('Erro ao carregar a última rodada encerrada:', error)
        }

        const row = error ? null : (data as { id: string; scheduled_at: string; evaluation_closes_at: string } | null)
        setState({
          key: requestKey,
          lastClosed: row
            ? { id: row.id, scheduledAt: row.scheduled_at, evaluationClosesAt: row.evaluation_closes_at }
            : null,
        })
      })

    return () => {
      ignoreResult = true
    }
  }, [groupId, isAdmin, version])

  const finalizeRound = useCallback(
    async (roundId: string): Promise<GuestActionResult> => {
      const { error } = await supabase.rpc('admin_finalize_round', { target_round_id: roundId })

      if (error) {
        console.error('Erro ao encerrar a rodada:', error)
        return { ok: false, message: friendlyError('encerrar a rodada', error) }
      }

      onChanged()
      return { ok: true }
    },
    [onChanged],
  )

  const reopenRound = useCallback(
    async (roundId: string): Promise<GuestActionResult> => {
      const { error } = await supabase.rpc('admin_reopen_round', { target_round_id: roundId })

      if (error) {
        console.error('Erro ao reabrir a rodada:', error)
        return { ok: false, message: friendlyError('reabrir a rodada', error) }
      }

      onChanged()
      return { ok: true }
    },
    [onChanged],
  )

  return {
    lastClosed: state.key === key ? state.lastClosed : null,
    finalizeRound,
    reopenRound,
  }
}
