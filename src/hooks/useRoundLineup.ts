import { useCallback, useEffect, useRef, useState } from 'react'
import type { Player } from '../data/players'
import { createInitialRoundAssignments, type RoundPlayerAssignment } from '../data/round'
import { loadPreviousRoundAssignments } from '../lib/previousRound'
import { supabase } from '../lib/supabase'
import { lineupFromPreviousRound } from '../utils/lineupDraft'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
import type { AppNoticeKind } from './useAppNotice'

type RoundAssignmentRow = {
  player_id: string
  team: RoundPlayerAssignment['team']
  position: RoundPlayerAssignment['position']
}

type LineupState = {
  roundId: string | null
  assignments: RoundPlayerAssignment[]
}

function fromRows(rows: RoundAssignmentRow[]): RoundPlayerAssignment[] {
  return rows.map((row) => ({ playerId: row.player_id, team: row.team, position: row.position }))
}

function toRows(roundId: string, assignments: RoundPlayerAssignment[], updatedAt: string) {
  return assignments.map((assignment) => ({
    round_id: roundId,
    player_id: assignment.playerId,
    team: assignment.team,
    position: assignment.position,
    updated_at: updatedAt,
  }))
}

type LineupOptions = {
  groupId: string | null
  roundId: string | null
  roundScheduledAt: string | null
  members: Player[]
  isAdmin: boolean
  onNotice: (kind: AppNoticeKind, message: string) => void
}

/**
 * Times da rodada (Azul/Preto e posição de cada um).
 *
 * Rodada sem times salvos repete a formação da rodada anterior (ou a
 * lista fixa, se for a primeira). Quando quem abre é admin, essa
 * formação já fica gravada no banco, uma vez por rodada.
 */
export function useRoundLineup({
  groupId,
  roundId,
  roundScheduledAt,
  members,
  isAdmin,
  onNotice,
}: LineupOptions) {
  const [state, setState] = useState<LineupState>({ roundId: null, assignments: [] })
  const materializedRoundsRef = useRef<Set<string>>(new Set())
  const currentRoundRef = useRef<string | null>(roundId)

  useEffect(() => {
    currentRoundRef.current = roundId

    if (!groupId) {
      materializedRoundsRef.current.clear()
    }
  }, [groupId, roundId])

  useEffect(() => {
    let ignoreResult = false

    async function loadAssignments() {
      if (!roundId || members.length === 0) {
        return
      }

      const { data, error } = await supabase
        .from('round_assignments')
        .select('player_id, team, position')
        .eq('round_id', roundId)
        .overrideTypes<RoundAssignmentRow[], { merge: false }>()

      if (ignoreResult) {
        return
      }

      if (error) {
        console.error('Erro ao carregar formação da rodada:', error)
        onNotice('error', supabaseErrorMessage('carregar a formação dos times', error))
        return
      }

      if (data.length > 0) {
        setState({ roundId, assignments: fromRows(data) })
        return
      }

      const previousAssignments =
        groupId && roundScheduledAt
          ? await loadPreviousRoundAssignments(groupId, roundScheduledAt)
          : []

      if (ignoreResult) {
        return
      }

      const repeated = lineupFromPreviousRound(previousAssignments, members)
      const initial = repeated.length > 0 ? repeated : createInitialRoundAssignments(members)

      setState({ roundId, assignments: initial })

      if (!isAdmin || initial.length === 0 || materializedRoundsRef.current.has(roundId)) {
        return
      }

      materializedRoundsRef.current.add(roundId)

      const { error: materializationError } = await supabase
        .from('round_assignments')
        .upsert(toRows(roundId, initial, new Date().toISOString()), {
          onConflict: 'round_id,player_id',
          ignoreDuplicates: true,
        })

      if (materializationError) {
        console.error('Erro ao materializar formação inicial da rodada:', materializationError)
        return
      }

      if (ignoreResult) {
        return
      }

      // Outro admin pode ter gravado antes: vale o que ficou no banco.
      const { data: persisted, error: persistedError } = await supabase
        .from('round_assignments')
        .select('player_id, team, position')
        .eq('round_id', roundId)
        .overrideTypes<RoundAssignmentRow[], { merge: false }>()

      if (ignoreResult) {
        return
      }

      if (persistedError) {
        console.error('Erro ao confirmar materialização da formação da rodada:', persistedError)
        return
      }

      if (persisted.length === 0) {
        console.error('A materialização da formação da rodada não retornou registros persistidos.')
        return
      }

      if (currentRoundRef.current !== roundId) {
        return
      }

      setState({ roundId, assignments: fromRows(persisted) })
    }

    void loadAssignments()

    return () => {
      ignoreResult = true
    }
  }, [groupId, roundId, roundScheduledAt, members, isAdmin, onNotice])

  const assignments = state.roundId === roundId && roundId ? state.assignments : noAssignments

  /** Times que outra tela já gravou (Montar times). */
  const setAssignments = useCallback(
    (next: RoundPlayerAssignment[]) => {
      setState({ roundId, assignments: next })
    },
    [roundId],
  )

  const swapPlayers = useCallback(
    async (firstPlayerId: string, secondPlayerId: string) => {
      if (!isAdmin || !roundId || firstPlayerId === secondPlayerId) {
        return
      }

      const next = assignments.map((assignment) => {
        if (assignment.playerId === firstPlayerId) {
          return { ...assignment, playerId: secondPlayerId }
        }

        if (assignment.playerId === secondPlayerId) {
          return { ...assignment, playerId: firstPlayerId }
        }

        return assignment
      })

      const { error } = await supabase
        .from('round_assignments')
        .upsert(toRows(roundId, next, new Date().toISOString()), {
          onConflict: 'round_id,player_id',
        })

      if (error) {
        console.error('Erro ao salvar formação da rodada:', error)
        onNotice('error', supabaseErrorMessage('trocar os jogadores de time', error))
        return
      }

      if (currentRoundRef.current !== roundId) {
        return
      }

      setState({ roundId, assignments: next })
    },
    [assignments, isAdmin, onNotice, roundId],
  )

  return { assignments, setAssignments, swapPlayers }
}

const noAssignments: RoundPlayerAssignment[] = []
