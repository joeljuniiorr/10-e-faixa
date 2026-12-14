import { useCallback, useEffect, useState } from 'react'
import type { RoundResult } from '../data/round'
import { supabase } from '../lib/supabase'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
import type { AppNoticeKind } from './useAppNotice'

type RoundResultRow = {
  blue_score: number
  black_score: number
}

type ResultState = {
  roundId: string | null
  result: RoundResult | null
}

/** Placar da rodada: leitura e gravação (a gravação é só do admin). */
export function useRoundResult(
  roundId: string | null,
  onNotice: (kind: AppNoticeKind, message: string) => void,
) {
  const [state, setState] = useState<ResultState>({ roundId: null, result: null })

  useEffect(() => {
    let ignoreResult = false

    async function loadResult() {
      if (!roundId) {
        return
      }

      const { data, error } = await supabase
        .from('round_results')
        .select('blue_score, black_score')
        .eq('round_id', roundId)
        .maybeSingle()
        .overrideTypes<RoundResultRow | null, { merge: false }>()

      if (ignoreResult) {
        return
      }

      if (error) {
        console.error('Erro ao carregar resultado da rodada:', error)
        onNotice('error', supabaseErrorMessage('carregar o placar', error))
        return
      }

      setState({
        roundId,
        result: data ? { blueScore: data.blue_score, blackScore: data.black_score } : null,
      })
    }

    void loadResult()

    return () => {
      ignoreResult = true
    }
  }, [roundId, onNotice])

  /** Placar que outra tela já gravou (ex.: fim do jogo ao vivo). */
  const setResult = useCallback(
    (result: RoundResult | null) => {
      setState({ roundId, result })
    },
    [roundId],
  )

  const saveResult = useCallback(
    async (blueScore: number, blackScore: number, updatedBy: string) => {
      if (!roundId) {
        return
      }

      const { error } = await supabase.from('round_results').upsert(
        {
          round_id: roundId,
          blue_score: blueScore,
          black_score: blackScore,
          updated_by: updatedBy,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'round_id' },
      )

      if (error) {
        console.error('Erro ao salvar resultado da rodada:', error)
        onNotice('error', supabaseErrorMessage('salvar o placar', error))
        return
      }

      setState((current) =>
        current.roundId === roundId || current.roundId === null
          ? { roundId, result: { blueScore, blackScore } }
          : current,
      )
      onNotice('success', 'Placar salvo.')
    },
    [roundId, onNotice],
  )

  const result = state.roundId === roundId ? state.result : null

  return { result, setResult, saveResult }
}
