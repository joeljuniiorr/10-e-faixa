import { useState } from 'react'
import {
  GroupPlayerList,
  type GroupPlayer,
} from '../components/GroupPlayerList'
import type { Player } from '../data/players'
import { getInviteUrl } from '../lib/authRoutes'
import { supabase } from '../lib/supabase'

type GroupPageProps = {
  groupId: string | null
  groupName: string
  isAdmin: boolean
  players: Player[]
}

type GeneratedInvite = {
  playerName: string
  url: string
  message: string
}

export function GroupPage({
  groupId,
  groupName,
  isAdmin,
  players,
}: GroupPageProps) {
  const [invitingPlayerId, setInvitingPlayerId] =
    useState<string | null>(null)
  const [invite, setInvite] = useState<GeneratedInvite | null>(
    null,
  )
  const [feedback, setFeedback] = useState('')

  async function handleInvite(player: GroupPlayer) {
    if (!groupId) {
      return
    }

    setInvitingPlayerId(player.id)
    setFeedback('')
    setInvite(null)

    const { data, error } = await supabase.rpc(
      'create_group_invite',
      {
        target_group_id: groupId,
        target_player_id: player.id,
      },
    )

    setInvitingPlayerId(null)

    if (error || typeof data !== 'string') {
      console.error('Erro ao gerar convite:', error)
      setFeedback(
        error?.message ??
          'Não foi possível gerar o convite. Tente de novo.',
      )
      return
    }

    const url = getInviteUrl(data)

    setInvite({
      playerName: player.name,
      url,
      message: `Fala, ${player.name}! Este é o seu convite para entrar no ${groupName} pelo 10 e Faixa. É só abrir o link e criar sua conta: ${url}`,
    })
  }

  async function handleCopy() {
    if (!invite) {
      return
    }

    try {
      await navigator.clipboard.writeText(invite.message)
      setFeedback('Convite copiado. É só colar na conversa.')
    } catch {
      setFeedback(
        'Não consegui copiar automaticamente. Selecione o link acima e copie.',
      )
    }
  }

  return (
    <section className="group-page">
      <div className="page-heading">
        <p className="eyebrow">{groupName}</p>

        <h1>Grupo</h1>

        <p>
          {isAdmin
            ? 'Veja os mensalistas e convide quem ainda não tem conta.'
            : 'Veja os mensalistas participantes deste grupo.'}
        </p>
      </div>

      {invite && (
        <section
          className="invite-panel"
          aria-live="polite"
        >
          <p className="eyebrow">Convite pronto</p>

          <h2>{invite.playerName}</h2>

          <p className="invite-panel__hint">
            O link vale por 14 dias e só pode ser usado uma vez.
          </p>

          <code className="invite-panel__link">{invite.url}</code>

          <div className="invite-panel__actions">
            <a
              className="primary-action-button"
              href={`https://wa.me/?text=${encodeURIComponent(invite.message)}`}
              target="_blank"
              rel="noreferrer"
            >
              Enviar no WhatsApp
            </a>

            <button
              className="secondary-action-button"
              type="button"
              onClick={handleCopy}
            >
              Copiar mensagem
            </button>

            <button
              className="text-action-button"
              type="button"
              onClick={() => {
                setInvite(null)
                setFeedback('')
              }}
            >
              Fechar
            </button>
          </div>
        </section>
      )}

      {feedback && (
        <p className="invite-feedback" role="status">
          {feedback}
        </p>
      )}

      <GroupPlayerList
        groupName={groupName}
        players={players}
        canInvite={isAdmin && groupId !== null}
        invitingPlayerId={invitingPlayerId}
        onInvite={handleInvite}
      />
    </section>
  )
}
