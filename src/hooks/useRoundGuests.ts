import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  defaultMaxPlayers,
  normalizeGuests,
  type GuestRow,
  type RoundGuest,
} from '../utils/roundGuests'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'

export type GuestActionResult = { ok: true } | { ok: false; message: string }

type GuestsState = {
  key: string | null
  guests: RoundGuest[]
  maxPlayers: number
  guestFeeCents: number
  pixKey: string | null
}

/** Erros das nossas funções já vêm em português, prontos para mostrar. */
function friendlyError(
  action: string,
  error: { code?: string | null; message?: string | null },
): string {
  if (error.code && ['22023', 'P0002', '42501'].includes(error.code) && error.message) {
    return error.message
  }

  return supabaseErrorMessage(action, error)
}

/** Avulsos da rodada e vagas do grupo. */
export function useRoundGuests(roundId: string | null, groupId: string | null) {
  const key = roundId && groupId ? `${groupId}:${roundId}` : null
  const [state, setState] = useState<GuestsState>({
    key: null,
    guests: [],
    maxPlayers: defaultMaxPlayers,
    guestFeeCents: 0,
    pixKey: null,
  })
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!roundId || !groupId) {
      return
    }

    let ignoreResult = false
    const requestKey = `${groupId}:${roundId}`

    async function load(round: string, group: string) {
      const [guestsResponse, groupResponse, financeResponse] = await Promise.all([
        supabase
          .from('round_guests')
          .select('player_id, added_by, created_at, paid_entry_id, players!round_guests_player_id_fkey(name)')
          .eq('round_id', round)
          .overrideTypes<GuestRow[], { merge: false }>(),
        supabase.from('groups').select('max_players').eq('id', group).maybeSingle(),
        supabase
          .from('group_finance_settings')
          .select('guest_fee_cents, pix_key')
          .eq('group_id', group)
          .maybeSingle(),
      ])

      if (ignoreResult) {
        return
      }

      if (guestsResponse.error) {
        // Antes da atualização do banco a tabela não existe: segue sem avulsos.
        console.error('Erro ao carregar avulsos:', guestsResponse.error)
      }

      const maxPlayers = Number(
        (groupResponse.data as { max_players?: unknown } | null)?.max_players,
      )

      if (financeResponse.error) {
        console.error('Erro ao carregar o valor do avulso:', financeResponse.error)
      }

      const finance = financeResponse.error
        ? null
        : (financeResponse.data as { guest_fee_cents?: unknown; pix_key?: unknown } | null)
      const guestFeeCents = Number(finance?.guest_fee_cents ?? 0)

      setState({
        key: requestKey,
        guestFeeCents: Number.isInteger(guestFeeCents) && guestFeeCents > 0 ? guestFeeCents : 0,
        pixKey: typeof finance?.pix_key === 'string' && finance.pix_key ? finance.pix_key : null,
        guests: guestsResponse.error ? [] : normalizeGuests(guestsResponse.data ?? []),
        maxPlayers:
          Number.isInteger(maxPlayers) && maxPlayers >= 6 ? maxPlayers : defaultMaxPlayers,
      })
    }

    void load(roundId, groupId)

    return () => {
      ignoreResult = true
    }
  }, [roundId, groupId, version])

  const reload = useCallback(() => setVersion((value) => value + 1), [])

  const addGuest = useCallback(
    async (name: string): Promise<GuestActionResult> => {
      if (!roundId) {
        return { ok: false, message: 'Ainda não há rodada aberta.' }
      }

      const { error } = await supabase.rpc('add_round_guest', {
        target_round_id: roundId,
        guest_name: name,
      })

      if (error) {
        console.error('Erro ao adicionar avulso:', error)
        return { ok: false, message: friendlyError('colocar o avulso', error) }
      }

      reload()
      return { ok: true }
    },
    [roundId, reload],
  )

  const removeGuest = useCallback(
    async (playerId: string): Promise<GuestActionResult> => {
      if (!roundId) {
        return { ok: false, message: 'Ainda não há rodada aberta.' }
      }

      const { error } = await supabase.rpc('remove_round_guest', {
        target_round_id: roundId,
        target_player_id: playerId,
      })

      if (error) {
        console.error('Erro ao tirar avulso:', error)
        return { ok: false, message: friendlyError('tirar o avulso', error) }
      }

      reload()
      return { ok: true }
    },
    [roundId, reload],
  )

  const setMaxPlayers = useCallback(
    async (value: number): Promise<GuestActionResult> => {
      if (!groupId) {
        return { ok: false, message: 'Grupo não encontrado.' }
      }

      const { error } = await supabase.rpc('admin_set_max_players', {
        target_group_id: groupId,
        new_max_players: value,
      })

      if (error) {
        console.error('Erro ao salvar vagas:', error)
        return { ok: false, message: friendlyError('salvar as vagas', error) }
      }

      reload()
      return { ok: true }
    },
    [groupId, reload],
  )

  const setGuestPaid = useCallback(
    async (playerId: string, paid: boolean): Promise<GuestActionResult> => {
      if (!roundId) {
        return { ok: false, message: 'Ainda não há rodada aberta.' }
      }

      const { error } = await supabase.rpc('admin_set_guest_paid', {
        target_round_id: roundId,
        target_player_id: playerId,
        is_paid: paid,
      })

      if (error) {
        console.error('Erro ao marcar pagamento do avulso:', error)
        return { ok: false, message: friendlyError('marcar o pagamento do avulso', error) }
      }

      reload()
      return { ok: true }
    },
    [roundId, reload],
  )

  const current =
    state.key === key
      ? state
      : { guests: [], maxPlayers: defaultMaxPlayers, guestFeeCents: 0, pixKey: null }

  return {
    guests: current.guests,
    maxPlayers: current.maxPlayers,
    guestFeeCents: current.guestFeeCents,
    pixKey: current.pixKey,
    addGuest,
    setGuestPaid,
    removeGuest,
    setMaxPlayers,
  }
}
