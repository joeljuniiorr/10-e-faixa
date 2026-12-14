import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { AvatarContent } from '../components/AvatarContent'
import type { Player } from '../data/players'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import { useWall } from '../hooks/useWall'
import {
  formatPostTime,
  maxPostLength,
  reactionEmojis,
  type WallPost,
} from '../utils/wall'

type WallPageProps = {
  groupId: string | null
  groupName: string
  players: Player[]
  currentPlayerId: string | null
  isAdmin: boolean
  onNotice: (kind: AppNoticeKind, message: string) => void
}

const reactionNames: Record<string, string> = {
  '👍': 'joinha',
  '⚽': 'bola',
  '🔥': 'fogo',
  '😂': 'risada',
  '🙏': 'amém',
}

/** Mural do grupo: avisos, resenha e combinados, sem depender do WhatsApp. */
export function WallPage({
  groupId,
  groupName,
  players,
  currentPlayerId,
  isAdmin,
  onNotice,
}: WallPageProps) {
  const { posts, hasError, publish, remove, pin, react } = useWall(groupId, currentPlayerId)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000)
    return () => window.clearInterval(timer)
  }, [])

  const playerById = new Map(players.map((player) => [player.id, player]))
  const remaining = maxPostLength - draft.length

  async function handlePublish(event: FormEvent) {
    event.preventDefault()
    const body = draft.trim()

    if (!body) {
      onNotice('error', 'Escreva alguma coisa antes de publicar.')
      return
    }

    setSending(true)
    const result = await publish(body)
    setSending(false)

    if (!result.ok) {
      onNotice('error', result.message)
      return
    }

    setDraft('')
    onNotice('success', 'Recado publicado no mural.')
  }

  async function handleRemove(post: WallPost) {
    const result = await remove(post.id)
    setConfirmingDelete(null)
    onNotice(result.ok ? 'success' : 'error', result.ok ? 'Recado apagado.' : result.message)
  }

  async function handlePin(post: WallPost) {
    const result = await pin(post.id, !post.pinned)

    if (!result.ok) {
      onNotice('error', result.message)
      return
    }

    onNotice('success', post.pinned ? 'Recado desafixado.' : 'Recado fixado no topo.')
  }

  return (
    <section className="wall-page">
      <div className="page-heading">
        <p className="eyebrow">{groupName}</p>
        <h1>Mural</h1>
        <p>Avisos, resenha e combinados do grupo, tudo num lugar só.</p>
      </div>

      <form className="wall-composer" onSubmit={(event) => void handlePublish(event)}>
        <label className="visually-hidden" htmlFor="wall-draft">
          Novo recado
        </label>
        <textarea
          id="wall-draft"
          rows={3}
          maxLength={maxPostLength}
          placeholder="Mande um recado para a galera..."
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="wall-composer__footer">
          <span className={remaining < 40 ? 'is-low' : undefined} aria-live="polite">
            {remaining}
          </span>
          <button type="submit" disabled={sending || draft.trim().length === 0}>
            {sending ? 'Publicando...' : 'Publicar'}
          </button>
        </div>
      </form>

      {posts === null && <p className="wall-page__status">Carregando recados...</p>}

      {hasError && posts !== null && posts.length === 0 && (
        <p className="wall-page__status" role="alert">
          Não deu para carregar o mural agora. Tente de novo daqui a pouco.
        </p>
      )}

      {posts !== null && posts.length === 0 && !hasError && (
        <div className="wall-empty">
          <strong>O mural está vazio.</strong>
          <p>Que tal puxar a resenha da última rodada?</p>
        </div>
      )}

      {posts && posts.length > 0 && (
        <ol className="wall-list" aria-label="Recados">
          {posts.map((post) => {
            const author = post.authorId ? playerById.get(post.authorId) : undefined
            const authorName = author?.name ?? 'Ex-jogador'
            const isMine = post.authorId !== null && post.authorId === currentPlayerId
            const canDelete = isMine || isAdmin

            return (
              <li
                key={post.id}
                className={`wall-post ${post.pinned ? 'wall-post--pinned' : ''}`}
                aria-label={`Recado de ${authorName}`}
              >
                <header className="wall-post__header">
                  {author ? (
                    <Link className="player-avatar" to={`/jogadores/${author.id}`} aria-hidden="true" tabIndex={-1}>
                      <AvatarContent name={author.name} avatarPath={author.avatarUrl} />
                    </Link>
                  ) : (
                    <span className="player-avatar" aria-hidden="true">?</span>
                  )}
                  <div>
                    <strong>{authorName}</strong>
                    <time dateTime={post.createdAt}>{formatPostTime(post.createdAt, now)}</time>
                  </div>
                  {post.pinned && <span className="wall-post__pin">Fixado</span>}
                </header>

                <p className="wall-post__body">{post.body}</p>

                <div className="wall-post__reactions" role="group" aria-label="Reações">
                  {reactionEmojis.map((emoji) => {
                    const summary = post.reactions[emoji]
                    return (
                      <button
                        key={emoji}
                        type="button"
                        aria-pressed={summary.mine}
                        aria-label={`${reactionNames[emoji]}: ${summary.count}`}
                        className={summary.count > 0 ? 'has-count' : undefined}
                        onClick={() => {
                          void react(post.id, emoji).then((result) => {
                            if (!result.ok) {
                              onNotice('error', result.message)
                            }
                          })
                        }}
                      >
                        <span aria-hidden="true">{emoji}</span>
                        {summary.count > 0 && <span>{summary.count}</span>}
                      </button>
                    )
                  })}
                </div>

                {(isAdmin || canDelete) && (
                  <div className="wall-post__actions">
                    {isAdmin && (
                      <button type="button" onClick={() => void handlePin(post)}>
                        {post.pinned ? 'Desafixar' : 'Fixar'}
                      </button>
                    )}
                    {canDelete &&
                      (confirmingDelete === post.id ? (
                        <>
                          <button
                            type="button"
                            className="is-danger"
                            onClick={() => void handleRemove(post)}
                          >
                            Confirmar apagar
                          </button>
                          <button type="button" onClick={() => setConfirmingDelete(null)}>
                            Manter
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setConfirmingDelete(post.id)}>
                          Apagar
                        </button>
                      ))}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
