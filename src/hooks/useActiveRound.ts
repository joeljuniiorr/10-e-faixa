import { useCallback, useEffect, useState } from 'react'
import type { Round } from '../data/round'
import { supabase } from '../lib/supabase'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
import type { AppNoticeKind } from './useAppNotice'

/**
 * Rodada em andamento do grupo (a próxima ainda com prazo de notas
 * aberto). Garante no banco que a rodada da semana existe antes de ler.
 * Mudar `version` busca de novo (depois de remarcar, encerrar etc.).
 */
export function useActiveRound(
  groupId: string | null,
  version: number,
  onNotice: (kind: AppNoticeKind, message: string) => void,
) {
  const [round, setRound] = useState<Round | null>(null)

  useEffect(() => {
    let ignoreResult = false

    async function loadActiveRound() {
      setRound(null)

      if (!groupId) {
        return
      }

      const { error: ensureRoundError } = await supabase.rpc('ensure_group_active_round', {
        target_group_id: groupId,
      })

      if (ignoreResult) {
        return
      }

      if (ensureRoundError) {
        console.error('Erro ao garantir rodada ativa do grupo:', ensureRoundError)
      }

      const { data, error } = await supabase
        .from('rounds')
        .select(`
          id,
          group_id,
          scheduled_at,
          ends_at,
          confirmation_opens_at,
          confirmation_closes_at,
          results_open_at,
          evaluation_closes_at,
          evaluation_closed_at,
          status
        `)
        .eq('group_id', groupId)
        .gte('evaluation_closes_at', new Date().toISOString())
        .eq('status', 'scheduled')
        .order('scheduled_at', { ascending: true })
        .limit(1)
        .maybeSingle()

      if (ignoreResult) {
        return
      }

      if (error) {
        console.error('Erro ao carregar rodada:', error)
        onNotice('error', supabaseErrorMessage('carregar a rodada', error))
        return
      }

      if (!data) {
        return
      }

      setRound({
        id: data.id,
        groupId: data.group_id,
        scheduledAt: data.scheduled_at,
        endsAt: data.ends_at,
        confirmationOpensAt: data.confirmation_opens_at,
        confirmationClosesAt: data.confirmation_closes_at,
        resultsOpenAt: data.results_open_at,
        evaluationClosesAt: data.evaluation_closes_at,
        evaluationClosedAt: data.evaluation_closed_at,
        status: data.status,
      })
    }

    void loadActiveRound()

    return () => {
      ignoreResult = true
    }
  }, [groupId, onNotice, version])

  const markEvaluationClosed = useCallback((roundId: string, closedAt: string) => {
    setRound((current) =>
      current && current.id === roundId ? { ...current, evaluationClosedAt: closedAt } : current,
    )
  }, [])

  return { round, markEvaluationClosed }
}
