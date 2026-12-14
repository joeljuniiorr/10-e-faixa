import type { RoundPlayerAssignment } from '../data/round'
import { supabase } from './supabase'

type RoundAssignmentRow = {
  player_id: string
  team: RoundPlayerAssignment['team']
  position: RoundPlayerAssignment['position']
}

/**
 * Formação da rodada anterior do grupo, para servir de ponto de partida
 * quando uma rodada nova ainda não tem times. Falhas viram lista vazia.
 */
export async function loadPreviousRoundAssignments(
  groupId: string,
  beforeScheduledAt: string,
): Promise<RoundPlayerAssignment[]> {
  const { data: previousRound, error: roundError } = await supabase
    .from('rounds')
    .select('id')
    .eq('group_id', groupId)
    .lt('scheduled_at', beforeScheduledAt)
    .neq('status', 'cancelled')
    .order('scheduled_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (roundError || !previousRound) {
    if (roundError) {
      console.error('Erro ao buscar a rodada anterior:', roundError)
    }
    return []
  }

  const { data, error } = await supabase
    .from('round_assignments')
    .select('player_id, team, position')
    .eq('round_id', previousRound.id)
    .overrideTypes<RoundAssignmentRow[], { merge: false }>()

  if (error) {
    console.error('Erro ao buscar a formação da rodada anterior:', error)
    return []
  }

  return data.map((assignment) => ({
    playerId: assignment.player_id,
    team: assignment.team,
    position: assignment.position,
  }))
}
