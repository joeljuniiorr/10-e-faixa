import { Link } from 'react-router'

export type GroupPlayer = {
  id: string
  name: string
  role: 'admin' | 'member'
  hasAccount: boolean
}

type GroupPlayerListProps = {
  groupName: string
  players: GroupPlayer[]
  canInvite?: boolean
  invitingPlayerId?: string | null
  onInvite?: (player: GroupPlayer) => void
}

export function GroupPlayerList({
  groupName,
  players,
  canInvite = false,
  invitingPlayerId = null,
  onInvite,
}: GroupPlayerListProps) {
  const playersWithoutAccount = players.filter(
    (player) => !player.hasAccount,
  ).length

  return (
    <section className="players-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">{groupName}</p>

          <h2>Mensalistas</h2>
        </div>

        {canInvite && playersWithoutAccount > 0 && (
          <span className="invite-counter">
            {playersWithoutAccount} sem conta
          </span>
        )}
      </div>

      <ul className="players-list">
        {players.map((player) => (
          <li className="player-item" key={player.id}>
            <Link
              className="player-link"
              to={`/jogadores/${player.id}`}
            >
              <div className="player-information">
                <span className="player-avatar">
                  {player.name.charAt(0)}
                </span>

                <div>
                  <strong>{player.name}</strong>

                  <span className="player-role">
                    {player.role === 'admin'
                      ? 'Administrador'
                      : 'Mensalista'}
                    {!player.hasAccount && ' · sem conta'}
                  </span>
                </div>
              </div>
            </Link>

            {canInvite && !player.hasAccount && onInvite && (
              <button
                className="invite-button"
                type="button"
                disabled={invitingPlayerId === player.id}
                onClick={() => onInvite(player)}
              >
                {invitingPlayerId === player.id
                  ? 'Gerando...'
                  : 'Convidar'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
