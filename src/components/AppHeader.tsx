import { Link } from 'react-router'
import { loginPath } from '../lib/authRoutes'
import { AvatarContent } from './AvatarContent'
import { BrandLogo } from './BrandLogo'

type AppHeaderProps = {
  profileInitials: string
  avatarPath: string | null
  showProfile: boolean
}

/** Topo do app: logo (volta ao Início) e atalho para "Sua conta". */
export function AppHeader({ profileInitials, avatarPath, showProfile }: AppHeaderProps) {
  return (
    <header className="app-header">
      <Link className="brand" to="/" aria-label="10 e Faixa, início" viewTransition>
        <BrandLogo size={40} />
        <span className="brand__name">
          10 <span className="brand__e">e</span> Faixa
        </span>
      </Link>

      {showProfile && (
        <Link className="profile-button" to={loginPath} aria-label="Sua conta" viewTransition data-haptic="light">
          {avatarPath ? (
            <AvatarContent name={profileInitials} avatarPath={avatarPath} />
          ) : (
            profileInitials
          )}
        </Link>
      )}
    </header>
  )
}
