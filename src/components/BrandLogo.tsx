type BrandLogoProps = {
  size?: number
  className?: string
}

/** Marca do 10 e Faixa: o "10" com a faixa de capitão no braço do 1. */
export function BrandLogo({ size = 36, className }: BrandLogoProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="64" height="64" rx="16" fill="#0C2A1B" />
      <path d="M19 15H27V49H19V25L13 28.5V21.5Z" fill="#FFFFFF" />
      <rect x="16.5" y="35" width="13" height="6" rx="1.5" fill="#D7FF3A" />
      <rect
        x="34"
        y="18.5"
        width="15"
        height="27"
        rx="7.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="7"
      />
    </svg>
  )
}
