import { useEffect, useState } from 'react'

/** Chave Pix do grupo com botão de copiar. */
export function PixKey({ pixKey }: { pixKey: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) {
      return
    }

    const timer = window.setTimeout(() => setCopied(false), 2500)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(pixKey)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="finance-pix">
      <span>
        <small>Chave Pix do grupo</small>
        <strong>{pixKey}</strong>
      </span>
      <button type="button" onClick={() => void handleCopy()}>
        {copied ? 'Copiada!' : 'Copiar'}
      </button>
    </div>
  )
}
