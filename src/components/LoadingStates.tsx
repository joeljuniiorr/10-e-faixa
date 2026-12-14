import { BrandLogo } from './BrandLogo'

/** Tela de abertura enquanto o app confere o login. */
export function SplashScreen() {
  return (
    <main className="splash" role="status" aria-label="Carregando 10 e Faixa">
      <BrandLogo size={88} className="splash__logo" />
      <span className="splash__name">
        10 <span>e</span> Faixa
      </span>
      <span className="splash__bar" aria-hidden="true" />
    </main>
  )
}

/** Esqueleto da tela enquanto ela baixa ou carrega os dados. */
export function PageSkeleton() {
  return (
    <div className="page-skeleton" role="status" aria-label="Carregando...">
      <span className="skeleton skeleton--eyebrow" />
      <span className="skeleton skeleton--title" />
      <span className="skeleton skeleton--card" />
      <span className="skeleton skeleton--card skeleton--short" />
      <span className="skeleton skeleton--card" />
    </div>
  )
}
