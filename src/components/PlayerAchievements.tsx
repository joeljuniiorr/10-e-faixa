import { useState } from 'react'
import {
  computeAchievements,
  countUnlocked,
  latestUnlocks,
  levelLabels,
  type Achievement,
} from '../utils/achievements'
import type { PlayerRoundHistory } from '../utils/playerEvolution'
import { shortRoundDate } from '../utils/playerEvolution'

type PlayerAchievementsProps = {
  history: PlayerRoundHistory[] | null
  isMe: boolean
}

function statusLabel(achievement: Achievement): string {
  if (!achievement.level) {
    return 'Bloqueada'
  }

  return achievement.progress ? levelLabels[achievement.level] : 'Conquistada'
}

/** Medalhas do jogador: por níveis (bronze, prata, ouro) e feitos. */
export function PlayerAchievements({ history, isMe }: PlayerAchievementsProps) {
  const [showLocked, setShowLocked] = useState(false)

  if (history === null) {
    return null
  }

  const achievements = computeAchievements(history)
  const unlocked = countUnlocked(achievements)
  const fresh = latestUnlocks(history)
  const visible = showLocked
    ? achievements
    : achievements.filter((achievement) => achievement.level !== null)

  return (
    <section className="profile-card achievements" aria-label="Conquistas">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Conquistas</p>
          <h2>Medalhas</h2>
        </div>
        <span className="achievements__count" data-testid="achievements-count">
          {unlocked}/{achievements.length}
        </span>
      </div>

      {fresh.length > 0 && (
        <p className="achievements__fresh" role="status">
          🎉 {isMe ? 'Você conquistou' : 'Conquistou'} no último jogo:{' '}
          <strong>{fresh.map((achievement) => achievement.name).join(', ')}</strong>
        </p>
      )}

      {unlocked === 0 && !showLocked && (
        <p className="profile-placeholder">
          {isMe
            ? 'Nenhuma medalha ainda. Entre em campo que elas vêm!'
            : 'Nenhuma medalha ainda.'}
        </p>
      )}

      {visible.length > 0 && (
        <ul className="achievements__grid">
          {visible.map((achievement) => {
            const percent =
              achievement.progress && achievement.progress.target
                ? Math.min(100, Math.round((achievement.progress.current / achievement.progress.target) * 100))
                : null

            return (
              <li
                key={achievement.id}
                className={`achievement achievement--${achievement.level ?? 'locked'}`}
                aria-label={`${achievement.name}: ${statusLabel(achievement)}`}
              >
                <span className="achievement__icon" aria-hidden="true">
                  {achievement.icon}
                </span>
                <strong className="achievement__name">{achievement.name}</strong>
                <span className="achievement__level">{statusLabel(achievement)}</span>
                <small className="achievement__desc">
                  {achievement.description}
                  {achievement.firstAt ? ` · ${shortRoundDate(achievement.firstAt)}` : ''}
                </small>
                {percent !== null && (
                  <span className="achievement__bar" aria-hidden="true">
                    <span style={{ width: `${percent}%` }} />
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <button
        type="button"
        className="achievements__toggle"
        onClick={() => setShowLocked((value) => !value)}
      >
        {showLocked ? 'Mostrar só as conquistadas' : 'Ver todas as medalhas'}
      </button>
    </section>
  )
}
