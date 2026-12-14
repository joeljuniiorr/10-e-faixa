import { Link } from 'react-router'
import type { ConfirmationStatus, Player } from '../data/players'
import { AvatarContent } from './AvatarContent'

type AttendanceListProps = {
  players: Player[]
}

const groups: { status: ConfirmationStatus; title: string }[] = [
  { status: 'inside', title: 'Dentro' },
  { status: 'outside', title: 'Fora' },
  { status: 'pending', title: 'Sem resposta' },
]

/** Quem já respondeu a convocação, com foto, separado por resposta. */
export function AttendanceList({ players }: AttendanceListProps) {
  return (
    <div className="attendance-list">
      {groups.map(({ status, title }) => {
        const groupPlayers = players
          .filter((player) => player.confirmation === status)
          .sort((first, second) =>
            first.name.localeCompare(second.name, 'pt-BR'),
          )

        if (groupPlayers.length === 0) {
          return null
        }

        return (
          <section
            className={`attendance-group attendance-group--${status}`}
            key={status}
            aria-label={`${title}: ${groupPlayers.length}`}
          >
            <h3>
              {title} <span>{groupPlayers.length}</span>
            </h3>

            <ul>
              {groupPlayers.map((player) => (
                <li key={player.id}>
                  <Link
                    className="attendance-chip"
                    to={`/jogadores/${player.id}`}
                  >
                    <span className="player-avatar">
                      <AvatarContent
                        name={player.name}
                        avatarPath={player.avatarUrl}
                      />
                    </span>
                    {player.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
