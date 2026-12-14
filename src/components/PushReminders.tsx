import { useEffect, useState } from 'react'
import { disablePush, enablePush, readPushState, type PushState } from '../lib/push'

const dismissedKey = '10ef-push-card-dismissed'

function wasDismissed() {
  try {
    return localStorage.getItem(dismissedKey) === '1'
  } catch {
    return false
  }
}

type PushRemindersProps = {
  /** card: convite no Início (some se ligado ou dispensado). settings: em "Sua conta". */
  variant: 'card' | 'settings'
}

/**
 * Lembretes no celular: lista aberta, última chamada para quem não
 * respondeu e jogo cancelado.
 */
export function PushReminders({ variant }: PushRemindersProps) {
  const [state, setState] = useState<PushState | 'loading'>('loading')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState(wasDismissed)

  useEffect(() => {
    let alive = true
    void readPushState().then((next) => {
      if (alive) {
        setState(next)
      }
    })
    return () => {
      alive = false
    }
  }, [])

  if (state === 'loading' || state === 'hidden') {
    return null
  }

  if (variant === 'card' && (dismissed || (state === 'on' && !message) || state === 'denied')) {
    return null
  }

  async function turnOn() {
    setBusy(true)
    setMessage(null)
    const result = await enablePush()
    setBusy(false)

    if (result === 'on') {
      setState('on')
      setMessage('Pronto! Você vai receber os lembretes neste aparelho.')
    } else if (result === 'denied') {
      setState('denied')
    } else {
      setMessage('Não deu para ligar agora. Tente de novo em instantes.')
    }
  }

  async function turnOff() {
    setBusy(true)
    setMessage(null)
    const ok = await disablePush()
    setBusy(false)
    setState(ok ? 'off' : 'on')
    setMessage(ok ? 'Lembretes desligados neste aparelho.' : 'Não deu para desligar agora.')
  }

  function dismiss() {
    try {
      localStorage.setItem(dismissedKey, '1')
    } catch {
      // Sem localStorage: só esconde nesta visita.
    }
    setDismissed(true)
  }

  return (
    <section className={`push-card push-card--${variant}`} aria-label="Lembretes no celular">
      <span className="push-card__icon" aria-hidden="true">
        🔔
      </span>

      <div className="push-card__body">
        <strong>Lembretes no celular</strong>

        {state === 'needs-install' && (
          <p>
            No iPhone, os lembretes chegam pelo app instalado: no Safari, toque em{' '}
            <b>Compartilhar</b> e em <b>Adicionar à Tela de Início</b>, depois abra
            por lá.
          </p>
        )}

        {state === 'denied' && (
          <p>
            As notificações estão bloqueadas neste aparelho. Libere nas configurações
            do navegador para receber os lembretes.
          </p>
        )}

        {state === 'off' && (
          <p>Avisamos quando a lista abrir, quando estiver perto de fechar e se o jogo for cancelado.</p>
        )}

        {state === 'on' && !message && <p>Ligados neste aparelho.</p>}

        {message && (
          <p className="push-card__message" role="status">
            {message}
          </p>
        )}

        <div className="push-card__actions">
          {state === 'off' && (
            <button className="push-card__primary" type="button" disabled={busy} onClick={() => void turnOn()}>
              {busy ? 'Ligando...' : 'Ligar lembretes'}
            </button>
          )}

          {state === 'on' && variant === 'settings' && (
            <button className="push-card__secondary" type="button" disabled={busy} onClick={() => void turnOff()}>
              {busy ? 'Desligando...' : 'Desligar'}
            </button>
          )}

          {variant === 'card' && (
            <button className="push-card__secondary" type="button" onClick={dismiss}>
              {state === 'on' ? 'Fechar' : 'Agora não'}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
