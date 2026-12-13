import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { supabase } from '../lib/supabase'
import { loginPath } from '../lib/authRoutes'
import { getAuthErrorMessage } from '../utils/authErrorMessage'

type ResetStatus = 'checking' | 'ready' | 'invalid' | 'done'

const minimumPasswordLength = 6
const linkCheckTimeoutMs = 5000

function getLinkErrorFromUrl() {
  const hashParams = new URLSearchParams(
    window.location.hash.replace(/^#/, ''),
  )
  const searchParams = new URLSearchParams(
    window.location.search,
  )

  const errorCode =
    hashParams.get('error_code') ??
    searchParams.get('error_code')

  const hasError =
    errorCode !== null ||
    hashParams.has('error') ||
    searchParams.has('error')

  if (!hasError) {
    return null
  }

  if (errorCode === 'otp_expired') {
    return 'Este link expirou ou já foi usado. Peça um novo na tela de entrar.'
  }

  return 'Este link não é válido. Peça um novo na tela de entrar.'
}

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const [initialLinkError] = useState(getLinkErrorFromUrl)
  const [status, setStatus] = useState<ResetStatus>(
    initialLinkError ? 'invalid' : 'checking',
  )
  const [linkError, setLinkError] = useState<string | null>(
    initialLinkError,
  )
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] =
    useState('')
  const [message, setMessage] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (initialLinkError) {
      return
    }

    let isActive = true

    // O link do e-mail faz login temporário; o supabase-js lê o token da URL
    // e avisa por aqui quando a sessão de recuperação estiver pronta.
    const { data: subscription } =
      supabase.auth.onAuthStateChange((event, session) => {
        if (!isActive || !session) {
          return
        }

        if (
          event === 'PASSWORD_RECOVERY' ||
          event === 'SIGNED_IN' ||
          event === 'INITIAL_SESSION'
        ) {
          setStatus((current) =>
            current === 'checking' ? 'ready' : current,
          )
        }
      })

    void supabase.auth.getSession().then(({ data }) => {
      if (isActive && data.session) {
        setStatus((current) =>
          current === 'checking' ? 'ready' : current,
        )
      }
    })

    const timeoutId = window.setTimeout(() => {
      if (!isActive) {
        return
      }

      // Só aparece se o status ainda estiver em 'checking'.
      setLinkError(
        'Não encontramos um link de recuperação válido. Peça um novo na tela de entrar.',
      )
      setStatus((current) =>
        current === 'checking' ? 'invalid' : current,
      )
    }, linkCheckTimeoutMs)

    return () => {
      isActive = false
      window.clearTimeout(timeoutId)
      subscription.subscription.unsubscribe()
    }
  }, [initialLinkError])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    if (password.length < minimumPasswordLength) {
      setMessage(
        `A senha precisa ter pelo menos ${minimumPasswordLength} caracteres.`,
      )
      return
    }

    if (password !== passwordConfirmation) {
      setMessage('As duas senhas não são iguais.')
      return
    }

    setIsSaving(true)

    const { error } = await supabase.auth.updateUser({
      password,
    })

    setIsSaving(false)

    if (error) {
      setMessage(getAuthErrorMessage(error))
      return
    }

    setPassword('')
    setPasswordConfirmation('')
    setStatus('done')

    // Limpa o token da barra de endereço.
    window.history.replaceState(null, '', window.location.pathname)
  }

  return (
    <section className="login-page">
      <div className="login-card">
        <p className="eyebrow">10 e Faixa</p>

        <h1>Nova senha</h1>

        {status === 'checking' && (
          <p role="status">Validando seu link...</p>
        )}

        {status === 'invalid' && (
          <div className="login-form">
            <p
              className="login-message login-message--error"
              role="alert"
            >
              {linkError}
            </p>

            <Link
              className="primary-action-button"
              to={loginPath}
            >
              Voltar para entrar
            </Link>
          </div>
        )}

        {status === 'done' && (
          <div className="login-form">
            <p
              className="login-message login-message--success"
              role="status"
            >
              Senha alterada com sucesso.
            </p>

            <button
              className="primary-action-button"
              type="button"
              onClick={() => navigate('/', { replace: true })}
            >
              Ir para o início
            </button>
          </div>
        )}

        {status === 'ready' && (
          <>
            <p>Escolha uma nova senha para a sua conta.</p>

            <form className="login-form" onSubmit={handleSubmit}>
              <label>
                Nova senha
                <input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) =>
                    setPassword(event.target.value)
                  }
                  placeholder={`Mínimo de ${minimumPasswordLength} caracteres`}
                />
              </label>

              <label>
                Repita a nova senha
                <input
                  type="password"
                  autoComplete="new-password"
                  value={passwordConfirmation}
                  onChange={(event) =>
                    setPasswordConfirmation(event.target.value)
                  }
                  placeholder="Digite de novo"
                />
              </label>

              <button
                className="primary-action-button"
                type="submit"
                disabled={isSaving}
              >
                {isSaving ? 'Salvando...' : 'Salvar nova senha'}
              </button>

              {message && (
                <p
                  className="login-message login-message--error"
                  role="alert"
                >
                  {message}
                </p>
              )}
            </form>
          </>
        )}
      </div>
    </section>
  )
}
