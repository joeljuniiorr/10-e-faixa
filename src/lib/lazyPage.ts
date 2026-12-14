import { lazy, type ComponentType } from 'react'

const reloadFlag = '10ef-chunk-reload'

/**
 * Tela carregada sob demanda. Se o arquivo da tela não vier (app foi
 * atualizado enquanto a aba estava aberta, ou caiu a internet), recarrega
 * a página uma vez para pegar a versão nova em vez de ficar em branco.
 */
export function lazyPage<Props>(loader: () => Promise<ComponentType<Props>>) {
  const load = async () => {
    try {
      const component = await loader()
      window.sessionStorage.removeItem(reloadFlag)
      return { default: component }
    } catch (error) {
      if (navigator.onLine && window.sessionStorage.getItem(reloadFlag) !== '1') {
        window.sessionStorage.setItem(reloadFlag, '1')
        window.location.reload()
        return new Promise<never>(() => {})
      }
      throw error
    }
  }

  const component = lazy(load)
  return Object.assign(component, { preload: () => loader().catch(() => undefined) })
}

/** Baixa as telas em segundo plano, depois que o Início já abriu. */
export function preloadWhenIdle(pages: { preload: () => Promise<unknown> }[]) {
  const run = () => {
    void pages.reduce<Promise<unknown>>((chain, page) => chain.then(() => page.preload()), Promise.resolve())
  }

  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(run, { timeout: 4000 })
  } else {
    globalThis.setTimeout(run, 2000)
  }
}
