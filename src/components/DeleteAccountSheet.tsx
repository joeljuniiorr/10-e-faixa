import { useEffect, useRef, useState } from 'react'
import { deleteMyAccount } from '../lib/deleteAccount'

type DeleteAccountSheetProps = {
  open: boolean
  avatarPath: string | null
  onClose: () => void
  onDeleted: () => void
}

const confirmWord = 'EXCLUIR'

/** Folha de confirmação para excluir a conta (pede para digitar EXCLUIR). */
export function DeleteAccountSheet({ open, avatarPath, onClose, onDeleted }: DeleteAccountSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current

    if (!dialog) {
      return
    }

    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal()
      } else {
        dialog.setAttribute('open', '')
      }
    }

    if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  function close() {
    if (isDeleting) {
      return
    }

    setTyped('')
    setError('')
    onClose()
  }

  async function confirmDelete() {
    if (typed.trim().toUpperCase() !== confirmWord || isDeleting) {
      return
    }

    setIsDeleting(true)
    setError('')

    const message = await deleteMyAccount(avatarPath)

    setIsDeleting(false)

    if (message) {
      setError(message)
      return
    }

    setTyped('')
    onDeleted()
  }

  const canDelete = typed.trim().toUpperCase() === confirmWord && !isDeleting

  return (
    <dialog
      ref={dialogRef}
      className="sheet"
      aria-labelledby="delete-account-title"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          close()
        }
      }}
    >
      <div className="sheet__panel">
        <span className="sheet__grabber" aria-hidden="true" />
        <h2 id="delete-account-title" className="sheet__title">Excluir sua conta?</h2>
        <p className="sheet__lead">Isso não tem volta. Ao excluir:</p>
        <ul className="sheet__list">
          <li>seu login, sua foto, seu apelido e seu boneco são apagados;</li>
          <li>você sai dos grupos e para de receber lembretes;</li>
          <li>os jogos que você já jogou continuam no histórico do grupo como "Ex-jogador".</li>
        </ul>

        <label className="sheet__field">
          <span>
            Digite <strong>{confirmWord}</strong> para confirmar
          </span>
          <input
            value={typed}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void confirmDelete()
              }
            }}
          />
        </label>

        {error && (
          <p className="sheet__error" role="alert">
            {error}
          </p>
        )}

        <div className="sheet__actions">
          <button type="button" className="secondary-action-button" onClick={close} disabled={isDeleting}>
            Cancelar
          </button>
          <button
            type="button"
            className="danger-action-button"
            data-haptic="warning"
            disabled={!canDelete}
            onClick={() => void confirmDelete()}
          >
            {isDeleting ? 'Excluindo...' : 'Excluir conta'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
