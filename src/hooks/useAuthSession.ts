import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import type {
  AuthenticatedGroupMembership,
  AuthenticatedPlayer,
} from '../types/auth'

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

/**
 * Sessão de quem está usando o app: status do login, o jogador da conta
 * e os grupos em que ele joga. O primeiro grupo ativo é o grupo do app.
 */
export function useAuthSession() {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [player, setPlayer] = useState<AuthenticatedPlayer | null>(null)
  const [memberships, setMemberships] = useState<AuthenticatedGroupMembership[]>([])

  useEffect(() => {
    let ignoreResult = false

    async function restoreSession() {
      const { data: sessionData } = await supabase.auth.getSession()
      const user = sessionData.session?.user

      if (ignoreResult) {
        return
      }

      if (!user) {
        setStatus('anonymous')
        return
      }

      setStatus('authenticated')

      const { data: loadedPlayer, error: playerError } = await supabase
        .from('players')
        .select('id, name, nickname, avatar_url')
        .eq('auth_user_id', user.id)
        .maybeSingle()

      if (ignoreResult || playerError || !loadedPlayer) {
        return
      }

      setPlayer(loadedPlayer)

      const { data: loadedMemberships, error: membershipsError } = await supabase
        .from('group_members')
        .select(`
          role,
          active,
          groups (
            id,
            name
          )
        `)
        .eq('player_id', loadedPlayer.id)
        .eq('active', true)
        .overrideTypes<AuthenticatedGroupMembership[], { merge: false }>()

      if (ignoreResult || membershipsError || !loadedMemberships) {
        return
      }

      setMemberships(loadedMemberships)
    }

    void restoreSession()

    return () => {
      ignoreResult = true
    }
  }, [])

  const signOut = useCallback(() => {
    setPlayer(null)
    setMemberships([])
    setStatus('anonymous')
  }, [])

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') {
        setStatus('authenticated')
      }

      if (event === 'SIGNED_OUT') {
        signOut()
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [signOut])

  const signIn = useCallback(
    (nextPlayer: AuthenticatedPlayer, nextMemberships: AuthenticatedGroupMembership[]) => {
      setPlayer(nextPlayer)
      setMemberships(nextMemberships)
      setStatus('authenticated')
    },
    [],
  )

  const updatePlayer = useCallback((patch: Partial<AuthenticatedPlayer>) => {
    setPlayer((current) => (current ? { ...current, ...patch } : current))
  }, [])

  const activeGroup = useMemo(
    () => memberships.find((membership) => membership.active && membership.groups)?.groups ?? null,
    [memberships],
  )

  return { status, player, memberships, activeGroup, signIn, signOut, updatePlayer }
}
