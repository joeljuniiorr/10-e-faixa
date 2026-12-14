import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  readCachedLook,
  sanitizeLook,
  seededLook,
  writeCachedLook,
  type AvatarLook,
} from '../utils/avatarLook'

export type SaveLookResult = 'saved' | 'local' | 'error'

type LookState = { key: string | null; look: AvatarLook | null }

/**
 * Visual do boneco de um jogador: abre na hora com a cópia do aparelho
 * (ou um visual inicial só dele) e depois confirma com o banco.
 */
export function usePlayerLook(playerId: string | null) {
  const [state, setState] = useState<LookState>({ key: null, look: null })

  useEffect(() => {
    if (!playerId) {
      return
    }

    let ignoreResult = false

    async function loadLook(id: string) {
      const { data, error } = await supabase
        .from('players')
        .select('avatar_look')
        .eq('id', id)
        .maybeSingle()

      if (ignoreResult || error || !data) {
        // Sem a coluna ainda (ou sem rede): fica com o que já está na tela.
        return
      }

      const raw = (data as { avatar_look?: unknown }).avatar_look

      if (raw) {
        const look = sanitizeLook(raw)
        writeCachedLook(id, look)
        setState({ key: id, look })
      }
    }

    void loadLook(playerId)

    return () => {
      ignoreResult = true
    }
  }, [playerId])

  const look = useMemo(() => {
    if (playerId === null) {
      return null
    }

    if (state.key === playerId && state.look) {
      return state.look
    }

    return readCachedLook(playerId) ?? seededLook(playerId)
  }, [playerId, state])

  const save = useCallback(
    async (next: AvatarLook): Promise<SaveLookResult> => {
      if (!playerId) {
        return 'error'
      }

      writeCachedLook(playerId, next)
      setState({ key: playerId, look: next })

      const { error } = await supabase.rpc('update_my_avatar_look', {
        new_look: next,
      })

      if (!error) {
        return 'saved'
      }

      console.error('Erro ao salvar o visual do boneco:', error)

      // Banco ainda sem a função: fica salvo só neste aparelho por enquanto.
      return error.code === 'PGRST202' || error.code === '42883' ? 'local' : 'error'
    },
    [playerId],
  )

  return { look, save }
}
