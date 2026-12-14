import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
import {
  buildWall,
  toggleReaction,
  type PostRow,
  type ReactionEmoji,
  type ReactionRow,
  type WallPost,
} from '../utils/wall'

export type WallActionResult = { ok: true } | { ok: false; message: string }

const pollMs = 15000

function friendly(action: string, error: { code?: string | null; message?: string | null }) {
  if (error.code && ['22023', 'P0002', '42501'].includes(error.code) && error.message) {
    return error.message
  }

  return supabaseErrorMessage(action, error)
}

/** Recados do mural, com atualização a cada 15 s enquanto a tela está aberta. */
export function useWall(groupId: string | null, currentPlayerId: string | null) {
  const [posts, setPosts] = useState<WallPost[] | null>(null)
  const [hasError, setHasError] = useState(false)
  const [version, setVersion] = useState(0)
  const busyRef = useRef(false)

  useEffect(() => {
    if (!groupId) {
      return
    }

    let ignoreResult = false

    async function load(group: string) {
      if (busyRef.current) {
        return
      }

      const { data: postRows, error } = await supabase
        .from('group_posts')
        .select('id, author_id, body, pinned, created_at')
        .eq('group_id', group)
        .order('pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(60)
        .overrideTypes<PostRow[], { merge: false }>()

      if (ignoreResult) {
        return
      }

      if (error) {
        console.error('Erro ao carregar o mural:', error)
        setHasError(true)
        setPosts((current) => current ?? [])
        return
      }

      const ids = postRows.map((row) => row.id)
      let reactionRows: ReactionRow[] = []

      if (ids.length > 0) {
        const { data, error: reactionError } = await supabase
          .from('group_post_reactions')
          .select('post_id, player_id, emoji')
          .in('post_id', ids)
          .overrideTypes<ReactionRow[], { merge: false }>()

        if (reactionError) {
          console.error('Erro ao carregar reações:', reactionError)
        } else {
          reactionRows = data
        }
      }

      if (ignoreResult) {
        return
      }

      setHasError(false)
      setPosts(buildWall(postRows, reactionRows, currentPlayerId))
      // O builder do Supabase só envia quando alguém espera a resposta.
      const { error: readError } = await supabase.rpc('mark_group_wall_read', {
        target_group_id: group,
      })

      if (readError) {
        console.error('Erro ao marcar o mural como lido:', readError)
      }
    }

    void load(groupId)

    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void load(groupId)
      }
    }, pollMs)

    return () => {
      ignoreResult = true
      window.clearInterval(timer)
    }
  }, [groupId, currentPlayerId, version])

  const reload = useCallback(() => setVersion((value) => value + 1), [])

  const publish = useCallback(
    async (body: string): Promise<WallActionResult> => {
      if (!groupId) {
        return { ok: false, message: 'Grupo não encontrado.' }
      }

      const { error } = await supabase.rpc('create_group_post', {
        target_group_id: groupId,
        post_body: body,
      })

      if (error) {
        console.error('Erro ao publicar recado:', error)
        return { ok: false, message: friendly('publicar o recado', error) }
      }

      reload()
      return { ok: true }
    },
    [groupId, reload],
  )

  const remove = useCallback(
    async (postId: string): Promise<WallActionResult> => {
      const { error } = await supabase.rpc('delete_group_post', { target_post_id: postId })

      if (error) {
        console.error('Erro ao apagar recado:', error)
        return { ok: false, message: friendly('apagar o recado', error) }
      }

      setPosts((current) => current?.filter((post) => post.id !== postId) ?? current)
      return { ok: true }
    },
    [],
  )

  const pin = useCallback(
    async (postId: string, shouldPin: boolean): Promise<WallActionResult> => {
      const { error } = await supabase.rpc('admin_pin_group_post', {
        target_post_id: postId,
        should_pin: shouldPin,
      })

      if (error) {
        console.error('Erro ao fixar recado:', error)
        return { ok: false, message: friendly('fixar o recado', error) }
      }

      reload()
      return { ok: true }
    },
    [reload],
  )

  const react = useCallback(
    async (postId: string, emoji: ReactionEmoji): Promise<WallActionResult> => {
      busyRef.current = true
      setPosts(
        (current) =>
          current?.map((post) => (post.id === postId ? toggleReaction(post, emoji) : post)) ??
          current,
      )

      const { error } = await supabase.rpc('toggle_post_reaction', {
        target_post_id: postId,
        reaction: emoji,
      })
      busyRef.current = false

      if (error) {
        console.error('Erro ao reagir:', error)
        // Desfaz o que a tela mostrou.
        setPosts(
          (current) =>
            current?.map((post) => (post.id === postId ? toggleReaction(post, emoji) : post)) ??
            current,
        )
        return { ok: false, message: friendly('reagir ao recado', error) }
      }

      return { ok: true }
    },
    [],
  )

  return { posts, hasError, publish, remove, pin, react }
}

/** Quantos recados novos (de outras pessoas) desde a última leitura. */
export function useWallUnread(
  groupId: string | null,
  currentPlayerId: string | null,
  isOnWall: boolean,
) {
  const [state, setState] = useState<{ key: string | null; count: number }>({
    key: null,
    count: 0,
  })
  const key = groupId && currentPlayerId ? `${groupId}:${currentPlayerId}` : null

  useEffect(() => {
    if (!groupId || !currentPlayerId || isOnWall) {
      return
    }

    let ignoreResult = false
    const requestKey = `${groupId}:${currentPlayerId}`

    async function check(group: string, me: string) {
      const { data: read } = await supabase
        .from('group_wall_reads')
        .select('last_read_at')
        .eq('group_id', group)
        .eq('player_id', me)
        .maybeSingle()

      let query = supabase
        .from('group_posts')
        .select('id', { count: 'exact', head: true })
        .eq('group_id', group)
        .neq('author_id', me)

      const lastRead = (read as { last_read_at?: string } | null)?.last_read_at

      if (lastRead) {
        query = query.gt('created_at', lastRead)
      }

      const { count, error } = await query

      if (!ignoreResult && !error) {
        setState({ key: requestKey, count: count ?? 0 })
      }
    }

    void check(groupId, currentPlayerId)
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void check(groupId, currentPlayerId)
      }
    }, 60000)

    return () => {
      ignoreResult = true
      window.clearInterval(timer)
    }
  }, [groupId, currentPlayerId, isOnWall])

  if (isOnWall || state.key !== key) {
    return 0
  }

  return state.count
}
