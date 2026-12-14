import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { getInviteUrl, loginPath, welcomePath } from '../lib/authRoutes'
import { getAuthErrorMessage } from '../utils/authErrorMessage'
import { AuthHero } from '../components/AuthHero'

type InviteStatus = 'valid' | 'expired' | 'used' | 'not_found'

type InviteDetails = {
  status: InviteStatus
  groupName: string | null
  playerName: string | null
}

type AccountState =
  | { kind: 'anonymous' }
  | { kind: 'unlinked'; email: string | null }
  | { kind: 'linked'; playerName: string }

type FormMode = 'sign-up' | 'sign-in'

const minimumPasswordLength = 6

function isInviteStatus(value: unknown): value is InviteStatus {
  return (
    value === 'valid' ||
    value === 'expired' ||
    value === 'used' ||
    value === 'not_found'
  )
}

async function loadAccountState(): Promise<AccountState> {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user

  if (!user) {
    return { kind: 'anonymous' }
  }

  const { data: player } = await supabase
    .from('players')
    .select('name, nickname')
    .eq('auth_user_id', user.id)
    .maybeSingle()

  if (player) {
    return {
      kind: 'linked',
      playerName: player.nickname ?? player.name,
    }
  }

  return { kind: 'unlinked', email: user.email ?? null }
}

export function InvitePage() {
  const { token = '' } = useParams()
  const [invite, setInvite] = useState<InviteDetails | null>(null)
  const [account, setAccount] = useState<AccountState | null>(null)
  const [loadError, setLoadError] = useState('')
  const [mode, setMode] = useState<FormMode>('sign-up')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [awaitingEmailConfirmation, setAwaitingEmailConfirmation] =
    useState(false)

  useEffect(() => {
    let isActive = true

    async function load() {
      const [{ data, error }, accountState] = await Promise.all([
        supabase.rpc('get_group_invite', { invite_token: token }),
        loadAccountState(),
      ])

      if (!isActive) {
        return
      }

      const row = Array.isArray(data) ? data[0] : null

      if (error || !row || !isInviteStatus(row.status)) {
        console.error('Erro ao carregar convite:', error)
        // Token com formato inválido também cai aqui.
        setInvite({ status: 'not_found', groupName: null, playerName: null })
      } else {
        setInvite({
          status: row.status,
          groupName: row.group_name ?? null,
          playerName: row.player_name ?? null,
        })
      }

      setAccount(accountState)
    }

    load().catch((error: unknown) => {
      console.error('Erro ao abrir convite:', error)
      if (isActive) {
        setLoadError('Não foi possível abrir o convite. Tente de novo.')
      }
    })

    // Quem volta do e-mail de confirmação chega logado por aqui.
    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event) => {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
          void loadAccountState().then((state) => {
            if (isActive) {
              setAccount(state)
            }
          })
        }
      },
    )

    return () => {
      isActive = false
      subscription.subscription.unsubscribe()
    }
  }, [token])

  async function acceptInvite() {
    setIsBusy(true)
    setMessage('')

    const { error } = await supabase.rpc('accept_group_invite', {
      invite_token: token,
    })

    if (error) {
      setIsBusy(false)
      setMessage(error.message)
      return
    }

    // Recarrega o app para carregar jogador, grupo e rodada, já na
    // recepção do jogador novo.
    window.location.assign(welcomePath)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    if (!email || password.length < minimumPasswordLength) {
      setMessage(
        `Preencha o e-mail e uma senha com pelo menos ${minimumPasswordLength} caracteres.`,
      )
      return
    }

    setIsBusy(true)

    if (mode === 'sign-in') {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) {
        setIsBusy(false)
        setMessage(getAuthErrorMessage(error))
        return
      }

      await acceptInvite()
      return
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: getInviteUrl(token) },
    })

    if (error) {
      setIsBusy(false)
      setMessage(getAuthErrorMessage(error))
      return
    }

    if (data.session) {
      await acceptInvite()
      return
    }

    setIsBusy(false)
    setPassword('')
    setAwaitingEmailConfirmation(true)
  }

  async function handleSignOut() {
    setIsBusy(true)
    await supabase.auth.signOut({ scope: 'local' })
    setAccount({ kind: 'anonymous' })
    setIsBusy(false)
  }

  function renderBody() {
    if (loadError) {
      return (
        <p className="login-message login-message--error" role="alert">
          {loadError}
        </p>
      )
    }

    if (!invite || !account) {
      return <p role="status">Abrindo convite...</p>
    }

    if (invite.status === 'not_found') {
      return (
        <>
          <p className="login-message login-message--error" role="alert">
            Este convite não existe. Confira se o link foi copiado inteiro
            ou peça um novo ao administrador do grupo.
          </p>
          <Link className="primary-action-button" to={loginPath}>
            Ir para entrar
          </Link>
        </>
      )
    }

    if (invite.status === 'expired') {
      return (
        <p className="login-message login-message--error" role="alert">
          Este convite expirou. Peça um novo ao administrador do{' '}
          {invite.groupName}.
        </p>
      )
    }

    if (invite.status === 'used') {
      return (
        <>
          <p className="login-message" role="status">
            {invite.playerName} já tem conta no {invite.groupName}. Se for
            você, é só entrar.
          </p>
          <Link className="primary-action-button" to={loginPath}>
            Entrar
          </Link>
        </>
      )
    }

    if (account.kind === 'linked') {
      return (
        <>
          <p className="login-message login-message--error" role="alert">
            Você está conectado como {account.playerName}. Este convite é
            para {invite.playerName}. Saia desta conta para criar a conta de{' '}
            {invite.playerName}.
          </p>
          <button
            className="secondary-action-button"
            type="button"
            disabled={isBusy}
            onClick={handleSignOut}
          >
            Sair desta conta
          </button>
        </>
      )
    }

    if (account.kind === 'unlinked') {
      return (
        <>
          <p>
            Você está conectado
            {account.email ? ` como ${account.email}` : ''}. Toque abaixo
            para ligar esta conta ao jogador {invite.playerName}.
          </p>
          <button
            className="primary-action-button"
            type="button"
            disabled={isBusy}
            onClick={acceptInvite}
          >
            {isBusy ? 'Aguarde...' : `Entrar como ${invite.playerName}`}
          </button>
          {message && (
            <p className="login-message login-message--error" role="alert">
              {message}
            </p>
          )}
        </>
      )
    }

    if (awaitingEmailConfirmation) {
      return (
        <p className="invite-highlight" role="status">
          Quase lá! Enviamos um e-mail para <strong>{email}</strong>. Abra o
          link de confirmação: ele traz você de volta para cá para concluir.
          Se não chegar em alguns minutos, confira o spam.
        </p>
      )
    }

    return (
      <form className="login-form" onSubmit={handleSubmit}>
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
            autoComplete={
              mode === 'sign-up' ? 'new-password' : 'current-password'
            }
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={
              mode === 'sign-up'
                ? `Crie uma senha (mínimo ${minimumPasswordLength})`
                : 'Sua senha'
            }
          />
        </label>

        <button
          className="primary-action-button"
          type="submit"
          disabled={isBusy}
        >
          {isBusy
            ? 'Aguarde...'
            : mode === 'sign-up'
              ? 'Criar minha conta'
              : 'Entrar e aceitar convite'}
        </button>

        <button
          className="text-action-button"
          type="button"
          disabled={isBusy}
          onClick={() => {
            setMode(mode === 'sign-up' ? 'sign-in' : 'sign-up')
            setMessage('')
          }}
        >
          {mode === 'sign-up'
            ? 'Já tenho conta no 10 e Faixa'
            : 'Ainda não tenho conta'}
        </button>

        {message && (
          <p className="login-message login-message--error" role="alert">
            {message}
          </p>
        )}
      </form>
    )
  }

  return (
    <section className="login-page">
      <AuthHero
        eyebrow="Convocação"
        title={
          invite?.status === 'valid' && invite.playerName
            ? `Fala, ${invite.playerName}!`
            : 'Convite'
        }
      >
        {invite?.status === 'valid' && (
          <p>
            Você foi convocado para o <strong>{invite.groupName}</strong>.
            Crie sua conta em 1 minuto para confirmar presença, ver os times
            e acompanhar suas estatísticas.
          </p>
        )}
      </AuthHero>

      <div className="login-card">
        {invite?.status === 'valid' &&
          account?.kind === 'anonymous' &&
          !awaitingEmailConfirmation && (
            <h2 className="login-card__title">
              {mode === 'sign-up' ? 'Crie sua conta' : 'Entre na sua conta'}
            </h2>
          )}

        {renderBody()}
      </div>
    </section>
  )
}
