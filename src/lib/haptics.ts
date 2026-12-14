/**
 * Vibração curta nos toques importantes, como os apps nativos fazem.
 * Só funciona onde o navegador deixa (Android); no iPhone não faz nada.
 *
 * Uso: coloque data-haptic="light" | "success" | "warning" no botão.
 */
const patterns: Record<string, number | number[]> = {
  light: 8,
  success: [10, 40, 16],
  warning: [24, 60, 24],
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

export function haptic(kind: keyof typeof patterns = 'light') {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return
  }

  if (prefersReducedMotion()) {
    return
  }

  try {
    navigator.vibrate(patterns[kind] ?? patterns.light)
  } catch {
    // Alguns navegadores recusam fora de um toque: sem problema.
  }
}

export function startHaptics() {
  if (typeof document === 'undefined') {
    return
  }

  document.addEventListener(
    'click',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest('[data-haptic]') : null

      if (!target || (target as HTMLButtonElement).disabled) {
        return
      }

      haptic(target.getAttribute('data-haptic') ?? 'light')
    },
    { capture: true, passive: true },
  )
}
