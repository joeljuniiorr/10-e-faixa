import { useId } from 'react'

type BrandLogoProps = {
  size?: number
  className?: string
}

/**
 * Marca do 10 e Faixa: o "10" com a braçadeira de capitão (com o C)
 * passando por cima dos números.
 */
export function BrandLogo({ size = 36, className }: BrandLogoProps) {
  const clipId = `brand-tile-${useId().replace(/:/g, '')}`

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={clipId}>
          <rect width="64" height="64" rx="16" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="64" height="64" fill="#0C2A1B" />
        <path d="M13 9H24.5V55H13V24.5L6 28.5V18.5Z" fill="#FFFFFF" />
        <rect x="32" y="14.5" width="21" height="35" rx="10.5" fill="none" stroke="#FFFFFF" strokeWidth="11" />
        <g transform="rotate(-12 32 40.0)">
        <path d="M-8 32.4Q32 36.4 72 32.4V48.4Q32 52.4 -8 48.4Z" fill="#06170e" opacity=".6" />
        <path d="M-8 30Q32 34 72 30V46Q32 50 -8 46Z" fill="#D7FF3A" />
        <path d="M-8 30Q32 34 72 30V33Q32 37 -8 33Z" fill="#FFFFFF" opacity=".3" />
        <path d="M-8 44.4Q32 48.4 72 44.4V46Q32 50 -8 46Z" fill="#0C2A1B" opacity=".14" />
        <path d="M35.15 36.55A4.9 4.9 0 1 0 35.15 44.05" fill="none" stroke="#0C2A1B" strokeWidth="3.8" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  )
}
