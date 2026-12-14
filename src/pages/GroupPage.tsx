import { useEffect, useState, type ComponentProps } from 'react'
import { AddPlayerForm } from '../components/AddPlayerForm'
import { MaxPlayersSetting } from '../components/MaxPlayersSetting'
import { RoundAgendaAdmin } from '../components/RoundAgendaAdmin'
import type { AppNoticeKind } from '../hooks/useAppNotice'
import type { GuestActionResult } from '../hooks/useRoundGuests'
import { supabaseErrorMessage } from '../utils/supabaseErrorMessage'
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
  currentPlayerId: string | null
  onRosterChanged: () => void
  maxPlayers: number
  onSetMaxPlayers: (value: number) => Promise<GuestActionResult>
  onNotice: (kind: AppNoticeKind, message: string) => void
  agenda?: Omit<ComponentProps<typeof RoundAgendaAdmin>, 'onNotice'>
}

type InactiveMember = {
  player_id: string
  player_name: string
  has_account: boolean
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
  currentPlayerId,
  onRosterChanged,
  maxPlayers,
  onSetMaxPlayers,
  onNotice,
  agenda,
}: GroupPageProps) {
  const [isAdding, setIsAdding] = useState(false)
  const [isManaging, setIsManaging] = useState(false)
  const [busyPlayerId, setBusyPlayerId] = useState<string | null>(null)
  const [inactiveMembers, setInactiveMembers] = useState<
    InactiveMember[]
  >([])
  const [inactiveVersion, setInactiveVersion] = useState(0)
  const canManage = isAdmin && groupId !== null

  useEffect(() => {
    if (!canManage || !groupId) {
      return
    }

    let ignoreResult = false

    async function loadInactiveMembers() {
      const { data, error } = await supabase.rpc(
        'get_group_inactive_members',
        { target_group_id: groupId },
      )

      if (ignoreResult) {
        return
      }

      if (error) {
        console.error('Erro ao carregar desativados:', error)
        return
      }

      setInactiveMembers((data ?? []) as InactiveMember[])
    }

    void loadInactiveMembers()

    return () => {
      ignoreResult = true
    }
  }, [canManage, groupId, inactiveVersion])

  async function handleSetActive(
    playerId: string,
    playerName: string,
    makeActive: boolean,
  ) {
    if (!groupId) {
      return
    }

    setBusyPlayerId(playerId)
    setFeedback('')

    const { error } = await supabase.rpc('admin_set_member_active', {
      target_group_id: groupId,
      target_player_id: playerId,
      make_active: makeActive,
    })

    setBusyPlayerId(null)

    if (error) {
      console.error('Erro ao mudar mensalista:', error)
      setFeedback(
        supabaseErrorMessage(
          makeActive ? 'reativar o mensalista' : 'desativar o mensalista',
          error,
        ),
      )
      return
    }

    setFeedback(
      makeActive
        ? `${playerName} voltou para o grupo.`
        : `${playerName} foi desativado. Dá para reativar lá embaixo.`,
    )
    setInactiveVersion((version) => version + 1)
    onRosterChanged()
  }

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
            ? 'Adicione mensalistas, convide quem ainda não tem conta e desative quem saiu.'
            : 'Veja os mensalistas participantes deste grupo.'}
        </p>
      </div>

      {canManage && !isAdding && (
        <div className="group-admin-toolbar">
          <button
            className="primary-action-button"
            type="button"
            onClick={() => {
              setIsAdding(true)
              setIsManaging(false)
            }}
          >
            + Adicionar mensalista
          </button>
          <button
            className={`secondary-action-button ${
              isManaging ? 'is-active' : ''
            }`}
            type="button"
            aria-pressed={isManaging}
            onClick={() => setIsManaging((current) => !current)}
          >
            {isManaging ? 'Concluir' : 'Gerenciar'}
          </button>
        </div>
      )}

      {canManage && !isAdding && agenda && (
        <RoundAgendaAdmin {...agenda} onNotice={onNotice} />
      )}

      {canManage && !isAdding && (
        <MaxPlayersSetting
          maxPlayers={maxPlayers}
          onSave={onSetMaxPlayers}
          onNotice={onNotice}
        />
      )}

      {canManage && isAdding && groupId && (
        <AddPlayerForm
          groupId={groupId}
          onCancel={() => setIsAdding(false)}
          onAdded={(player) => {
            setIsAdding(false)
            onRosterChanged()
            setFeedback(`${player.name} entrou no grupo.`)
            void handleInvite({
              id: player.id,
              name: player.name,
              role: 'member',
              hasAccount: false,
            })
          }}
        />
      )}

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
        isManaging={isManaging}
        currentPlayerId={currentPlayerId}
        busyPlayerId={busyPlayerId}
        onDeactivate={(player) =>
          void handleSetActive(player.id, player.name, false)
        }
      />

      {canManage && inactiveMembers.length > 0 && (
        <section className="players-card inactive-members">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Fora do grupo</p>
              <h2>Desativados</h2>
            </div>
            <span>{inactiveMembers.length}</span>
          </div>

          <ul className="players-list">
            {inactiveMembers.map((member) => (
              <li className="player-item" key={member.player_id}>
                <div className="player-information">
                  <span className="player-avatar">
                    {member.player_name.charAt(0)}
                  </span>
                  <div>
                    <strong>{member.player_name}</strong>
                    <span className="player-role">
                      Desativado
                      {!member.has_account && ' · sem conta'}
                    </span>
                  </div>
                </div>

                <button
                  className="invite-button"
                  type="button"
                  disabled={busyPlayerId === member.player_id}
                  onClick={() =>
                    void handleSetActive(
                      member.player_id,
                      member.player_name,
                      true,
                    )
                  }
                >
                  {busyPlayerId === member.player_id
                    ? 'Salvando...'
                    : 'Reativar'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}
