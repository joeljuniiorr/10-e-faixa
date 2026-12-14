import { useCallback, useEffect, useState } from 'react'
import type { Player } from '../data/players'
import { supabase } from '../lib/supabase'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
import type { AppNoticeKind } from './useAppNotice'

type GroupRosterRow = {
  role: 'admin' | 'member'
  players: {
    id: string
    name: string
    nickname: string | null
    auth_user_id: string | null
    avatar_url: string | null
  } | null
}

/**
 * Mensalistas ativos do grupo (sem a presença da rodada, que vem de
 * useRoundConfirmations). `reload` busca de novo depois que o admin
 * mexe na lista; `patchMember` atualiza um jogador sem ir ao banco.
 */
export function useGroupRoster(
  groupId: string | null,
  viewerId: string | null,
  onNotice: (kind: AppNoticeKind, message: string) => void,
) {
  const [members, setMembers] = useState<Player[]>([])
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let ignoreResult = false

    async function loadMembers() {
      if (!groupId || !viewerId) {
        setMembers([])
        return
      }

      const { data, error } = await supabase
        .from('group_members')
        .select(`
          role,
          players (
            id,
            name,
            nickname,
            auth_user_id,
            avatar_url
          )
        `)
        .eq('group_id', groupId)
        .eq('active', true)
        .overrideTypes<GroupRosterRow[], { merge: false }>()

      if (ignoreResult) {
        return
      }

      if (error) {
        console.error('Erro ao carregar jogadores:', error)
        onNotice('error', supabaseErrorMessage('carregar os jogadores do grupo', error))
        return
      }

      setMembers(
        data.flatMap((membership) => {
          const player = membership.players

          if (!player) {
            return []
          }

          return [
            {
              id: player.id,
              name: player.nickname ?? player.name,
              role: membership.role,
              confirmation: 'pending' as const,
              hasAccount: player.auth_user_id !== null,
              avatarUrl: player.avatar_url,
            },
          ]
        }),
      )
    }

    void loadMembers()

    return () => {
      ignoreResult = true
    }
  }, [groupId, viewerId, onNotice, version])

  const reload = useCallback(() => setVersion((current) => current + 1), [])

  const patchMember = useCallback((playerId: string, patch: Partial<Player>) => {
    setMembers((current) =>
      current.map((player) => (player.id === playerId ? { ...player, ...patch } : player)),
    )
  }, [])

  return { members, reload, patchMember }
}
