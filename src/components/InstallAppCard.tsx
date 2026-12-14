import { useState, useSyncExternalStore } from 'react'
import {
  canPromptInstall,
  isAppleMobile,
  isRunningInstalled,
  promptInstall,
  subscribeInstallPrompt,
} from '../lib/installPrompt'

const dismissedKey = '10ef-install-card-dismissed'

function wasDismissed() {
  try {
    return localStorage.getItem(dismissedKey) === '1'
  } catch {
    return false
  }
}

/**
 * Convite para colocar o 10 e Faixa na tela inicial do celular.
 * Android/Chrome: botão que abre a instalação. iPhone: passo a passo do
 * Safari. Some quando o app já está instalado ou a pessoa dispensa.
 */
export function InstallAppCard() {
  const canPrompt = useSyncExternalStore(
    subscribeInstallPrompt,
    canPromptInstall,
    () => false,
  )
  const [isDismissed, setIsDismissed] = useState(wasDismissed)
  const [showAppleSteps] = useState(
    () => isAppleMobile() && !isRunningInstalled(),
  )

  if (isDismissed || isRunningInstalled() || (!canPrompt && !showAppleSteps)) {
    return null
  }

  function dismiss() {
    try {
      localStorage.setItem(dismissedKey, '1')
    } catch {
      // Sem localStorage (modo privado): só esconde nesta visita.
    }
    setIsDismissed(true)
  }

  return (
    <section className="install-card" aria-label="Instalar o app">
      <img
        className="install-card__icon"
        src="/icons/icon-192.png"
        alt=""
        width="48"
        height="48"
      />

      <div className="install-card__body">
        <strong>Coloque o 10 e Faixa na tela do celular</strong>

        {canPrompt ? (
          <p>Abre direto, como um aplicativo, sem procurar o link.</p>
        ) : (
          <p>
            No Safari, toque em <b>Compartilhar</b>{' '}
            <span aria-hidden="true">(□↑)</span> e depois em{' '}
            <b>Adicionar à Tela de Início</b>.
          </p>
        )}

        <div className="install-card__actions">
          {canPrompt && (
            <button
              className="install-card__install"
              type="button"
              onClick={async () => {
                const installed = await promptInstall()
                if (installed) {
                  dismiss()
                }
              }}
            >
              Instalar
            </button>
          )}

          <button
            className="install-card__dismiss"
            type="button"
            onClick={dismiss}
          >
            {canPrompt ? 'Agora não' : 'Entendi'}
          </button>
        </div>
      </div>
    </section>
  )
}
