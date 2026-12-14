import type { ReactNode } from 'react'

type AuthHeroProps = {
  eyebrow: string
  title: string
  children?: ReactNode
}

/** Topo escuro com linhas do campo usado em entrar e convite. */
export function AuthHero({ eyebrow, title, children }: AuthHeroProps) {
  return (
    <header className="welcome auth-hero">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      {children && <div className="auth-hero__text">{children}</div>}
    </header>
  )
}
