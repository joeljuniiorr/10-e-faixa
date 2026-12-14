/**
 * Lembretes no celular (Web Push). O aparelho pede permissão, o navegador
 * cria um "endereço" de notificação e o app guarda no banco
 * (save_push_subscription). Quem manda é a Edge Function push-reminders.
 *
 * A chave pública VAPID não é segredo: fica no código (ou na variável
 * VITE_VAPID_PUBLIC_KEY). Sem chave, o recurso fica escondido.
 */

import { supabase } from './supabase'
import { isAppleMobile, isRunningInstalled } from './installPrompt'

const configuredKey =
  'BMskXL1_9fOuuiJFAvc6QTviVC0XkgygOOkl3S0ZDwVaYDnTDUlm81iwESTAehzEXev7DTawxdq2clyWqWxQ9U4'

export const vapidPublicKey: string =
  (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || configuredKey

export type PushState = 'hidden' | 'needs-install' | 'denied' | 'off' | 'on'

function supported() {
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** Base64 url-safe para os bytes que o navegador espera. */
export function keyToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  const raw = atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))

  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index)
  }

  return bytes
}

async function registration() {
  // Espera o service worker (só existe em produção) sem travar para sempre.
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => globalThis.setTimeout(() => resolve(null), 4000)),
  ])
}

export async function readPushState(): Promise<PushState> {
  if (!vapidPublicKey) {
    return 'hidden'
  }

  // iPhone só entrega notificação para o app instalado na tela de início.
  if (isAppleMobile() && !isRunningInstalled()) {
    return 'needs-install'
  }

  if (!supported()) {
    return 'hidden'
  }

  if (Notification.permission === 'denied') {
    return 'denied'
  }

  const current = await registration()
  const subscription = await current?.pushManager.getSubscription()
  return subscription ? 'on' : 'off'
}

export type EnableResult = 'on' | 'denied' | 'error'

export async function enablePush(): Promise<EnableResult> {
  try {
    const permission = await Notification.requestPermission()

    if (permission !== 'granted') {
      return permission === 'denied' ? 'denied' : 'error'
    }

    const current = await registration()

    if (!current) {
      return 'error'
    }

    const subscription =
      (await current.pushManager.getSubscription()) ??
      (await current.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyToBytes(vapidPublicKey),
      }))
    const json = subscription.toJSON()
    const { error } = await supabase.rpc('save_push_subscription', {
      subscription_endpoint: subscription.endpoint,
      subscription_p256dh: json.keys?.p256dh ?? '',
      subscription_auth: json.keys?.auth ?? '',
    })

    if (error) {
      console.error('Não deu para guardar a inscrição:', error)
      return 'error'
    }

    return 'on'
  } catch (error) {
    console.error('Não deu para ligar os lembretes:', error)
    return 'error'
  }
}

export async function disablePush(): Promise<boolean> {
  try {
    const current = await registration()
    const subscription = await current?.pushManager.getSubscription()

    if (!subscription) {
      return true
    }

    await supabase.rpc('delete_push_subscription', { subscription_endpoint: subscription.endpoint })
    return await subscription.unsubscribe()
  } catch (error) {
    console.error('Não deu para desligar os lembretes:', error)
    return false
  }
}
