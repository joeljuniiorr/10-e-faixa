import { NavLink, useLocation } from 'react-router'
import type { ReactElement } from 'react'

type NavigationItem = {
  to: string
  label: string
  end?: boolean
  icon: ReactElement
}

const iconProps = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

const navigationItems: NavigationItem[] = [
  {
    to: '/',
    label: 'Início',
    end: true,
    icon: (
      <svg {...iconProps}>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V20h14V9.5" />
        <path d="M10 20v-5h4v5" />
      </svg>
    ),
  },
  {
    to: '/jogos',
    label: 'Jogos',
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M12 5v14" />
        <circle cx="12" cy="12" r="2.5" />
        <path d="M3 9.5h2.5v5H3M21 9.5h-2.5v5H21" />
      </svg>
    ),
  },
  {
    to: '/rankings',
    label: 'Rankings',
    icon: (
      <svg {...iconProps}>
        <path d="M8 21h8M12 17v4" />
        <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
        <path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" />
      </svg>
    ),
  },
  {
    to: '/mural',
    label: 'Mural',
    icon: (
      <svg {...iconProps}>
        <path d="M4 5h16v11H9l-5 4V5Z" />
        <path d="M8 9h8M8 12.5h5" />
      </svg>
    ),
  },
  {
    to: '/mais',
    label: 'Mais',
    icon: (
      <svg {...iconProps}>
        <circle cx="5" cy="12" r="1.6" />
        <circle cx="12" cy="12" r="1.6" />
        <circle cx="19" cy="12" r="1.6" />
      </svg>
    ),
  },
]

type BottomNavigationProps = {
  /** Recados novos no mural (mostra uma bolinha). */
  wallUnread?: number
}

/** Telas que moram dentro da aba "Mais". */
const morePaths = ['/mais', '/caixa', '/grupo', '/historico', '/entrar', '/privacidade']

export function BottomNavigation({ wallUnread = 0 }: BottomNavigationProps) {
  const { pathname } = useLocation()
  const inMore = morePaths.some((path) => pathname === path || pathname.startsWith(`${path}/`))

  return (
    <nav className="bottom-navigation" aria-label="Navegação principal">
      {navigationItems.map((item) => (
        <NavLink
          key={item.to}
          className={({ isActive }) =>
            `bottom-navigation__link ${
              isActive || (item.to === '/mais' && inMore) ? 'bottom-navigation__link--active' : ''
            }`
          }
          to={item.to}
          end={item.end}
          viewTransition
          data-haptic="light"
        >
          <span className="bottom-navigation__icon">
            {item.icon}
            {item.to === '/mural' && wallUnread > 0 && (
              <span className="bottom-navigation__badge" data-testid="wall-unread">
                {wallUnread > 9 ? '9+' : wallUnread}
              </span>
            )}
          </span>
          <span>
            {item.label}
            {item.to === '/mural' && wallUnread > 0 && (
              <span className="visually-hidden">, {wallUnread} recados novos</span>
            )}
          </span>
        </NavLink>
      ))}
    </nav>
  )
}
