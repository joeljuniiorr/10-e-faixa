import { useId, useState, type ChangeEvent } from 'react'
import { supabase } from '../lib/supabase'
import {
  avatarBucket,
  isOwnAvatarPath,
  prepareAvatarImage,
} from '../lib/avatar'
import { AvatarContent } from './AvatarContent'

/** Fotos maiores que isso nem são abertas (o app reduz antes de enviar). */
const maxOriginalSizeInBytes = 20 * 1024 * 1024

type AvatarFormProps = {
  displayName: string
  currentAvatarPath: string | null
  onAvatarChanged: (avatarPath: string | null) => void
}

type Feedback = { kind: 'error' | 'success'; message: string } | null

export function AvatarForm({
  displayName,
  currentAvatarPath,
  onAvatarChanged,
}: AvatarFormProps) {
  const inputId = useId()
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)

  async function getAuthUserId() {
    const { data } = await supabase.auth.getSession()
    return data.session?.user.id ?? null
  }

  async function removeOldFile(authUserId: string, oldPath: string | null) {
    if (!isOwnAvatarPath(oldPath, authUserId) || !oldPath) {
      return
    }

    const { error } = await supabase.storage
      .from(avatarBucket)
      .remove([oldPath])

    if (error) {
      // Não atrapalha o jogador: só sobra um arquivo antigo no bucket.
      console.error('Erro ao apagar foto antiga:', error)
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file || isSaving) {
      return
    }

    if (!file.type.startsWith('image/')) {
      setFeedback({ kind: 'error', message: 'Escolha um arquivo de imagem.' })
      return
    }

    if (file.size > maxOriginalSizeInBytes) {
      setFeedback({
        kind: 'error',
        message: 'Essa foto é grande demais. Escolha uma de até 20 MB.',
      })
      return
    }

    setIsSaving(true)
    setFeedback(null)

    try {
      const authUserId = await getAuthUserId()

      if (!authUserId) {
        setFeedback({
          kind: 'error',
          message: 'Sua sessão expirou. Entre de novo para trocar a foto.',
        })
        return
      }

      let image: Blob

      try {
        image = await prepareAvatarImage(file)
      } catch (error) {
        console.error('Erro ao preparar foto:', error)
        setFeedback({
          kind: 'error',
          message: 'Não conseguimos abrir essa foto. Tente outra.',
        })
        return
      }

      const newPath = `${authUserId}/${Date.now()}.jpg`
      const { error: uploadError } = await supabase.storage
        .from(avatarBucket)
        .upload(newPath, image, {
          contentType: 'image/jpeg',
          cacheControl: '31536000',
          upsert: false,
        })

      if (uploadError) {
        console.error('Erro ao enviar foto:', uploadError)
        setFeedback({
          kind: 'error',
          message: 'Não foi possível enviar a foto. Tente de novo.',
        })
        return
      }

      const { error: saveError } = await supabase.rpc('update_my_avatar', {
        new_avatar_path: newPath,
      })

      if (saveError) {
        console.error('Erro ao salvar foto:', saveError)
        await removeOldFile(authUserId, newPath)
        setFeedback({
          kind: 'error',
          message: 'Não foi possível salvar a foto. Tente de novo.',
        })
        return
      }

      await removeOldFile(authUserId, currentAvatarPath)
      onAvatarChanged(newPath)
      setFeedback({ kind: 'success', message: 'Foto atualizada.' })
    } finally {
      setIsSaving(false)
    }
  }

  async function handleRemove() {
    if (!currentAvatarPath || isSaving) {
      return
    }

    setIsSaving(true)
    setFeedback(null)

    try {
      const { error } = await supabase.rpc('update_my_avatar', {
        new_avatar_path: null,
      })

      if (error) {
        console.error('Erro ao remover foto:', error)
        setFeedback({
          kind: 'error',
          message: 'Não foi possível remover a foto. Tente de novo.',
        })
        return
      }

      const authUserId = await getAuthUserId()

      if (authUserId) {
        await removeOldFile(authUserId, currentAvatarPath)
      }

      onAvatarChanged(null)
      setFeedback({ kind: 'success', message: 'Foto removida.' })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="avatar-form">
      <span className="avatar-form__preview" aria-hidden="true">
        <AvatarContent name={displayName} avatarPath={currentAvatarPath} />
      </span>

      <div className="avatar-form__body">
        <strong>Foto de perfil</strong>
        <small>Aparece para o grupo nas listas e no seu perfil.</small>

        <div className="avatar-form__actions">
          <label
            className={`secondary-action-button avatar-form__pick${
              isSaving ? ' is-disabled' : ''
            }`}
            htmlFor={inputId}
          >
            {isSaving
              ? 'Salvando...'
              : currentAvatarPath
                ? 'Trocar foto'
                : 'Escolher foto'}
          </label>
          <input
            id={inputId}
            className="visually-hidden"
            type="file"
            accept="image/*"
            disabled={isSaving}
            onChange={handleFileChange}
          />

          {currentAvatarPath && (
            <button
              className="text-action-button"
              type="button"
              disabled={isSaving}
              onClick={handleRemove}
            >
              Remover
            </button>
          )}
        </div>

        {feedback && (
          <p
            className={`login-message login-message--${feedback.kind}`}
            role={feedback.kind === 'error' ? 'alert' : 'status'}
          >
            {feedback.message}
          </p>
        )}
      </div>
    </div>
  )
}
