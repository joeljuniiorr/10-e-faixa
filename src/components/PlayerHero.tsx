import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { Player } from '../data/players'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import { usePlayerLook } from '../hooks/usePlayerLook'
import { skillOrder, type SkillId } from '../lib/player3d/motion'
import { sameLook, type AvatarLook } from '../utils/avatarLook'
import type { PlayerRoundHistory } from '../utils/playerEvolution'
import {
  attributeLabels,
  attributeNames,
  ratePlayer,
  tierLabels,
  type AttributeKey,
} from '../utils/playerRating'
import { AvatarContent } from './AvatarContent'
import { AvatarLookEditor } from './AvatarLookEditor'

const Player3DCanvas = lazy(() => import('./Player3DCanvas'))

/**
 * O 3D é o pedaço mais pesado do app: só começa a baixar depois que a
 * tela já apareceu e o navegador ficou livre, para o Início abrir rápido.
 */
function useWhenIdle(timeoutMs = 1500) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(() => setReady(true), { timeout: timeoutMs })
      return () => window.cancelIdleCallback(id)
    }

    const timer = globalThis.setTimeout(() => setReady(true), 300)
    return () => globalThis.clearTimeout(timer)
  }, [timeoutMs])

  return ready
}

const attributeOrder: AttributeKey[] = ['fin', 'pas', 'def', 'vit', 'nota', 'exp']

const skillButtons: Record<SkillId, string> = {
  peito: 'Peito',
  embaixadinha: 'Embaixadinha',
  drible: 'Pedalada',
  comemorar: 'Comemorar',
}

type PlayerHeroProps = {
  player: Player
  groupName: string
  history: PlayerRoundHistory[] | null
  isMe: boolean
  isCaptain: boolean
  /** Na página do jogador a carta logo abaixo já mostra os atributos. */
  showAttributes?: boolean
  onNotice?: (kind: AppNoticeKind, message: string) => void
}

/**
 * O boneco 3D do jogador com overall, posição e atributos. É a primeira
 * coisa da tela inicial: cada um vê o próprio craque fazendo firula.
 */
export function PlayerHero({
  player,
  groupName,
  history,
  isMe,
  isCaptain,
  showAttributes = true,
  onNotice,
}: PlayerHeroProps) {
  const { look: savedLook, save } = usePlayerLook(player.id)
  const [draft, setDraft] = useState<AvatarLook | null>(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [pinnedSkill, setPinnedSkill] = useState<SkillId | null>(null)
  const [activeSkill, setActiveSkill] = useState<SkillId>('peito')
  const [paused, setPaused] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [ready, setReady] = useState(false)
  const idle = useWhenIdle()

  const look = draft ?? savedLook
  const rating = history ? ratePlayer(history) : null
  const positionShort = rating?.position === 'goalkeeper' ? 'GOL' : 'LIN'
  const tier = rating?.tier ?? 'bronze'

  const handleUnavailable = useCallback(() => setUnavailable(true), [])
  const handleReady = useCallback(() => setReady(true), [])
  const handleSkillChange = useCallback((skill: SkillId) => setActiveSkill(skill), [])

  async function handleSave() {
    if (!draft || !savedLook || sameLook(draft, savedLook)) {
      setEditing(false)
      setDraft(null)
      return
    }

    setSaving(true)
    const result = await save(draft)
    setSaving(false)

    if (result === 'error') {
      onNotice?.('error', 'Não deu para salvar o visual. Tente de novo.')
      return
    }

    setEditing(false)
    setDraft(null)
    onNotice?.(
      'success',
      result === 'saved'
        ? 'Boneco atualizado! O grupo já vê o seu novo visual.'
        : 'Visual salvo neste aparelho.',
    )
  }

  return (
    <section
      className={`player-hero player-hero--${tier}`}
      aria-label={isMe ? 'Seu jogador' : `Jogador ${player.name}`}
    >
      <div className="player-hero__stage">
        {look && !unavailable && !idle ? (
          <div className="player-hero__loading">Aquecendo o craque...</div>
        ) : look && !unavailable ? (
          <Suspense fallback={<div className="player-hero__loading">Aquecendo o craque...</div>}>
            <Player3DCanvas
              look={look}
              captain={isCaptain}
              skill={pinnedSkill}
              paused={paused}
              onSkillChange={handleSkillChange}
              onReady={handleReady}
              onUnavailable={handleUnavailable}
            />
            {!ready && <div className="player-hero__loading">Aquecendo o craque...</div>}
          </Suspense>
        ) : (
          <div className="player-hero__fallback">
            <span className="player-avatar">
              <AvatarContent name={player.name} avatarPath={player.avatarUrl} />
            </span>
            {unavailable && <p>Este aparelho não mostra o boneco 3D.</p>}
          </div>
        )}

        <div className="player-hero__badge">
          <strong data-testid="hero-overall">{rating ? rating.overall : '--'}</strong>
          <span>{positionShort}</span>
          <small>{tierLabels[tier]}</small>
        </div>

        <div className="player-hero__identity">
          <p className="eyebrow">{isMe ? 'Seu jogador' : groupName}</p>
          <h2>{player.name}</h2>
          <p>
            {rating
              ? rating.matches === 0
                ? 'Estreante'
                : `${rating.matches} ${rating.matches === 1 ? 'jogo' : 'jogos'}`
              : 'Carregando...'}
            {isCaptain ? ' · Capitão' : ''}
          </p>
        </div>

        {!unavailable && <p className="player-hero__hint">Arraste para girar</p>}
      </div>

      {rating && showAttributes && (
        <dl className="player-hero__attributes">
          {attributeOrder.map((key) => (
            <div key={key} title={attributeNames[key]}>
              <dd>{rating.attributes[key]}</dd>
              <dt>
                <abbr title={attributeNames[key]}>{attributeLabels[key]}</abbr>
              </dt>
            </div>
          ))}
        </dl>
      )}

      {!unavailable && (
        <div className="player-hero__controls">
          <div className="player-hero__skills" role="group" aria-label="Lance do boneco">
            {skillOrder.map((skill) => (
              <button
                key={skill}
                type="button"
                aria-pressed={pinnedSkill === skill || (!pinnedSkill && activeSkill === skill)}
                className={pinnedSkill === skill ? 'is-pinned' : undefined}
                data-haptic="light"
                onClick={() => {
                  setPinnedSkill(pinnedSkill === skill ? null : skill)
                  setPaused(false)
                }}
              >
                {skillButtons[skill]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="player-hero__pause"
            aria-pressed={paused}
            aria-label={paused ? 'Animar' : 'Pausar'}
            title={paused ? 'Animar' : 'Pausar'}
            onClick={() => setPaused(!paused)}
          >
            <span aria-hidden="true">{paused ? '▶' : '❚❚'}</span>
          </button>
        </div>
      )}

      {isMe && !editing && (
        <button
          type="button"
          className="player-hero__customize"
          onClick={() => {
            setEditing(true)
            setDraft(savedLook)
          }}
        >
          Personalizar meu boneco
        </button>
      )}

      {isMe && editing && look && (
        <AvatarLookEditor
          look={look}
          saving={saving}
          onChange={setDraft}
          onSave={() => void handleSave()}
          onCancel={() => {
            setEditing(false)
            setDraft(null)
          }}
        />
      )}
    </section>
  )
}
