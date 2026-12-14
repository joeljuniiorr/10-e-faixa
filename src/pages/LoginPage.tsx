import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { supabase } from '../lib/supabase'
import type {
  AuthenticatedGroupMembership,
  AuthenticatedPlayer,
} from '../types/auth'
import { getAuthErrorMessage } from '../utils/authErrorMessage'
import { passwordResetPath, privacyPath } from '../lib/authRoutes'
import { AccountSettings } from '../components/AccountSettings'
import { AuthHero } from '../components/AuthHero'

type LoginPageProps = {
  authenticatedPlayer: AuthenticatedPlayer | null
  groupMemberships: AuthenticatedGroupMembership[]

  onAuthenticated: (
    player: AuthenticatedPlayer,
    memberships: AuthenticatedGroupMembership[],
  ) => void

  onSignedOut: () => void

  onNicknameChanged: (nickname: string | null) => void
  onAvatarChanged: (avatarPath: string | null) => void
}

export function LoginPage({
  authenticatedPlayer,
  groupMemberships,
  onAuthenticated,
  onSignedOut,
  onNicknameChanged,
  onAvatarChanged,
}: LoginPageProps) {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  async function handleForgotPassword() {
    if (!email) {
      setMessage(
        'Digite seu e-mail acima e toque de novo em "Esqueci minha senha".',
      )
      return
    }

    setIsLoading(true)
    setMessage('')

    const { error } =
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}${passwordResetPath}`,
      })

    setIsLoading(false)

    if (error) {
      setMessage(getAuthErrorMessage(error))
      return
    }

    // Mesma mensagem com ou sem conta, para não revelar quais e-mails existem.
    setMessage(
      'Se houver uma conta com este e-mail, enviamos um link para criar uma nova senha. Confira também a caixa de spam.',
    )
  }

  async function loadAuthenticatedGroups(playerId: string) {
    const { data, error } = await supabase
      .from('group_members')
      .select(`
        role,
        active,
        groups (
          id,
          name
        )
      `)
      .eq('player_id', playerId)
      .eq('active', true)
      .overrideTypes<
        AuthenticatedGroupMembership[],
        { merge: false }
      >()

    if (error) {
      console.error('Erro ao carregar grupos do jogador:', error)
      setMessage('Não foi possível carregar seus grupos.')
      return null
    }

    if (!data || data.length === 0) {
      setMessage(
        'Login realizado, mas você ainda não faz parte de nenhum grupo ativo. Fale com o administrador do grupo.',
      )
      return null
    }

    return data
  }

  async function loadAuthenticatedPlayer(userId: string) {
    const { data, error } = await supabase
      .from('players')
      .select('id, name, nickname, avatar_url')
      .eq('auth_user_id', userId)
      .maybeSingle()

    if (error) {
      console.error('Erro ao carregar jogador:', error)
      setMessage(
        'Login realizado, mas não foi possível carregar seu jogador.',
      )
      return false
    }

    if (!data) {
      setMessage(
        'Login realizado, mas esta conta ainda não está ligada a um jogador. Fale com o administrador do grupo.',
      )
      return false
    }

    const memberships = await loadAuthenticatedGroups(data.id)

    if (!memberships) {
      return false
    }

    onAuthenticated(data, memberships)

    return true
  }

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!email || !password) {
      setMessage('Preencha e-mail e senha.')
      return
    }

    setIsLoading(true)
    setMessage('')

    const { data, error } =
      await supabase.auth.signInWithPassword({
        email,
        password,
      })

    if (error) {
      setMessage(getAuthErrorMessage(error))
      setIsLoading(false)
      return
    }

    if (!data.user) {
      setMessage(
        'O login foi realizado, mas o usuário não foi encontrado.',
      )
      setIsLoading(false)
      return
    }

    const playerLoaded = await loadAuthenticatedPlayer(
      data.user.id,
    )

    setIsLoading(false)

    if (playerLoaded) {
      setPassword('')
      navigate('/', { replace: true })
    }
  }

  async function handleSignOut() {
    setIsLoading(true)
    setMessage('')

    const { error } = await supabase.auth.signOut({
      scope: 'local',
    })

    setIsLoading(false)

    if (error) {
      console.error('Erro ao sair da conta:', error)
      setMessage('Não foi possível sair da conta. Tente de novo.')
      return
    }

    setEmail('')
    setPassword('')
    onSignedOut()
    setMessage('Você saiu da sua conta.')
  }

  if (authenticatedPlayer) {
    return (
      <AccountSettings
        player={authenticatedPlayer}
        memberships={groupMemberships}
        isSigningOut={isLoading}
        message={message}
        onSignOut={handleSignOut}
        onAccountDeleted={() => {
          setEmail('')
          setPassword('')
          onSignedOut()
          setMessage('Sua conta foi excluída. Obrigado por ter jogado com a gente.')
        }}
        onNicknameChanged={onNicknameChanged}
        onAvatarChanged={onAvatarChanged}
      />
    )
  }

  return (
    <section className="login-page">
      <AuthHero eyebrow="Bem-vindo" title="Bora pro jogo">
        <p>
          Entre para confirmar presença, ver os times e acompanhar suas
          estatísticas.
        </p>
      </AuthHero>

      <div className="login-card">
        <h2 className="login-card__title">Entrar</h2>

        <form className="login-form" onSubmit={handleSignIn}>
          <label>
            E-mail
            <input
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="seu@email.com"
            />
          </label>

          <label>
            Senha
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) =>
                setPassword(event.target.value)
              }
              placeholder="Sua senha"
            />
          </label>

          <button
            className="primary-action-button"
            type="submit"
            disabled={isLoading}
          >
            {isLoading ? 'Aguarde...' : 'Entrar'}
          </button>

          <button
            className="text-action-button"
            type="button"
            disabled={isLoading}
            onClick={handleForgotPassword}
          >
            Esqueci minha senha
          </button>

          <p className="login-hint">
            Ainda não tem conta? Peça o link de convite ao
            administrador do seu grupo.
          </p>

          <p className="login-legal">
            <Link to={privacyPath}>Privacidade e dados</Link>
          </p>

          {message && (
            <p className="login-message" role="status">
              {message}
            </p>
          )}
        </form>
      </div>
    </section>
  )
}
