import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

const maxNicknameLength = 24

type NicknameFormProps = {
  playerName: string
  currentNickname: string | null
  onNicknameChanged: (nickname: string | null) => void
}

export function NicknameForm({
  playerName,
  currentNickname,
  onNicknameChanged,
}: NicknameFormProps) {
  const [draft, setDraft] = useState(currentNickname ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState<{
    kind: 'error' | 'success'
    message: string
  } | null>(null)

  const cleanedDraft = draft.trim().replace(/\s+/g, ' ')
  const hasChanged = cleanedDraft !== (currentNickname ?? '')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!hasChanged || isSaving) {
      return
    }

    setIsSaving(true)
    setFeedback(null)

    const { data, error } = await supabase.rpc('update_my_nickname', {
      new_nickname: cleanedDraft,
    })

    setIsSaving(false)

    if (error) {
      console.error('Erro ao salvar apelido:', error)
      setFeedback({
        kind: 'error',
        message:
          error.code === '22001'
            ? `O apelido pode ter no máximo ${maxNicknameLength} caracteres.`
            : 'Não foi possível salvar o apelido. Tente de novo.',
      })
      return
    }

    const savedNickname = typeof data === 'string' ? data : null

    setDraft(savedNickname ?? '')
    onNicknameChanged(savedNickname)
    setFeedback({
      kind: 'success',
      message: savedNickname
        ? 'Apelido salvo. É assim que o grupo vai te ver.'
        : `Apelido removido. O grupo vai te ver como ${playerName}.`,
    })
  }

  return (
    <form className="nickname-form" onSubmit={handleSubmit}>
      <label htmlFor="nickname">Apelido no grupo</label>

      <div className="nickname-form__row">
        <input
          id="nickname"
          type="text"
          value={draft}
          maxLength={maxNicknameLength}
          placeholder={playerName}
          autoComplete="nickname"
          onChange={(event) => {
            setDraft(event.target.value)
            setFeedback(null)
          }}
        />

        <button
          className="primary-action-button"
          type="submit"
          disabled={!hasChanged || isSaving}
        >
          {isSaving ? 'Salvando...' : 'Salvar'}
        </button>
      </div>

      <small className="nickname-form__hint">
        Aparece nos times, rankings e listas. Deixe em branco para usar seu
        nome.
      </small>

      {feedback && (
        <p
          className={`login-message login-message--${feedback.kind}`}
          role={feedback.kind === 'error' ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}
    </form>
  )
}
