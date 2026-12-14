import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { AuthenticatedGroupMembership, AuthenticatedPlayer } from '../types/auth'
import { passwordResetPath, privacyPath } from '../lib/authRoutes'
import { AvatarContent } from './AvatarContent'
import { AvatarForm } from './AvatarForm'
import { NicknameForm } from './NicknameForm'
import { PushReminders } from './PushReminders'
import { DeleteAccountSheet } from './DeleteAccountSheet'
import { AppearancePicker } from './AppearancePicker'

type AccountSettingsProps = {
  player: AuthenticatedPlayer
  memberships: AuthenticatedGroupMembership[]
  isSigningOut: boolean
  message: string
  onSignOut: () => void
  onAccountDeleted: () => void
  onNicknameChanged: (nickname: string | null) => void
  onAvatarChanged: (avatarPath: string | null) => void
}

const iconProps = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

const icons = {
  key: (
    <svg {...iconProps}>
      <circle cx="8" cy="15" r="4" />
      <path d="m10.8 12.2 8.7-8.7M16 7l2.5 2.5M18.5 4.5 21 7" />
    </svg>
  ),
  shield: (
    <svg {...iconProps}>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.3 7.5 9.5 4.4-1.2 7.5-4.9 7.5-9.5V6L12 3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  ),
  exit: (
    <svg {...iconProps}>
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="M10 17l-5-5 5-5M5 12h11" />
    </svg>
  ),
  trash: (
    <svg {...iconProps}>
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  ),
  chevron: (
    <svg {...iconProps} width={18} height={18}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  ),
}

function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section" aria-label={title}>
      <h2 className="settings-section__title">{title}</h2>
      {children}
    </section>
  )
}

/** "Sua conta" no estilo de ajustes de app: perfil, avisos, conta e saída. */
export function AccountSettings({
  player,
  memberships,
  isSigningOut,
  message,
  onSignOut,
  onAccountDeleted,
  onNicknameChanged,
  onAvatarChanged,
}: AccountSettingsProps) {
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const displayName = player.nickname ?? player.name

  return (
    <section className="account">
      <header className="account__hero">
        <span className="account__avatar" aria-hidden="true">
          <AvatarContent name={displayName} avatarPath={player.avatar_url} />
        </span>
        <div className="account__identity">
          <h1 className="eyebrow account__title">Sua conta</h1>
          <p className="account__name">{displayName}</p>
          {player.nickname && <p className="account__real-name">{player.name}</p>}
          <ul className="account__groups" aria-label="Seus grupos">
            {memberships.map((membership) =>
              membership.groups ? (
                <li key={membership.groups.id}>
                  {membership.groups.name}
                  <span>{membership.role === 'admin' ? 'Admin' : 'Mensalista'}</span>
                </li>
              ) : null,
            )}
          </ul>
        </div>
      </header>

      <SettingsSection title="Perfil">
        <div className="settings-card">
          <AvatarForm
            displayName={displayName}
            currentAvatarPath={player.avatar_url}
            onAvatarChanged={onAvatarChanged}
          />
          <NicknameForm
            key={player.id}
            playerName={player.name}
            currentNickname={player.nickname}
            onNicknameChanged={onNicknameChanged}
          />
        </div>
      </SettingsSection>

      <SettingsSection title="Aparência">
        <AppearancePicker />
      </SettingsSection>

      <SettingsSection title="Notificações">
        <PushReminders variant="settings" />
      </SettingsSection>

      <SettingsSection title="Conta">
        <ul className="settings-list">
          <li>
            <Link className="settings-row" to={passwordResetPath} viewTransition>
              <span className="settings-row__icon">{icons.key}</span>
              <span className="settings-row__label">Trocar senha</span>
              <span className="settings-row__chevron">{icons.chevron}</span>
            </Link>
          </li>
          <li>
            <Link className="settings-row" to={privacyPath} viewTransition>
              <span className="settings-row__icon">{icons.shield}</span>
              <span className="settings-row__label">Privacidade e dados</span>
              <span className="settings-row__chevron">{icons.chevron}</span>
            </Link>
          </li>
          <li>
            <button
              className="settings-row"
              type="button"
              disabled={isSigningOut}
              onClick={onSignOut}
            >
              <span className="settings-row__icon">{icons.exit}</span>
              <span className="settings-row__label">{isSigningOut ? 'Saindo...' : 'Sair'}</span>
            </button>
          </li>
        </ul>
      </SettingsSection>

      {message && (
        <p className="login-message" role="status">
          {message}
        </p>
      )}

      <SettingsSection title="Zona de risco">
        <ul className="settings-list">
          <li>
            <button
              className="settings-row settings-row--danger"
              type="button"
              onClick={() => setIsDeleteOpen(true)}
            >
              <span className="settings-row__icon">{icons.trash}</span>
              <span className="settings-row__label">
                Excluir minha conta
                <small>Apaga seu login, foto e apelido</small>
              </span>
              <span className="settings-row__chevron">{icons.chevron}</span>
            </button>
          </li>
        </ul>
      </SettingsSection>

      <p className="account__footer">
        10 e Faixa · feito para o futebol de toda semana
      </p>

      <DeleteAccountSheet
        open={isDeleteOpen}
        avatarPath={player.avatar_url}
        onClose={() => setIsDeleteOpen(false)}
        onDeleted={() => {
          setIsDeleteOpen(false)
          onAccountDeleted()
        }}
      />
    </section>
  )
}
