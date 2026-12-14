import { useState } from 'react'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import type { GuestActionResult } from '../hooks/useRoundGuests'

type MaxPlayersSettingProps = {
  maxPlayers: number
  onSave: (value: number) => Promise<GuestActionResult>
  onNotice: (kind: AppNoticeKind, message: string) => void
}

/** Admin: quantas vagas tem cada rodada (mensalistas + avulsos). */
export function MaxPlayersSetting({ maxPlayers, onSave, onNotice }: MaxPlayersSettingProps) {
  const [draft, setDraft] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const value = draft ?? maxPlayers

  async function handleSave() {
    setSaving(true)
    const result = await onSave(value)
    setSaving(false)

    if (!result.ok) {
      onNotice('error', result.message)
      return
    }

    setDraft(null)
    onNotice('success', `Agora cada rodada tem ${value} vagas.`)
  }

  return (
    <section className="max-players" aria-label="Vagas por rodada">
      <div>
        <p className="eyebrow">Vagas por rodada</p>
        <p className="max-players__help">
          Mensalistas confirmados entram primeiro. Avulsos ocupam o que sobrar e o resto vai para a lista de espera.
        </p>
      </div>
      <div className="max-players__stepper">
        <button
          type="button"
          aria-label="Menos uma vaga"
          disabled={value <= 6 || saving}
          onClick={() => setDraft(Math.max(6, value - 1))}
        >
          −
        </button>
        <output aria-live="polite" data-testid="max-players">{value}</output>
        <button
          type="button"
          aria-label="Mais uma vaga"
          disabled={value >= 40 || saving}
          onClick={() => setDraft(Math.min(40, value + 1))}
        >
          +
        </button>
      </div>
      {draft !== null && draft !== maxPlayers && (
        <button
          type="button"
          className="max-players__save"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          {saving ? 'Salvando...' : 'Salvar vagas'}
        </button>
      )}
    </section>
  )
}
