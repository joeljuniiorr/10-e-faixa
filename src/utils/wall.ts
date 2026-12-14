/** Mural do grupo: recados, reações e ordem de exibição. */

export const reactionEmojis = ['👍', '⚽', '🔥', '😂', '🙏'] as const

export type ReactionEmoji = (typeof reactionEmojis)[number]

export type ReactionSummary = { count: number; mine: boolean }

export type WallPost = {
  id: string
  authorId: string | null
  body: string
  pinned: boolean
  createdAt: string
  reactions: Record<ReactionEmoji, ReactionSummary>
}

export type PostRow = {
  id: string
  author_id: string | null
  body: string
  pinned: boolean
  created_at: string
}

export type ReactionRow = {
  post_id: string
  player_id: string
  emoji: string
}

export const maxPostLength = 500

function emptyReactions(): Record<ReactionEmoji, ReactionSummary> {
  return Object.fromEntries(
    reactionEmojis.map((emoji) => [emoji, { count: 0, mine: false }]),
  ) as Record<ReactionEmoji, ReactionSummary>
}

export function isReactionEmoji(value: string): value is ReactionEmoji {
  return (reactionEmojis as readonly string[]).includes(value)
}

/** Junta recados e reações; fixados primeiro, depois os mais novos. */
export function buildWall(
  posts: PostRow[],
  reactions: ReactionRow[],
  currentPlayerId: string | null,
): WallPost[] {
  const byPost = new Map<string, Record<ReactionEmoji, ReactionSummary>>()

  for (const reaction of reactions) {
    if (!isReactionEmoji(reaction.emoji)) {
      continue
    }

    const summary = byPost.get(reaction.post_id) ?? emptyReactions()
    summary[reaction.emoji].count += 1

    if (reaction.player_id === currentPlayerId) {
      summary[reaction.emoji].mine = true
    }

    byPost.set(reaction.post_id, summary)
  }

  return posts
    .map((post) => ({
      id: post.id,
      authorId: post.author_id,
      body: post.body,
      pinned: post.pinned,
      createdAt: post.created_at,
      reactions: byPost.get(post.id) ?? emptyReactions(),
    }))
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt),
    )
}

/** Liga ou desliga a minha reação (atualização otimista). */
export function toggleReaction(post: WallPost, emoji: ReactionEmoji): WallPost {
  const current = post.reactions[emoji]
  const mine = !current.mine

  return {
    ...post,
    reactions: {
      ...post.reactions,
      [emoji]: { count: Math.max(0, current.count + (mine ? 1 : -1)), mine },
    },
  }
}

const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
})

const dayFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'America/Sao_Paulo',
})

function dayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(date)
}

/** "agora", "há 5 min", "há 2 h", "ontem às 20:10", "12/12 às 19:00". */
export function formatPostTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60000)

  if (minutes < 1) {
    return 'agora'
  }

  if (minutes < 60) {
    return `há ${minutes} min`
  }

  if (minutes < 6 * 60 && dayKey(date) === dayKey(now)) {
    return `há ${Math.floor(minutes / 60)} h`
  }

  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const time = timeFormatter.format(date)

  if (dayKey(date) === dayKey(now)) {
    return `hoje às ${time}`
  }

  if (dayKey(date) === dayKey(yesterday)) {
    return `ontem às ${time}`
  }

  return `${dayFormatter.format(date)} às ${time}`
}
