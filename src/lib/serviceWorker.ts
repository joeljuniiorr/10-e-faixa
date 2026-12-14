/**
 * Registra o service worker (abre mais rápido e funciona sem internet).
 * Só em produção; em localhost apenas se `localStorage['sw-dev'] = '1'`,
 * para os testes de navegador não ficarem presos a uma versão em cache.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
    return
  }

  const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  if (isLocal && window.localStorage.getItem('sw-dev') !== '1') {
    return
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.error('Não foi possível ativar o modo offline:', error)
    })
  })
}
