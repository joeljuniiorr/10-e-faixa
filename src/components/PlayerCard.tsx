import { useState } from 'react'
import type { Player } from '../data/players'
import { avatarPublicUrl } from '../lib/avatar'
import { shareOrDownloadImage } from '../lib/mvpCard'
import { renderPlayerCardImage } from '../lib/playerCardImage'
import type { PlayerRoundHistory } from '../utils/playerEvolution'
import {
  attributeLabels,
  attributeNames,
  ratePlayer,
  tierLabels,
  type AttributeKey,
} from '../utils/playerRating'
import { AvatarContent } from './AvatarContent'

type PlayerCardProps = {
  player: Player
  groupName: string
  history: PlayerRoundHistory[] | null
  isMe: boolean
}

const attributeOrder: AttributeKey[] = ['fin', 'pas', 'def', 'vit', 'nota', 'exp']

/** Carta do jogador: overall, posição e atributos do desempenho real. */
export function PlayerCard({ player, groupName, history, isMe }: PlayerCardProps) {
  const [shareState, setShareState] = useState<'idle' | 'working' | 'failed'>('idle')

  if (!history) {
    return (
      <section className="player-card player-card--loading" aria-label="Carta do jogador">
        <p>Montando a carta...</p>
      </section>
    )
  }

  const rating = ratePlayer(history)
  const positionShort = rating.position === 'goalkeeper' ? 'GOL' : 'LIN'
  const positionName = rating.position === 'goalkeeper' ? 'Goleiro' : 'Linha'

  async function handleShare() {
    setShareState('working')

    try {
      const blob = await renderPlayerCardImage({
        playerName: player.name,
        photoUrl: avatarPublicUrl(player.avatarUrl),
        overall: rating.overall,
        positionShort,
        tierLabel: tierLabels[rating.tier],
        tier: rating.tier,
        attributes: attributeOrder.map((key) => ({
          label: attributeLabels[key],
          value: rating.attributes[key],
        })),
        groupName,
        footer: window.location.host,
      })
      await shareOrDownloadImage(
        blob,
        `carta-${player.name.toLowerCase().replace(/\s+/g, '-')}.png`,
        `Minha carta no ${groupName}: ${rating.overall} de overall!`,
      )
      setShareState('idle')
    } catch (error) {
      console.error('Erro ao gerar a carta:', error)
      setShareState('failed')
    }
  }

  return (
    <section className="player-card-section" aria-label="Carta do jogador">
      <div className={`player-card player-card--${rating.tier}`}>
        <span className="player-card__band" aria-hidden="true" />
        <div className="player-card__top">
          <div className="player-card__overall">
            <strong data-testid="player-overall">{rating.overall}</strong>
            <span>{positionShort}</span>
            <small>{tierLabels[rating.tier]}</small>
          </div>
          <span className="player-card__photo player-avatar">
            <AvatarContent name={player.name} avatarPath={player.avatarUrl} />
          </span>
        </div>
        <p className="player-card__name">{player.name}</p>
        <dl className="player-card__attributes">
          {attributeOrder.map((key) => (
            <div key={key} title={attributeNames[key]}>
              <dd>{rating.attributes[key]}</dd>
              <dt>
                <abbr title={attributeNames[key]}>{attributeLabels[key]}</abbr>
              </dt>
            </div>
          ))}
        </dl>
      </div>

      <p className="player-card__hint">
        {positionName} ·{' '}
        {rating.matches === 0
          ? 'carta de estreante: sobe a cada jogo com placar'
          : `calculada em ${rating.matches} ${rating.matches === 1 ? 'jogo' : 'jogos'}: gols, passes, defesas, vitórias e notas da galera`}
      </p>

      <button
        type="button"
        className="player-card__share"
        disabled={shareState === 'working'}
        onClick={() => void handleShare()}
      >
        {shareState === 'working'
          ? 'Gerando a carta...'
          : isMe
            ? 'Compartilhar minha carta'
            : 'Compartilhar carta'}
      </button>
      {shareState === 'failed' && (
        <p className="player-card__hint" role="alert">
          Não deu para gerar a imagem neste aparelho.
        </p>
      )}
    </section>
  )
}
