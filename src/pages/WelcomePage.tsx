import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { Player } from '../data/players'
import type { AuthenticatedPlayer } from '../types/auth'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import { AvatarForm } from '../components/AvatarForm'
import { NicknameForm } from '../components/NicknameForm'
import { PlayerHero } from '../components/PlayerHero'
import { PushReminders } from '../components/PushReminders'
import { InstallAppCard } from '../components/InstallAppCard'
import { readPushState } from '../lib/push'
import { canPromptInstall, isAppleMobile, isRunningInstalled } from '../lib/installPrompt'

type WelcomePageProps = {
  groupName: string
  player: AuthenticatedPlayer | null
  rosterPlayer: Player | null
  onNicknameChanged: (nickname: string | null) => void
  onAvatarChanged: (avatarPath: string | null) => void
  onNotice: (kind: AppNoticeKind, message: string) => void
}

type StepId = 'nome' | 'foto' | 'boneco' | 'instalar' | 'lembretes'

type Step = {
  id: StepId
  eyebrow: string
  title: string
  lead: string
  body: ReactNode
}

/**
 * Recepção de quem acabou de aceitar o convite: apelido, foto, boneco,
 * instalar o app e lembretes. Tudo pode ser pulado e mudado depois em
 * "Sua conta".
 */
export function WelcomePage({
  groupName,
  player,
  rosterPlayer,
  onNicknameChanged,
  onAvatarChanged,
  onNotice,
}: WelcomePageProps) {
  const navigate = useNavigate()
  const [index, setIndex] = useState(0)
  const [pushAvailable, setPushAvailable] = useState<boolean | null>(null)
  const [installAvailable] = useState(
    () => !isRunningInstalled() && (canPromptInstall() || isAppleMobile()),
  )

  useEffect(() => {
    let alive = true
    void readPushState().then((state) => {
      if (alive) {
        setPushAvailable(state !== 'hidden')
      }
    })
    return () => {
      alive = false
    }
  }, [])

  const displayName = player?.nickname ?? player?.name ?? ''

  const steps = useMemo<Step[]>(() => {
    if (!player) {
      return []
    }

    const all: (Step | null)[] = [
      {
        id: 'nome',
        eyebrow: 'Passo 1',
        title: `Bem-vindo, ${player.nickname ?? player.name}!`,
        lead: `Você agora faz parte do ${groupName}. Como a galera te chama no campo?`,
        body: (
          <NicknameForm
            key={player.id}
            playerName={player.name}
            currentNickname={player.nickname}
            onNicknameChanged={onNicknameChanged}
          />
        ),
      },
      {
        id: 'foto',
        eyebrow: 'Passo 2',
        title: 'Sua foto',
        lead: 'Ajuda o grupo a te achar nas listas e nos times.',
        body: (
          <AvatarForm
            displayName={player.nickname ?? player.name}
            currentAvatarPath={player.avatar_url}
            onAvatarChanged={onAvatarChanged}
          />
        ),
      },
      rosterPlayer
        ? {
            id: 'boneco',
            eyebrow: 'Passo 3',
            title: 'Monte seu craque',
            lead: 'Escolha pele, cabelo e chuteira. A carta sobe conforme você joga.',
            body: (
              <PlayerHero
                player={rosterPlayer}
                groupName={groupName}
                history={[]}
                isMe
                isCaptain={rosterPlayer.role === 'admin'}
                onNotice={onNotice}
              />
            ),
          }
        : null,
      installAvailable
        ? {
            id: 'instalar',
            eyebrow: 'Quase lá',
            title: 'Leve o app no bolso',
            lead: 'Na tela do celular ele abre como app, mais rápido e sem barra do navegador.',
            body: <InstallAppCard />,
          }
        : null,
      pushAvailable
        ? {
            id: 'lembretes',
            eyebrow: 'Último passo',
            title: 'Não perca a lista',
            lead: 'Avisamos quando a lista abre e quando está para fechar, se você ainda não respondeu.',
            body: <PushReminders variant="settings" />,
          }
        : null,
    ]

    return all.filter((step): step is Step => step !== null)
  }, [groupName, installAvailable, onAvatarChanged, onNicknameChanged, onNotice, player, pushAvailable, rosterPlayer])

  if (!player || steps.length === 0) {
    return null
  }

  const safeIndex = Math.min(index, steps.length - 1)
  const step = steps[safeIndex]
  const isLast = safeIndex === steps.length - 1

  function finish() {
    navigate('/', { replace: true, viewTransition: true })
  }

  function next() {
    if (isLast) {
      finish()
      return
    }

    setIndex(safeIndex + 1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <section className="welcome-flow" aria-labelledby="welcome-title">
      <div className="welcome-flow__top">
        <ol className="welcome-flow__dots" aria-label={`Passo ${safeIndex + 1} de ${steps.length}`}>
          {steps.map((item, itemIndex) => (
            <li
              key={item.id}
              className={
                itemIndex < safeIndex ? 'is-done' : itemIndex === safeIndex ? 'is-current' : undefined
              }
            />
          ))}
        </ol>
        <button type="button" className="welcome-flow__skip" onClick={finish}>
          Pular tudo
        </button>
      </div>

      <div className="welcome-flow__step" key={step.id}>
        <p className="eyebrow">{step.eyebrow}</p>
        <h1 id="welcome-title">{step.title}</h1>
        <p className="welcome-flow__lead">{step.lead}</p>
        <div className="welcome-flow__body">{step.body}</div>
      </div>

      <div className="welcome-flow__actions">
        {safeIndex > 0 && (
          <button
            type="button"
            className="secondary-action-button"
            onClick={() => setIndex(safeIndex - 1)}
          >
            Voltar
          </button>
        )}
        <button
          type="button"
          className="primary-action-button"
          data-haptic={isLast ? 'success' : 'light'}
          onClick={next}
        >
          {isLast ? `Bora jogar, ${displayName.split(' ')[0]}!` : 'Continuar'}
        </button>
      </div>
    </section>
  )
}
