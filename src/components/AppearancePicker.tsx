import { useState } from 'react'
import {
  readThemePreference,
  saveThemePreference,
  type ThemePreference,
} from '../lib/theme'

const options: { value: ThemePreference; label: string }[] = [
  { value: 'dark', label: 'Escuro' },
  { value: 'light', label: 'Claro' },
  { value: 'auto', label: 'Automático' },
]

/** Escolha entre o tema escuro (padrão), o claro ou o do celular. */
export function AppearancePicker() {
  const [preference, setPreference] = useState<ThemePreference>(readThemePreference)

  function choose(next: ThemePreference) {
    setPreference(next)
    saveThemePreference(next)
  }

  return (
    <div className="settings-card appearance-picker">
      <div className="segmented" role="radiogroup" aria-label="Aparência do app">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={preference === option.value}
            className="segmented__option"
            data-haptic="light"
            onClick={() => choose(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="appearance-picker__hint">
        {preference === 'auto'
          ? 'Segue o modo do seu celular.'
          : 'Vale só neste aparelho.'}
      </p>
    </div>
  )
}
