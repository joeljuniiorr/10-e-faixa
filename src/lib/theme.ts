// Aparência do app. O escuro ("Estádio à noite") é o padrão; o claro e o
// automático (segue o celular) ficam como opção em Sua conta.
// O index.html aplica a escolha antes do React carregar, para não piscar.

export type ThemePreference = 'dark' | 'light' | 'auto'
export type ResolvedTheme = 'dark' | 'light'

export const themeStorageKey = '10ef-theme'

const themeColors: Record<ResolvedTheme, string> = {
  dark: '#090d0b',
  light: '#f2f4f1',
}

function isPreference(value: unknown): value is ThemePreference {
  return value === 'dark' || value === 'light' || value === 'auto'
}

export function readThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(themeStorageKey)
    return isPreference(stored) ? stored : 'dark'
  } catch {
    return 'dark'
  }
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference !== 'auto') return preference
  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches
  return prefersLight ? 'light' : 'dark'
}

export function applyTheme(preference: ThemePreference) {
  const resolved = resolveTheme(preference)
  const root = document.documentElement
  root.dataset.theme = resolved
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.setAttribute('content', themeColors[resolved]))
  return resolved
}

export function saveThemePreference(preference: ThemePreference) {
  try {
    window.localStorage.setItem(themeStorageKey, preference)
  } catch {
    // Sem armazenamento (aba anônima antiga): vale só nesta visita.
  }
  applyTheme(preference)
}

/** Mantém o automático em dia quando o celular troca de claro para escuro. */
export function watchSystemTheme() {
  const media = window.matchMedia?.('(prefers-color-scheme: light)')
  if (!media) return () => {}
  const onChange = () => {
    if (readThemePreference() === 'auto') applyTheme('auto')
  }
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
