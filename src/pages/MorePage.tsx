import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { loginPath, privacyPath } from '../lib/authRoutes'

type MorePageProps = {
  groupName: string
  isAdmin: boolean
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
  wallet: (
    <svg {...iconProps}>
      <rect x="2.5" y="6" width="19" height="13" rx="2.5" />
      <path d="M2.5 10h19M16 14.5h2" />
      <path d="M6 6V4.8A1.8 1.8 0 0 1 8.2 3l8.6 2.2" />
    </svg>
  ),
  group: (
    <svg {...iconProps}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14a6.5 6.5 0 0 1 3 6" />
    </svg>
  ),
  history: (
    <svg {...iconProps}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3 4v4h4M12 7.5V12l3 2" />
    </svg>
  ),
  user: (
    <svg {...iconProps}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  ),
  shield: (
    <svg {...iconProps}>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.3 7.5 9.5 4.4-1.2 7.5-4.9 7.5-9.5V6L12 3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  ),
  chevron: (
    <svg {...iconProps} width={18} height={18}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  ),
}

type Item = { to: string; icon: ReactNode; label: string; hint: string }

function Row({ to, icon, label, hint }: Item) {
  return (
    <li>
      <Link className="settings-row" to={to} viewTransition data-haptic="light">
        <span className="settings-row__icon">{icon}</span>
        <span className="settings-row__label">
          {label}
          <small>{hint}</small>
        </span>
        <span className="settings-row__chevron">{icons.chevron}</span>
      </Link>
    </li>
  )
}

/** Aba "Mais": o que não cabe no menu de baixo, organizado como ajustes. */
export function MorePage({ groupName, isAdmin }: MorePageProps) {
  const groupItems: Item[] = [
    {
      to: '/caixa',
      icon: icons.wallet,
      label: 'Caixa',
      hint: isAdmin ? 'Mensalidades, avulsos e saldo' : 'Sua mensalidade e o saldo do grupo',
    },
    {
      to: '/grupo',
      icon: icons.group,
      label: 'Grupo',
      hint: isAdmin ? 'Mensalistas, convites e agenda' : 'Quem joga com você',
    },
    {
      to: '/historico',
      icon: icons.history,
      label: 'Histórico',
      hint: 'Rodadas anteriores e notas',
    },
  ]

  const youItems: Item[] = [
    { to: loginPath, icon: icons.user, label: 'Sua conta', hint: 'Perfil, aparência e lembretes' },
    { to: privacyPath, icon: icons.shield, label: 'Privacidade e dados', hint: 'O que guardamos e por quê' },
  ]

  return (
    <section className="more-page">
      <header className="page-heading">
        <p className="eyebrow">{groupName}</p>
        <h1>Mais</h1>
      </header>

      <section className="settings-section" aria-label="Grupo">
        <h2 className="settings-section__title">Grupo</h2>
        <ul className="settings-list">
          {groupItems.map((item) => (
            <Row key={item.to} {...item} />
          ))}
        </ul>
      </section>

      <section className="settings-section" aria-label="Você">
        <h2 className="settings-section__title">Você</h2>
        <ul className="settings-list">
          {youItems.map((item) => (
            <Row key={item.to} {...item} />
          ))}
        </ul>
      </section>

      <p className="account__footer">10 e Faixa · feito para o futebol de toda semana</p>
    </section>
  )
}
