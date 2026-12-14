import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'

type AddPlayerFormProps = {
  groupId: string
  onAdded: (player: { id: string; name: string }) => void
  onCancel: () => void
}

export function AddPlayerForm({
  groupId,
  onAdded,
  onCancel,
}: AddPlayerFormProps) {
  const [name, setName] = useState('')
  const [nickname, setNickname] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const cleanedName = name.trim().replace(/\s+/g, ' ')
    const cleanedNickname = nickname.trim().replace(/\s+/g, ' ')

    if (cleanedName.length < 2) {
      setError('Digite o nome do mensalista.')
      return
    }

    setIsSaving(true)
    setError('')

    const { data, error: rpcError } = await supabase.rpc(
      'admin_add_group_player',
      {
        target_group_id: groupId,
        player_name: cleanedName,
        player_nickname: cleanedNickname || null,
      },
    )

    setIsSaving(false)

    if (rpcError || typeof data !== 'string') {
      console.error('Erro ao adicionar mensalista:', rpcError)
      setError(
        rpcError?.code === '23505' || rpcError?.code === '22023'
          ? rpcError.message
          : supabaseErrorMessage('adicionar o mensalista', rpcError),
      )
      return
    }

    onAdded({ id: data, name: cleanedNickname || cleanedName })
  }

  return (
    <form className="players-card add-player-form" onSubmit={handleSubmit}>
      <p className="eyebrow">Novo mensalista</p>
      <h2>Adicionar ao grupo</h2>

      <label>
        Nome
        <input
          type="text"
          value={name}
          maxLength={40}
          autoComplete="off"
          placeholder="Ex.: Lucas Ferreira"
          onChange={(event) => setName(event.target.value)}
        />
      </label>

      <label>
        Apelido <span className="optional-label">(opcional)</span>
        <input
          type="text"
          value={nickname}
          maxLength={24}
          autoComplete="off"
          placeholder="Como o grupo chama"
          onChange={(event) => setNickname(event.target.value)}
        />
      </label>

      {error && (
        <p className="login-message login-message--error" role="alert">
          {error}
        </p>
      )}

      <div className="add-player-form__actions">
        <button
          className="secondary-action-button"
          type="button"
          onClick={onCancel}
        >
          Cancelar
        </button>
        <button
          className="primary-action-button"
          type="submit"
          disabled={isSaving}
        >
          {isSaving ? 'Salvando...' : 'Adicionar'}
        </button>
      </div>
    </form>
  )
}
