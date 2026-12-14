import { useState } from 'react'
import { Link } from 'react-router'
import { AvatarContent } from './AvatarContent'

export type GroupPlayer = {
  id: string
  name: string
  role: 'admin' | 'member'
  hasAccount: boolean
  avatarUrl?: string | null
}

type GroupPlayerListProps = {
  groupName: string
  players: GroupPlayer[]
  canInvite?: boolean
  invitingPlayerId?: string | null
  onInvite?: (player: GroupPlayer) => void
  isManaging?: boolean
  currentPlayerId?: string | null
  busyPlayerId?: string | null
  onDeactivate?: (player: GroupPlayer) => void
}

export function GroupPlayerList({
  groupName,
  players,
  canInvite = false,
  invitingPlayerId = null,
  onInvite,
  isManaging = false,
  currentPlayerId = null,
  busyPlayerId = null,
  onDeactivate,
}: GroupPlayerListProps) {
  const [confirmingPlayerId, setConfirmingPlayerId] = useState<
    string | null
  >(null)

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
                  <AvatarContent name={player.name} avatarPath={player.avatarUrl} />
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

            {isManaging &&
              onDeactivate &&
              player.id !== currentPlayerId &&
              (confirmingPlayerId === player.id ? (
                <div className="player-manage-actions">
                  <button
                    className="danger-button"
                    type="button"
                    disabled={busyPlayerId === player.id}
                    onClick={() => {
                      setConfirmingPlayerId(null)
                      onDeactivate(player)
                    }}
                  >
                    {busyPlayerId === player.id
                      ? 'Salvando...'
                      : 'Confirmar'}
                  </button>
                  <button
                    className="text-action-button"
                    type="button"
                    onClick={() => setConfirmingPlayerId(null)}
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  className="manage-button"
                  type="button"
                  aria-label={`Desativar ${player.name}`}
                  onClick={() => setConfirmingPlayerId(player.id)}
                >
                  Desativar
                </button>
              ))}

            {!isManaging && canInvite && !player.hasAccount && onInvite && (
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
