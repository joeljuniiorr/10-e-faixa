/**
 * Guarda o convite de instalação do Chrome/Android ("beforeinstallprompt").
 * O evento pode chegar antes de qualquer tela montar, por isso o ouvinte é
 * ligado assim que o app carrega (startInstallPromptListener em main.tsx).
 */

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: InstallPromptEvent | null = null
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) {
    listener()
  }
}

export function startInstallPromptListener() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as InstallPromptEvent
    notify()
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notify()
  })
}

export function subscribeInstallPrompt(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function canPromptInstall() {
  return deferredPrompt !== null
}

/** Abre o pedido de instalação do navegador. Retorna true se instalou. */
export async function promptInstall() {
  const event = deferredPrompt

  if (!event) {
    return false
  }

  deferredPrompt = null
  notify()
  await event.prompt()
  const choice = await event.userChoice
  return choice.outcome === 'accepted'
}

export function isRunningInstalled() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function isAppleMobile() {
  const userAgent = navigator.userAgent
  return (
    /iPhone|iPad|iPod/.test(userAgent) ||
    // iPad novo se apresenta como Mac com tela de toque.
    (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1)
  )
}
