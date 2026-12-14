import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  defaultTimeZone,
  normalizeScheduleRounds,
  type ScheduleRound,
  type ScheduleRoundRow,
  type WeeklySchedule,
} from '../utils/roundSchedule'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
import type { GuestActionResult } from './useRoundGuests'

export type ScheduleActionResult = GuestActionResult

type ScheduleState = {
  key: string | null
  schedule: WeeklySchedule | null
  rounds: ScheduleRound[]
}

type GroupScheduleRow = {
  weekly_game_day: number
  weekly_game_time: string
  duration_minutes: number
  timezone: string | null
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
 * Agenda do grupo: dia e horário semanal e as rodadas da janela atual
 * (inclusive canceladas e remarcadas). `version` muda quando a rodada
 * ativa é recarregada; `onRoundChanged` pede esse recarregamento.
 */
export function useRoundSchedule(
  groupId: string | null,
  version: number,
  onRoundChanged: () => void,
) {
  const key = groupId ? `${groupId}:${version}` : null
  const [state, setState] = useState<ScheduleState>({ key: null, schedule: null, rounds: [] })

  useEffect(() => {
    if (!groupId) {
      return
    }

    let ignoreResult = false
    const requestKey = `${groupId}:${version}`

    async function load(group: string) {
      const now = new Date().toISOString()
      const [groupResponse, roundsResponse] = await Promise.all([
        supabase
          .from('groups')
          .select('weekly_game_day, weekly_game_time, duration_minutes, timezone')
          .eq('id', group)
          .maybeSingle(),
        supabase
          .from('rounds')
          .select('id, scheduled_at, ends_at, status, cancel_reason, original_scheduled_at')
          .eq('group_id', group)
          .gte('evaluation_closes_at', now)
          .order('scheduled_at', { ascending: true })
          .limit(10)
          .overrideTypes<ScheduleRoundRow[], { merge: false }>(),
      ])

      if (ignoreResult) {
        return
      }

      if (groupResponse.error) {
        console.error('Erro ao carregar a agenda do grupo:', groupResponse.error)
      }

      if (roundsResponse.error) {
        // Antes da atualização do banco as colunas novas não existem.
        console.error('Erro ao carregar as rodadas da agenda:', roundsResponse.error)
      }

      const row = groupResponse.data as GroupScheduleRow | null

      setState({
        key: requestKey,
        schedule: row
          ? {
              weekday: Number(row.weekly_game_day) || 1,
              time: String(row.weekly_game_time ?? '20:00'),
              durationMinutes: Number(row.duration_minutes) || 60,
              timeZone: row.timezone || defaultTimeZone,
            }
          : null,
        rounds: roundsResponse.error ? [] : normalizeScheduleRounds(roundsResponse.data ?? []),
      })
    }

    void load(groupId)

    return () => {
      ignoreResult = true
    }
  }, [groupId, version])

  const current = state.key === key ? state : { key, schedule: null, rounds: [] }

  const run = useCallback(
    async (
      action: string,
      call: () => PromiseLike<{ error: { code?: string | null; message?: string | null } | null }>,
    ): Promise<ScheduleActionResult> => {
      const { error } = await call()

      if (error) {
        console.error(`Erro ao ${action}:`, error)
        return { ok: false, message: friendlyError(action, error) }
      }

      onRoundChanged()
      return { ok: true }
    },
    [onRoundChanged],
  )

  const saveSchedule = useCallback(
    (weekday: number, time: string, durationMinutes: number) => {
      if (!groupId) {
        return Promise.resolve<ScheduleActionResult>({ ok: false, message: 'Grupo não encontrado.' })
      }

      return run('salvar o dia do jogo', () =>
        supabase.rpc('admin_update_game_schedule', {
          target_group_id: groupId,
          game_weekday: weekday,
          game_time: time,
          game_duration_minutes: durationMinutes,
        }),
      )
    },
    [groupId, run],
  )

  const rescheduleRound = useCallback(
    (roundId: string, newScheduledAt: string) =>
      run('remarcar o jogo', () =>
        supabase.rpc('admin_reschedule_round', {
          target_round_id: roundId,
          new_scheduled_at: newScheduledAt,
        }),
      ),
    [run],
  )

  const cancelRound = useCallback(
    (roundId: string, reason: string) =>
      run('cancelar o jogo', () =>
        supabase.rpc('admin_cancel_round', { target_round_id: roundId, reason }),
      ),
    [run],
  )

  const restoreRound = useCallback(
    (roundId: string) =>
      run('desfazer o cancelamento', () =>
        supabase.rpc('admin_restore_round', { target_round_id: roundId }),
      ),
    [run],
  )

  return {
    schedule: current.schedule,
    rounds: current.rounds,
    saveSchedule,
    rescheduleRound,
    cancelRound,
    restoreRound,
  }
}
